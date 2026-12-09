"""Production Multi-Portal Legal Crawler & Staging Script (GitHub Actions + Local Inbox).

Supports:
1. Local `crawler/inbox/` (.docx / .pdf / .html / .txt).
2. Real official Vietnamese portals with native attachment (.docx / .pdf) extraction:
   - `congbao.chinhphu.vn` (Official Gazette — native clean `.docx` + `.pdf` streams)
   - `vanban.chinhphu.vn/he-thong-van-ban` (Government Portal — signed `.pdf`)
   - `bocongan.gov.vn` / `vanban.bocongan.gov.vn` (MPS Public Legal DB — `.docx` / `.pdf`)
   - `vksndtc.gov.vn/vanban/Pages/qppl.aspx` (SPP Public VBQPPL — `.pdf` / `.docx`)
   - `thuvienphapluat.vn` (Public discovery only — strictly respects Cloudflare/anti-bot HTTP 403
     without bypassing; records discovered links for manual review if gated)
3. Strict relevance filtering (must legally implement/cite BLHS, BLTTHS, CQDT, or XLVPHC),
   deduplication against `data/docs.js`, `crawler/approved/`, `crawler/staging/`, and `state_seen.json`,
   and safety exclusion of classified/internal directives.
"""
import argparse
import hashlib
import html as html_lib
import json
import re
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from citation_extractor import CONFIG_PATH, extract_text_from_file, norm_viet, parse_legal_document

CRAWLER_DIR = Path(__file__).resolve().parent
ROOT_DIR = CRAWLER_DIR.parent
INBOX_DIR = CRAWLER_DIR / "inbox"
STAGING_DIR = CRAWLER_DIR / "staging"
APPROVED_DIR = CRAWLER_DIR / "approved"
SEEN_FILE = CRAWLER_DIR / "state_seen.json"
REPORT_FILE = CRAWLER_DIR / "last_crawl_report.json"

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def load_seen() -> dict:
    if SEEN_FILE.exists():
        data = json.loads(SEEN_FILE.read_text(encoding="utf-8"))
        data.setdefault("hashes", {})
        data.setdefault("urls", [])
        return data
    return {"hashes": {}, "urls": []}


def save_seen(state: dict) -> None:
    SEEN_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


def _norm_code_key(code: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (code or "").lower())


def load_existing_doc_keys() -> tuple:
    """Return (existing_ids, existing_norm_codes, existing_hashes) across docs.js, approved/, staging/."""
    ids, codes, hashes = set(), set(), set()

    docs_js = ROOT_DIR / "data" / "docs.js"
    if docs_js.exists():
        try:
            raw = docs_js.read_text(encoding="utf-8").strip()
            arr = json.loads(raw.split("=", 1)[1].strip().rstrip(";"))
            for d in arr:
                if d.get("id"):
                    ids.add(d["id"])
                if d.get("code"):
                    codes.add(_norm_code_key(d["code"]))
                if d.get("contentSha256"):
                    hashes.add(d["contentSha256"])
        except Exception:
            pass

    for folder in (APPROVED_DIR, STAGING_DIR):
        if not folder.exists():
            continue
        for p in folder.glob("*.json"):
            if p.name == "index.json":
                continue
            try:
                d = json.loads(p.read_text(encoding="utf-8"))
                if d.get("id"):
                    ids.add(d["id"])
                if d.get("code"):
                    codes.add(_norm_code_key(d["code"]))
                if d.get("contentSha256"):
                    hashes.add(d["contentSha256"])
            except Exception:
                pass
    return ids, codes, hashes


def refresh_staging_index() -> list:
    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    items = []
    for p in sorted(STAGING_DIR.glob("*.json")):
        if p.name == "index.json":
            continue
        doc = json.loads(p.read_text(encoding="utf-8"))
        items.append({
            "id": doc["id"],
            "code": doc["code"],
            "title": doc["title"],
            "issuingBody": doc.get("issuingBody"),
            "issuedDate": doc.get("issuedDate"),
            "effectiveDate": doc.get("effectiveDate"),
            "lawEra": doc.get("lawEra"),
            "targetCodes": doc.get("targetCodes", []),
            "guidingCount": len(doc.get("guidingLinks") or []),
            "sourceUrl": doc.get("sourceUrl"),
            "contentSha256": doc.get("contentSha256"),
        })
    (STAGING_DIR / "index.json").write_text(
        json.dumps({"staged": items}, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return items


def _encode_url_safe(url: str) -> str:
    parts = urllib.parse.urlsplit(url)
    enc_path = urllib.parse.quote(parts.path, safe="/:@!$&'()*+,;=-._~%")
    enc_query = urllib.parse.quote(parts.query, safe="=&/:@!$'()*+,;?-._~%")
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, enc_path, enc_query, parts.fragment))


def http_get_bytes(url: str, timeout: int = 18) -> tuple:
    """Return (status_code, content_type, bytes, error_str)."""
    safe_url = _encode_url_safe(url)
    req = urllib.request.Request(
        safe_url,
        headers={
            "User-Agent": BROWSER_UA,
            "Accept": "text/html,application/xhtml+xml,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,*/*;q=0.8",
            "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.headers.get("Content-Type", ""), resp.read(), ""
    except urllib.error.HTTPError as e:
        body = b""
        try:
            body = e.read(1024)
        except Exception:
            pass
        return e.code, str(e.headers.get("Content-Type", "")), body, f"HTTP {e.code} {e.reason}"
    except Exception as exc:
        return None, "", b"", str(exc)


def _is_cloudflare_or_captcha(status, body_bytes: bytes) -> bool:
    txt = body_bytes[:4000].decode("utf-8", errors="ignore").lower()
    if status in (403, 429, 503) and any(
        k in txt for k in ("just a moment", "cf-turnstile", "challenge-platform", "captcha", "verify you are human", "cloudflare")
    ):
        return True
    return False


def _title_hint_match(hint_text: str, keywords: list) -> bool:
    if not hint_text:
        return True
    low = norm_viet(hint_text).lower().replace("-", " ")
    # Also compare accent-stripped slug form
    return any(k.lower() in low for k in keywords) or any(
        re.sub(r"[^a-z0-9]+", " ", k.lower()).strip() in low
        for k in (
            "hinh su",
            "to tung",
            "dieu tra",
            "tam giu",
            "tam giam",
            "giam sat dien tu",
            "vat chung",
            "xu phat vi pham hanh chinh",
            "xu ly vi pham hanh chinh",
            "giam dinh",
            "thong tu lien tich",
            "ttlt",
            "nq hdtp",
            "nghi quyet",
            "toi pham",
            "khoi to",
            "truy to",
            "cong an",
            "kiem sat",
            "toa an",
        )
    )


def is_relevant_legal_doc(doc: dict, min_year: int = 2024) -> tuple:
    """Strict legal relevance filter so auto-crawl only stages documents genuinely tied to our 4 target laws."""
    targets = doc.get("targetCodes") or []
    if not targets:
        return False, "Không thuộc phạm vi BLHS / BLTTHS / Luật CQĐT / Luật XLVPHC"

    issued = str(doc.get("issuedDate") or "")
    m_yr = re.match(r"^(20\d{2})", issued)
    if m_yr and int(m_yr.group(1)) < min_year:
        return False, f"Văn bản cũ (năm {m_yr.group(1)} < {min_year})"

    # Must cite target law explicitly in legal preamble ("Căn cứ ...") OR have >= 1 mapped article citation
    preamble = "\n".join((doc.get("body") or [])[:35])
    has_basis = bool(
        re.search(
            r"Căn\s+cứ\s+[^\n;]*(?:Bộ\s+luật\s+Hình\s+sự|Bộ\s+luật\s+Tố\s+tụng\s+hình\s+sự|Luật\s+Tổ\s+chức\s+cơ\s+quan\s+điều\s+tra\s+hình\s+sự|Luật\s+Xử\s+lý\s+vi\s+phạm\s+hành\s+chính)",
            preamble,
            flags=re.I,
        )
    )
    has_links = len(doc.get("guidingLinks") or []) >= 1
    if not (has_basis or has_links):
        return False, "Chỉ nhắc thoáng qua tên luật, không phải căn cứ ban hành và không có viện dẫn điều khoản"

    # Reject pure internal/administrative notices or raw non-legal pages without numbered articles
    body_txt = "\n".join(doc.get("body") or [])
    if len(body_txt) < 350 or not re.search(r"(?:^|\n)Điều\s+1\b", body_txt):
        return False, "Thiếu cấu trúc điều khoản chuẩn (Điều 1...)"

    return True, "Hợp lệ"


def download_and_extract_attachment(file_url: str, suffix_hint: str = "", timeout: int = 25) -> tuple:
    """Download a .docx or .pdf URL to a temp file and extract paragraphs via citation_extractor."""
    st, ct, raw, err = http_get_bytes(file_url, timeout=timeout)
    if st != 200 or not raw:
        raise RuntimeError(f"Tải tệp thất bại ({err or st})")

    ext = suffix_hint.lower()
    if raw[:4] == b"%PDF":
        ext = ".pdf"
    elif raw[:2] == b"PK":
        ext = ".docx"
    elif not ext:
        low_u = file_url.lower()
        if ".docx" in low_u or "wordprocessingml" in ct.lower():
            ext = ".docx"
        elif ".pdf" in low_u or "pdf" in ct.lower():
            ext = ".pdf"
        else:
            ext = ".html"

    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tf:
        tf.write(raw)
        tmp_path = Path(tf.name)
    try:
        paras = extract_text_from_file(tmp_path)
        return paras, ext, hashlib.sha256(raw).hexdigest()
    finally:
        if tmp_path.exists():
            tmp_path.unlink()


def extract_attachments_from_page(adapter: str, detail_url: str, page_html: str) -> list:
    """Return ordered list of (file_url, ext_hint) preferring clean .docx over .pdf."""
    found = []
    if adapter == "congbao":
        streams = [
            html_lib.unescape(u)
            for u in re.findall(r"(https://g7\.cdnchinhphu\.vn/api/download/stream[^\x22\x27\s<>]+)", page_html)
        ]
        for u in streams:
            if u.lower().endswith(".docx"):
                found.append((u, ".docx"))
        for u in streams:
            if u.lower().endswith(".pdf"):
                found.append((u, ".pdf"))
        for u in re.findall(r"(https://congbaocdn\.chinhphu\.vn/[^\x22\x27\s<>]+\.pdf)", page_html):
            found.append((html_lib.unescape(u), ".pdf"))
    elif adapter == "vanban_chinhphu":
        for u in re.findall(r"(https://datafiles\.chinhphu\.vn/[^\x22\x27\s<>]+\.(?:docx|pdf))", page_html, re.I):
            u_clean = html_lib.unescape(u)
            ext = ".docx" if u_clean.lower().endswith(".docx") else ".pdf"
            found.append((u_clean, ext))
    elif adapter == "bocongan":
        for u in re.findall(r"(https://[^\x22\x27\s<>]*bocongan\.gov\.vn/media/[^\x22\x27\s<>]+\.(?:docx|pdf))", page_html, re.I):
            u_clean = html_lib.unescape(u)
            # Skip appendix-only files if main doc file is also present
            ext = ".docx" if u_clean.lower().endswith(".docx") else ".pdf"
            found.append((u_clean, ext))
        found.sort(key=lambda pair: (0 if "phu-luc" not in pair[0].lower() else 1, 0 if pair[1] == ".docx" else 1))
    elif adapter == "vksndtc":
        for u in re.findall(r'href=["\']([^"\']+\.(?:docx|pdf))["\']', page_html, re.I):
            full = urllib.parse.urljoin(detail_url, html_lib.unescape(u))
            ext = ".docx" if full.lower().endswith(".docx") else ".pdf"
            found.append((full, ext))
    else:
        for u in re.findall(r'href=["\']([^"\']+\.(?:docx|pdf))["\']', page_html, re.I):
            full = urllib.parse.urljoin(detail_url, html_lib.unescape(u))
            ext = ".docx" if full.lower().endswith(".docx") else ".pdf"
            found.append((full, ext))

    # Deduplicate preserving priority order (.docx first where applicable)
    uniq, seen_u = [], set()
    for pair in found:
        if pair[0] not in seen_u:
            seen_u.add(pair[0])
            uniq.append(pair)
    return uniq


def discover_candidates(adapter: str, base_url: str, list_url: str, list_html: str) -> list:
    """Return list of (detail_url, title_hint) discovered from a portal listing page."""
    cands = []
    if adapter == "congbao":
        for m in re.finditer(r'href=["\'](/van-ban/[^"\']+\.htm)["\'][^>]*>(.*?)</a>', list_html, re.I | re.S):
            href = urllib.parse.urljoin(base_url, html_lib.unescape(m.group(1)))
            lbl = norm_viet(re.sub(r"<[^>]+>", " ", html_lib.unescape(m.group(2))))
            cands.append((href, lbl or m.group(1)))
        if not cands:
            for href in re.findall(r'href=["\'](/van-ban/[^"\']+\.htm)["\']', list_html, re.I):
                cands.append((urllib.parse.urljoin(base_url, href), href))
    elif adapter == "vanban_chinhphu":
        by_url = {}
        for m in re.finditer(r'href=["\'](/\?pageid=27160&(?:amp;)?docid=\d+)["\'][^>]*>(.*?)</a>', list_html, re.I | re.S):
            href = urllib.parse.urljoin(base_url, html_lib.unescape(m.group(1)))
            lbl = norm_viet(re.sub(r"<[^>]+>", " ", html_lib.unescape(m.group(2))))
            by_url[href] = (by_url.get(href, "") + " " + lbl).strip()
        cands = list(by_url.items())
    elif adapter == "bocongan":
        for u in re.findall(r"(https://vanban\.bocongan\.gov\.vn/co-so-du-lieu-van-ban/[^\x22\x27\s<>]+)", list_html, re.I):
            cands.append((html_lib.unescape(u), u.rsplit("/", 1)[-1]))
    elif adapter == "vksndtc":
        for m in re.finditer(r'href=["\'](\?ItemID=\d+[^"\']*)["\'][^>]*>(.*?)</a>', list_html, re.I | re.S):
            href = urllib.parse.urljoin(list_url, html_lib.unescape(m.group(1)))
            lbl = norm_viet(re.sub(r"<[^>]+>", " ", html_lib.unescape(m.group(2))))
            cands.append((href, lbl))
    elif adapter == "thuvienphapluat":
        for m in re.finditer(r'href=["\']((?:https?://thuvienphapluat\.vn)?/van-ban/[^"\'#?]+\.aspx)["\'][^>]*>(.*?)</a>', list_html, re.I | re.S):
            href = urllib.parse.urljoin(base_url, html_lib.unescape(m.group(1)))
            lbl = norm_viet(re.sub(r"<[^>]+>", " ", html_lib.unescape(m.group(2))))
            cands.append((href, lbl or href.rsplit("/", 1)[-1]))

    uniq, seen_u = [], set()
    for u, lbl in cands:
        if u not in seen_u:
            seen_u.add(u)
            uniq.append((u, lbl))
    return uniq


def process_local_inbox(seen: dict) -> list:
    INBOX_DIR.mkdir(parents=True, exist_ok=True)
    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    staged_ids = []
    for f in sorted(INBOX_DIR.iterdir()):
        if not f.is_file() or f.suffix.lower() not in (".docx", ".pdf", ".txt", ".html", ".htm"):
            continue
        raw_hash = hashlib.sha256(f.read_bytes()).hexdigest()
        if raw_hash in seen["hashes"]:
            continue
        try:
            paras = extract_text_from_file(f)
            doc = parse_legal_document(paras, source_url=f"inbox://{f.name}", filename=f.name)
            out_path = STAGING_DIR / f"{doc['id']}.json"
            out_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
            seen["hashes"][raw_hash] = {"docId": doc["id"], "stagedAt": datetime.now(timezone.utc).isoformat()}
            staged_ids.append(doc["id"])
            print(f"[STAGED INBOX] {doc['id']} ({doc['code']}) -> targets={doc['targetCodes']} links={len(doc['guidingLinks'])}")
        except Exception as exc:
            print(f"[SKIPPED INBOX] {f.name}: {exc}")
    return staged_ids


def poll_remote_sources(seen: dict, timeout: int = 18, max_per_source: int = None) -> tuple:
    """Poll configured remote sources, download official attachments, stage relevant docs, and return (staged_ids, report)."""
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    min_year = int(cfg.get("minIssuedYear", 2024))
    limit = max_per_source or int(cfg.get("maxDocsPerSource", 18))
    title_keywords = cfg.get("titleHintKeywords") or []
    existing_ids, existing_codes, existing_hashes = load_existing_doc_keys()

    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    staged_ids = []
    report = {
        "ranAt": datetime.now(timezone.utc).isoformat(),
        "sources": [],
        "newlyStaged": [],
    }

    for src in cfg.get("sources", []):
        if src.get("enabled") is False:
            continue
        adapter = src.get("adapter", "generic")
        src_rep = {
            "id": src["id"],
            "name": src["name"],
            "adapter": adapter,
            "discovered": 0,
            "checked": 0,
            "staged": 0,
            "skippedIrrelevant": 0,
            "skippedDuplicate": 0,
            "skippedNoText": 0,
            "blockedAntiBot": False,
            "gatedLinks": [],
            "errors": [],
        }

        all_cands = []
        for list_url in src.get("searchUrls", []):
            st, ct, raw, err = http_get_bytes(list_url, timeout=timeout)
            if _is_cloudflare_or_captcha(st, raw):
                src_rep["blockedAntiBot"] = True
                src_rep["errors"].append(f"Chặn chống bot/Cloudflare tại {list_url} (HTTP {st})")
                break
            if st != 200 or not raw:
                src_rep["errors"].append(f"{list_url}: {err or st}")
                continue
            page_html = raw.decode("utf-8", errors="ignore")
            all_cands.extend(discover_candidates(adapter, src["baseUrl"], list_url, page_html))

        # Deduplicate candidates across searchUrls for this source
        uniq_cands, seen_cand = [], set()
        for u, lbl in all_cands:
            if u not in seen_cand:
                seen_cand.add(u)
                uniq_cands.append((u, lbl))
        src_rep["discovered"] = len(uniq_cands)

        # Pre-filter noisy general feeds (like vanban.chinhphu.vn / thuvienphapluat) by title/slug hints
        filtered_cands = []
        for u, lbl in uniq_cands:
            if adapter in ("vanban_chinhphu", "thuvienphapluat") and not _title_hint_match(lbl + " " + u, title_keywords):
                src_rep["skippedIrrelevant"] += 1
                continue
            filtered_cands.append((u, lbl))

        # Prioritize TTLT, Nghị quyết HĐTP, and criminal/procedural slugs before general docs
        filtered_cands.sort(
            key=lambda pair: (
                0 if re.search(r"thong-tu-lien-tich|nghi-quyet-so-.*hdtp|hinh-su|to-tung|dieu-tra|tam-giu|tam-giam|vi-pham-hanh-chinh", pair[0].lower()) else 1,
            )
        )

        for detail_url, title_hint in filtered_cands[:limit]:
            if detail_url in seen["urls"]:
                src_rep["skippedDuplicate"] += 1
                continue
            src_rep["checked"] += 1
            st_d, ct_d, raw_d, err_d = http_get_bytes(detail_url, timeout=timeout)
            if _is_cloudflare_or_captcha(st_d, raw_d):
                src_rep["blockedAntiBot"] = True
                src_rep["gatedLinks"].append({"url": detail_url, "title": title_hint})
                src_rep["errors"].append(
                    f"Nguồn {src['id']} yêu cầu xác minh Cloudflare (HTTP {st_d}) tại trang chi tiết — dừng quét tự động nguồn này (không vượt rào chống bot)."
                )
                break
            if st_d != 200 or not raw_d:
                src_rep["errors"].append(f"{detail_url}: {err_d or st_d}")
                continue

            detail_html = raw_d.decode("utf-8", errors="ignore")
            attachments = extract_attachments_from_page(adapter, detail_url, detail_html)
            paras, used_url, raw_sha = None, detail_url, ""

            if attachments:
                for att_url, ext_hint in attachments[:2]:
                    try:
                        paras, _, raw_sha = download_and_extract_attachment(att_url, ext_hint, timeout=25)
                        used_url = att_url
                        break
                    except Exception as att_err:
                        if "không có lớp văn bản" in str(att_err):
                            src_rep["skippedNoText"] += 1
                        else:
                            src_rep["errors"].append(f"Attachment {att_url}: {att_err}")
            else:
                # Fallback: check if HTML itself has structured legal text (Điều 1...)
                clean_html = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", detail_html, flags=re.I)
                clean_html = re.sub(r"</(p|div|li|tr|h[1-6]|br)\s*>", "\n", clean_html, flags=re.I)
                clean_html = html_lib.unescape(re.sub(r"<[^>]+>", " ", clean_html))
                cand_paras = [norm_viet(ln) for ln in clean_html.splitlines() if norm_viet(ln)]
                if any(re.match(r"^Điều\s+1\b", p) for p in cand_paras):
                    paras = cand_paras
                    raw_sha = hashlib.sha256(raw_d).hexdigest()

            if not paras:
                # Don't permanently mark as seen if it was only a scanned PDF waiting for OCR runner
                if src_rep["skippedNoText"] == 0:
                    seen["urls"].append(detail_url)
                continue

            try:
                doc = parse_legal_document(paras, source_url=detail_url, filename=used_url.rsplit("/", 1)[-1])
                doc["attachmentUrl"] = used_url
            except Exception as p_err:
                if "does not reference any of the 4 target codes" in str(p_err):
                    src_rep["skippedIrrelevant"] += 1
                else:
                    src_rep["errors"].append(f"Parse/safety skipped {detail_url}: {p_err}")
                seen["urls"].append(detail_url)
                continue

            seen["urls"].append(detail_url)
            norm_c = _norm_code_key(doc.get("code", ""))
            if (
                doc["id"] in existing_ids
                or (norm_c and norm_c in existing_codes)
                or doc["contentSha256"] in existing_hashes
                or doc["contentSha256"] in seen["hashes"]
            ):
                src_rep["skippedDuplicate"] += 1
                continue

            ok_rel, reason = is_relevant_legal_doc(doc, min_year=min_year)
            if not ok_rel:
                src_rep["skippedIrrelevant"] += 1
                continue

            (STAGING_DIR / f"{doc['id']}.json").write_text(
                json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            seen["hashes"][doc["contentSha256"]] = {
                "docId": doc["id"],
                "code": doc["code"],
                "url": detail_url,
                "stagedAt": datetime.now(timezone.utc).isoformat(),
            }
            existing_ids.add(doc["id"])
            if norm_c:
                existing_codes.add(norm_c)
            existing_hashes.add(doc["contentSha256"])

            staged_ids.append(doc["id"])
            src_rep["staged"] += 1
            report["newlyStaged"].append({
                "id": doc["id"],
                "code": doc["code"],
                "title": doc["title"],
                "lawEra": doc.get("lawEra"),
                "targetCodes": doc.get("targetCodes", []),
                "guidingCount": len(doc.get("guidingLinks") or []),
                "source": src["id"],
                "sourceUrl": detail_url,
            })
            print(
                f"[REMOTE STAGED] [{src['id']}] {doc['code']} ({doc.get('lawEra')}) -> "
                f"targets={doc['targetCodes']} links={len(doc['guidingLinks'])} | {doc['title'][:80]}"
            )

        report["sources"].append(src_rep)
        print(
            f"[SOURCE SUMMARY] {src['id']}: discovered={src_rep['discovered']} checked={src_rep['checked']} "
            f"staged={src_rep['staged']} dup={src_rep['skippedDuplicate']} irrel={src_rep['skippedIrrelevant']} "
            f"noText={src_rep['skippedNoText']} antiBot={src_rep['blockedAntiBot']} errs={len(src_rep['errors'])}"
        )

    REPORT_FILE.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return staged_ids, report


def main():
    ap = argparse.ArgumentParser(description="Crawl & stage new VBQPPL guiding documents.")
    ap.add_argument("--inbox-only", action="store_true", help="Only process local crawler/inbox files (skip network).")
    ap.add_argument("--max-per-source", type=int, default=None, help="Max candidate pages checked per source.")
    args = ap.parse_args()

    seen = load_seen()
    new_ids = process_local_inbox(seen)
    if not args.inbox_only:
        rem_ids, _ = poll_remote_sources(seen, max_per_source=args.max_per_source)
        new_ids.extend(rem_ids)
    save_seen(seen)
    staged_all = refresh_staging_index()
    print(f"Done. Newly staged: {len(new_ids)} | Total awaiting 1-click review: {len(staged_all)}")


if __name__ == "__main__":
    main()

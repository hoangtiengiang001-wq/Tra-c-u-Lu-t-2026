"""Vietnamese Legal Citation & Metadata Extractor for Tra cứu Luật 2026.

Parses public legal documents (.docx, .pdf, .html, .txt), enforces the public-only
safety filter, identifies which of the 4 codes (blhs, bltths, cqdt, xlvphc) the
document implements, and extracts exact article-level guidingLinks validated
against the app's official article datasets.
"""
import hashlib
import html
import json
import re
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from datetime import date
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
CONFIG_PATH = Path(__file__).resolve().parent / "sources_config.json"


def norm_viet(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "")
    s = s.replace("\u00D0", "Đ").replace("\u00F0", "đ").replace("\xa0", " ")
    return re.sub(r"[ \t]+", " ", s).strip()


def strip_accents(s: str) -> str:
    s = norm_viet(s).replace("đ", "d").replace("Đ", "D")
    s = unicodedata.normalize("NFD", s)
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn").lower()


def load_valid_article_ids() -> dict:
    mapping = {
        "blhs": ("blhs.js", "LUAT_DATA_BLHS"),
        "bltths": ("bltths.js", "LUAT_DATA_BLTTHS"),
        "cqdt": ("cqdt.js", "LUAT_DATA_CQDT"),
        "xlvphc": ("xlvphc.js", "LUAT_DATA_XLVPHC"),
    }
    valid = {}
    for code, (fname, var) in mapping.items():
        p = DATA_DIR / fname
        if not p.exists():
            valid[code] = set()
            continue
        raw = p.read_text(encoding="utf-8").strip()
        prefix = f"window.{var} = "
        arr = json.loads(raw[len(prefix):-1])
        valid[code] = {str(x["id"]) for x in arr} | {str(x.get("num")) for x in arr if x.get("num")}
    return valid


def extract_text_from_file(path: Path) -> list:
    ext = path.suffix.lower()
    if ext == ".docx":
        with zipfile.ZipFile(path) as zf:
            doc = ET.fromstring(zf.read("word/document.xml"))
            ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
            paras = []
            for p in doc.findall(".//w:body/w:p", ns):
                runs = []
                for r in p.findall(".//w:r", ns):
                    txt = "".join(t.text or "" for t in r.findall(".//w:t", ns))
                    if not txt:
                        continue
                    va = r.find("./w:rPr/w:vertAlign", ns)
                    is_sup = va is not None and va.attrib.get(f"{{{ns['w']}}}val") == "superscript"
                    if is_sup and re.fullmatch(r"[\[\]\d,\s]+", txt.strip()):
                        continue
                    runs.append(txt)
                line = norm_viet("".join(runs))
                if line:
                    paras.append(line)
            return paras
    if ext == ".pdf":
        import pdfplumber
        paras = []
        with pdfplumber.open(path) as pdf:
            for page in pdf.pages:
                txt = page.extract_text() or ""
                for ln in txt.splitlines():
                    ln = norm_viet(ln)
                    if ln and not re.fullmatch(r"\d+", ln):
                        paras.append(ln)
        return paras
    raw = path.read_text(encoding="utf-8", errors="ignore")
    if ext in (".html", ".htm"):
        raw = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", raw, flags=re.I)
        raw = re.sub(r"</(p|div|li|tr|h[1-6]|br)\s*>", "\n", raw, flags=re.I)
        raw = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    return [norm_viet(ln) for ln in raw.splitlines() if norm_viet(ln)]


def is_excluded_document(paragraphs: list, filename: str = "", cfg: dict = None) -> tuple:
    cfg = cfg or json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    head_text = filename + "\n" + "\n".join(paragraphs[:40])
    for pat in cfg.get("securityExclusionPatterns", []):
        if re.search(pat, head_text, flags=re.I):
            return True, f"Matched security/internal exclusion pattern: {pat}"
    return False, ""


def detect_doc_metadata(paragraphs: list) -> dict:
    top = "\n".join(paragraphs[:35])
    # Extract official number (Số: 12/2027/NĐ-CP, Nghị quyết số: 02/2027/NQ-HĐTP, etc.)
    m_num = re.search(
        r"(?:Số|Nghị quyết số|Nghị định số|Thông tư số|Quyết định số)\s*:\s*([0-9]+/[0-9]{4}/[A-ZĐ0-9\-]+|[0-9]+/[A-ZĐ0-9\-]+)",
        top,
        flags=re.I,
    )
    doc_code = m_num.group(1).strip() if m_num else ""

    doc_type = "van_ban_hd"
    doc_type_label = "Văn bản hướng dẫn thi hành"
    category = "nghi_quyet"
    upper_top = top.upper()
    if "NGHỊ ĐỊNH" in upper_top or "/NĐ-CP" in doc_code.upper():
        doc_type, doc_type_label = "nghi_dinh", "Nghị định Chính phủ"
    elif "NGHỊ QUYẾT" in upper_top and "HĐTP" in upper_top:
        doc_type, doc_type_label = "nq_hdtp", "Nghị quyết HĐTP TANDTC"
    elif "NGHỊ QUYẾT" in upper_top:
        doc_type, doc_type_label = "nghi_quyet", "Nghị quyết"
    elif "THÔNG TƯ LIÊN TỊCH" in upper_top or "TTLT" in doc_code.upper():
        doc_type, doc_type_label = "thong_tu_lt", "Thông tư liên tịch"
    elif "THÔNG TƯ" in upper_top or "/TT-" in doc_code.upper():
        doc_type, doc_type_label = "thong_tu", "Thông tư"
    elif "ÁN LỆ" in upper_top:
        doc_type, doc_type_label = "an_le", "Án lệ TANDTC"
    elif "CÔNG VĂN" in upper_top or "/TANDTC" in doc_code.upper():
        doc_type, doc_type_label = "cong_van_hd", "Công văn hướng dẫn nghiệp vụ"

    issuing_body = "Cơ quan nhà nước có thẩm quyền"
    for body_cand in [
        "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "Tòa án nhân dân tối cao",
        "Viện kiểm sát nhân dân tối cao",
        "Ủy ban Thường vụ Quốc hội",
        "Quốc hội",
        "Chính phủ",
        "Bộ Công an",
        "Bộ Tư pháp",
        "Bộ Quốc phòng",
    ]:
        if body_cand.lower() in top.lower():
            issuing_body = body_cand
            break

    # Extract issued date (ngày DD tháng MM năm YYYY)
    m_date = re.search(r"ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(20\d{2})", top, flags=re.I)
    issued_date = (
        f"{int(m_date.group(3)):04d}-{int(m_date.group(2)):02d}-{int(m_date.group(1)):02d}"
        if m_date
        else date.today().isoformat()
    )

    full_text = "\n".join(paragraphs)
    m_eff = re.search(
        r"có hiệu lực(?:\s+thi hành)?\s+(?:kể\s+)?từ\s+ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(20\d{2})",
        full_text,
        flags=re.I,
    )
    if m_eff:
        eff_iso = f"{int(m_eff.group(3)):04d}-{int(m_eff.group(2)):02d}-{int(m_eff.group(1)):02d}"
        eff_vn = f"{int(m_eff.group(1)):02d}/{int(m_eff.group(2)):02d}/{int(m_eff.group(3)):04d}"
    else:
        eff_iso = issued_date
        y, m, d_part = issued_date.split("-")
        eff_vn = f"{d_part}/{m}/{y}"

    # Detect title from heading lines
    title = ""
    for i, p in enumerate(paragraphs[:20]):
        if re.match(r"^(NGHỊ ĐỊNH|NGHỊ QUYẾT|THÔNG TƯ LIÊN TỊCH|THÔNG TƯ|QUYẾT ĐỊNH)\b", p, flags=re.I):
            nxt = paragraphs[i + 1] if i + 1 < len(paragraphs) and not paragraphs[i + 1].startswith("Căn cứ") else ""
            title = f"{p} {nxt}".strip()
            break
        if p.lower().startswith("v/v "):
            title = (f"Công văn {doc_code} " if doc_code else "") + p
            break
    if not title:
        title = paragraphs[0][:180] if paragraphs else "Văn bản hướng dẫn thi hành"

    short_prefix = {
        "nghi_dinh": "NĐ",
        "nq_hdtp": "NQ",
        "nghi_quyet": "NQ",
        "thong_tu_lt": "TTLT",
        "thong_tu": "TT",
        "an_le": "Án lệ",
        "cong_van_hd": "CV",
    }.get(doc_type, "VB")
    display_code = doc_code if any(doc_code.upper().startswith(k) for k in ("NQ", "NĐ", "TT", "CV")) else f"{short_prefix} {doc_code}".strip()
    slug = re.sub(r"[^a-z0-9]+", "-", strip_accents(display_code or title[:40])).strip("-")
    if not slug:
        slug = "vb-" + hashlib.sha256("\n".join(paragraphs).encode("utf-8")).hexdigest()[:10]

    return {
        "id": slug,
        "code": display_code or slug.upper(),
        "category": category,
        "docType": doc_type,
        "docTypeLabel": doc_type_label,
        "issuingBody": issuing_body,
        "issuedDate": issued_date,
        "effectiveDate": eff_iso,
        "effectiveStatus": "active" if eff_iso <= date.today().isoformat() else "upcoming",
        "badge": f"Hiệu lực từ {eff_vn}",
        "title": title,
    }


LAW_NAME_TO_CODE = [
    ("cqdt", re.compile(r"Luật\s+Tổ\s+chức\s+cơ\s+quan\s+điều\s+tra\s+hình\s+sự", re.I)),
    ("bltths", re.compile(r"Bộ\s+luật\s+Tố\s+tụng\s+hình\s+sự", re.I)),
    ("blhs", re.compile(r"Bộ\s+luật\s+Hình\s+sự", re.I)),
    ("xlvphc", re.compile(r"Luật\s+Xử\s+lý\s+vi\s+phạm\s+hành\s+chính", re.I)),
]


def extract_targets_and_links(paragraphs: list, valid_ids: dict = None, cfg: dict = None) -> tuple:
    cfg = cfg or json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    valid_ids = valid_ids or load_valid_article_ids()
    full_text = "\n".join(paragraphs)
    preamble = "\n".join(paragraphs[:35])

    target_codes = []
    for code, rule in cfg["targetLawRules"].items():
        if any(bid.lower() in full_text.lower() for bid in rule["basisIdentifiers"]):
            target_codes.append(code)
            continue
        if any(pat.lower() in preamble.lower() for pat in rule["namePatterns"]):
            target_codes.append(code)

    # Extract article-level citations across paragraphs, tracking current source "Điều X"
    cur_src_ref = "Quy định chung"
    links = []
    seen = set()

    cite_pattern = re.compile(
        r"((?:điểm\s+[a-zđ](?:\s*,\s*[a-zđ])*\s+)?(?:khoản\s+\d+(?:\s*,\s*\d+)*\s+)?(?:các\s+điều|Điều)\s+(\d+[a-z]?(?:\s*[–\-]\s*\d+)?(?:\s*(?:,|và)\s*(?:điểm\s+[a-zđ]\s+)?(?:khoản\s+\d+\s+)?(?:Điều\s+)?\d+[a-z]?(?:\s*[–\-]\s*\d+)?)*))\s+(?:của\s+)?(Luật\s+Tổ\s+chức\s+cơ\s+quan\s+điều\s+tra\s+hình\s+sự|Bộ\s+luật\s+Tố\s+tụng\s+hình\s+sự|Bộ\s+luật\s+Hình\s+sự|Luật\s+Xử\s+lý\s+vi\s+phạm\s+hành\s+chính)",
        flags=re.I,
    )

    for p in paragraphs:
        m_head = re.match(r"^(Điều\s+\d+[a-z]?)\.\s*(.*)$", p)
        scan_p = p
        if m_head:
            cur_src_ref = f"{m_head.group(1)} ({m_head.group(2)[:70]})".strip()
            scan_p = m_head.group(2).strip()
        if not scan_p or scan_p.lower().startswith("căn cứ "):
            continue

        for m in cite_pattern.finditer(scan_p):
            cite_phrase, raw_nums, law_str = m.group(1), m.group(2), m.group(3)
            t_code = None
            for cand_code, rx in LAW_NAME_TO_CODE:
                if rx.search(law_str):
                    t_code = cand_code
                    break
            if not t_code:
                continue
            if t_code not in target_codes:
                target_codes.append(t_code)

            # Expand ranges like 112–117 or lists like Điều 48 và khoản 2 Điều 118
            clean_nums = re.sub(r"khoản\s+\d+|điểm\s+[a-zđ]", " ", raw_nums, flags=re.I)
            art_nums = []
            for rng in re.finditer(r"(\d+)\s*[–\-]\s*(\d+)", clean_nums):
                a, b = int(rng.group(1)), int(rng.group(2))
                if 0 < b - a <= 20:
                    art_nums.extend(str(k) for k in range(a, b + 1))
            for single in re.findall(r"\b(\d+[a-z]?)\b", clean_nums):
                if single not in art_nums:
                    art_nums.append(single)

            for anum in art_nums:
                if valid_ids.get(t_code) and anum not in valid_ids[t_code]:
                    continue
                key = (t_code, anum, cur_src_ref)
                if key in seen:
                    continue
                seen.add(key)
                links.append({
                    "targetCode": t_code,
                    "articleId": anum,
                    "sourceRef": cur_src_ref,
                    "relation": "huong_dan_thi_hanh",
                    "summary": f"Hướng dẫn / quy định chi tiết {cite_phrase.strip()} {law_str}.",
                    "excerpt": p[:380]
                })

    return target_codes, links


def parse_legal_document(paragraphs: list, source_url: str = "", filename: str = "") -> dict:
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    excluded, reason = is_excluded_document(paragraphs, filename=filename, cfg=cfg)
    if excluded:
        raise ValueError(f"Document rejected by safety filter: {reason}")

    meta = detect_doc_metadata(paragraphs)
    target_codes, guiding_links = extract_targets_and_links(paragraphs, cfg=cfg)
    if not target_codes:
        raise ValueError("Document does not reference any of the 4 target codes (BLHS, BLTTHS, CQĐT, XLVPHC).")

    linked_preview = []
    seen_lp = set()
    for gl in guiding_links[:12]:
        k = (gl["targetCode"], gl["articleId"])
        if k not in seen_lp:
            seen_lp.add(k)
            linked_preview.append({
                "code": gl["targetCode"],
                "num": gl["articleId"],
                "label": f"Đ.{gl['articleId']} ({gl['targetCode'].upper()})"
            })

    subtitle = f"{meta['issuingBody']} · {meta['badge']} · Liên kết {len(guiding_links)} mục điều khoản"
    search_blob = " ".join([
        meta["code"], meta["title"], subtitle, meta["docTypeLabel"],
        " ".join(paragraphs),
        " ".join(f"{g['sourceRef']} {g['summary']}" for g in guiding_links)
    ])

    return {
        **meta,
        "subtitle": subtitle,
        "sourceUrl": source_url,
        "targetCodes": target_codes,
        "guidingLinks": guiding_links,
        "linkedArticles": linked_preview,
        "tableRows": [],
        "body": paragraphs,
        "searchKey": strip_accents(f"{meta['code']} {meta['title']} {subtitle}"),
        "bodySearch": strip_accents(search_blob),
        "contentSha256": hashlib.sha256("\n".join(paragraphs).encode("utf-8")).hexdigest()
    }

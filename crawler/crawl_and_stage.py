"""Serverless Legal Crawler & Staging Script (GitHub Actions + Local Inbox).

1. Scans `crawler/inbox/` for newly added .docx / .pdf / .html / .txt files.
2. Optionally polls official public VBQPPL search pages configured in `sources_config.json`.
3. Deduplicates by SHA-256, runs `citation_extractor.parse_legal_document`, and writes
   staged candidates to `crawler/staging/<doc_id>.json` + `crawler/staging/index.json`
   for 1-click human-in-the-loop review.
"""
import argparse
import hashlib
import json
import re
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from citation_extractor import CONFIG_PATH, extract_text_from_file, parse_legal_document

CRAWLER_DIR = Path(__file__).resolve().parent
INBOX_DIR = CRAWLER_DIR / "inbox"
STAGING_DIR = CRAWLER_DIR / "staging"
SEEN_FILE = CRAWLER_DIR / "state_seen.json"


def load_seen() -> dict:
    if SEEN_FILE.exists():
        return json.loads(SEEN_FILE.read_text(encoding="utf-8"))
    return {"hashes": {}, "urls": []}


def save_seen(state: dict) -> None:
    SEEN_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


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
            "effectiveDate": doc.get("effectiveDate"),
            "targetCodes": doc.get("targetCodes", []),
            "guidingCount": len(doc.get("guidingLinks") or []),
            "contentSha256": doc.get("contentSha256"),
        })
    (STAGING_DIR / "index.json").write_text(json.dumps({"staged": items}, ensure_ascii=False, indent=2), encoding="utf-8")
    return items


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
            print(f"[STAGED] {doc['id']} ({doc['code']}) -> targets={doc['targetCodes']} links={len(doc['guidingLinks'])}")
        except Exception as exc:
            print(f"[SKIPPED] {f.name}: {exc}")
    return staged_ids


def poll_remote_sources(seen: dict, timeout: int = 15) -> list:
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    staged_ids = []
    headers = {"User-Agent": "TraCuuLuat2026-AutoUpdater/2.0 (+Public-VBQPPL-Monitor)"}

    for src in cfg.get("sources", []):
        for url in src.get("searchUrls", []):
            try:
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    html_txt = resp.read().decode("utf-8", errors="ignore")
                # Discover public detail links on vbpl.vn / vanban.chinhphu.vn
                cand_links = set(re.findall(r'href=["\']([^"\']*(?:ItemID=\d+|docid=\d+)[^"\']*)["\']', html_txt, flags=re.I))
                for href in list(cand_links)[:8]:
                    full_url = href if href.startswith("http") else src["baseUrl"].rstrip("/") + "/" + href.lstrip("/")
                    if full_url in seen["urls"]:
                        continue
                    seen["urls"].append(full_url)
                    req_d = urllib.request.Request(full_url, headers=headers)
                    with urllib.request.urlopen(req_d, timeout=timeout) as r_doc:
                        doc_html = r_doc.read().decode("utf-8", errors="ignore")
                    tmp_path = CRAWLER_DIR / "_tmp_remote.html"
                    tmp_path.write_text(doc_html, encoding="utf-8")
                    try:
                        paras = extract_text_from_file(tmp_path)
                        doc = parse_legal_document(paras, source_url=full_url)
                        if doc["contentSha256"] not in seen["hashes"]:
                            (STAGING_DIR / f"{doc['id']}.json").write_text(
                                json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8"
                            )
                            seen["hashes"][doc["contentSha256"]] = {"docId": doc["id"], "url": full_url}
                            staged_ids.append(doc["id"])
                            print(f"[REMOTE STAGED] {doc['id']} from {full_url}")
                    except Exception:
                        pass
                    finally:
                        if tmp_path.exists():
                            tmp_path.unlink()
            except Exception as exc:
                print(f"[REMOTE INFO] {src['id']} ({url}): {exc}")
    return staged_ids


def main():
    ap = argparse.ArgumentParser(description="Crawl & stage new VBQPPL guiding documents.")
    ap.add_argument("--inbox-only", action="store_true", help="Only process local crawler/inbox files (skip network).")
    args = ap.parse_args()

    seen = load_seen()
    new_ids = process_local_inbox(seen)
    if not args.inbox_only:
        new_ids.extend(poll_remote_sources(seen))
    save_seen(seen)
    staged_all = refresh_staging_index()
    print(f"Done. Newly staged: {len(new_ids)} | Total awaiting 1-click review: {len(staged_all)}")


if __name__ == "__main__":
    main()


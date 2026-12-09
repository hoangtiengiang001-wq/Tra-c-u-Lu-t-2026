"""Instant 1-Link VBQPPL Importer for Tra cứu Luật 2026.

Usage:
    python crawler/import_url.py "https://congbao.chinhphu.vn/van-ban/..." [--stage-only]
    python crawler/import_url.py "https://.../file.docx" [--stage-only]
"""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

CRAWLER_DIR = Path(__file__).resolve().parent
if str(CRAWLER_DIR) not in sys.path:
    sys.path.insert(0, str(CRAWLER_DIR))

from citation_extractor import parse_legal_document
from crawl_and_stage import (
    STAGING_DIR,
    _is_cloudflare_or_captcha,
    download_and_extract_attachment,
    extract_attachments_from_page,
    http_get_bytes,
    load_seen,
    refresh_staging_index,
    save_seen,
)
from import_local import merge_into_docs_js
from publish_ota import publish_approved


def detect_adapter(url: str) -> str:
    low = url.lower()
    if "congbao.chinhphu.vn" in low:
        return "congbao"
    if "vanban.chinhphu.vn" in low:
        return "vanban_chinhphu"
    if "bocongan.gov.vn" in low:
        return "bocongan"
    if "vksndtc.gov.vn" in low:
        return "vksndtc"
    if "thuvienphapluat.vn" in low:
        return "thuvienphapluat"
    return "generic"


def import_from_url(url: str, stage_only: bool = False) -> dict:
    url = url.strip()
    if not url.lower().startswith(("http://", "https://")):
        raise ValueError("Đường dẫn phải bắt đầu bằng https:// hoặc http://")

    low = url.lower()
    if low.endswith((".docx", ".pdf")) or "/api/download/stream" in low:
        paras, ext, _ = download_and_extract_attachment(url)
        used_url = url
    else:
        st, ct, raw, err = http_get_bytes(url, timeout=20)
        if _is_cloudflare_or_captcha(st, raw):
            raise RuntimeError(
                f"Trang web '{url}' đang bật xác minh chống bot Cloudflare (HTTP {st}). "
                "Hệ thống không vượt rào chống bot — hãy mở link bằng trình duyệt, tải tệp .docx/.pdf về thư mục crawler/inbox/ rồi chạy Cap_Nhat_Van_Ban.bat."
            )
        if st != 200 or not raw:
            raise RuntimeError(f"Không tải được trang '{url}' ({err or st})")
        page_html = raw.decode("utf-8", errors="ignore")
        adapter = detect_adapter(url)
        atts = extract_attachments_from_page(adapter, url, page_html)
        if not atts:
            raise RuntimeError(
                "Không tìm thấy tệp đính kèm .docx/.pdf trên trang này. "
                "Hãy tải tệp văn bản gốc vào crawler/inbox/ và chạy Cap_Nhat_Van_Ban.bat."
            )
        paras, used_url = None, ""
        last_err = ""
        for att_url, ext_hint in atts[:3]:
            try:
                paras, _, _ = download_and_extract_attachment(att_url, ext_hint, timeout=25)
                used_url = att_url
                break
            except Exception as ex:
                last_err = str(ex)
        if not paras:
            raise RuntimeError(f"Không trích xuất được chữ từ tệp đính kèm: {last_err}")

    doc = parse_legal_document(paras, source_url=url, filename=used_url.rsplit("/", 1)[-1])
    doc["attachmentUrl"] = used_url

    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    (STAGING_DIR / f"{doc['id']}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")

    seen = load_seen()
    if url not in seen["urls"]:
        seen["urls"].append(url)
    seen["hashes"][doc["contentSha256"]] = {
        "docId": doc["id"],
        "code": doc["code"],
        "url": url,
        "stagedAt": datetime.now(timezone.utc).isoformat(),
    }
    save_seen(seen)
    refresh_staging_index()

    print(f"[DA BOC TACH] {doc['code']} ({doc.get('lawEra')}) | Bo luat={doc['targetCodes']} | Lien ket={len(doc['guidingLinks'])}")
    print(f"  Tieu de: {doc['title']}")

    if not stage_only:
        manifest = publish_approved([doc["id"]])
        total = merge_into_docs_js([doc])
        print(f"[DA PHAT HANH] OTA={manifest['version']} | Tong so van ban trong data/docs.js={total}")
    return doc


def main():
    ap = argparse.ArgumentParser(description="Nhập nhanh VBQPPL vào Tra cứu Luật 2026 từ 1 đường link công khai.")
    ap.add_argument("url", nargs="?", help="Đường link văn bản (congbao.chinhphu.vn, vanban.chinhphu.vn, bocongan.gov.vn, .docx/.pdf)")
    ap.add_argument("--stage-only", action="store_true", help="Chỉ đưa vào hàng chờ duyệt crawler/staging/, chưa xuất bản.")
    args = ap.parse_args()

    target_url = args.url
    if not target_url:
        target_url = input("Dán đường link văn bản công khai (.htm / .docx / .pdf): ").strip()
    if not target_url:
        print("Chưa nhập đường link.")
        return
    import_from_url(target_url, stage_only=args.stage_only)


if __name__ == "__main__":
    main()


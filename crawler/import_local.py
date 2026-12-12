"""1-Click Local PDF / DOCX Legal Document Importer for Tra cứu Luật 2026.

Usage:
  python crawler/import_local.py [files_or_folders...] [--target blhs bltths ...] [--force] [--stage-only] [--no-bake]
"""
import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

CRAWLER_DIR = Path(__file__).resolve().parent
ROOT_DIR = CRAWLER_DIR.parent
if str(CRAWLER_DIR) not in sys.path:
    sys.path.insert(0, str(CRAWLER_DIR))

from citation_extractor import extract_text_from_file, parse_legal_document
from crawl_and_stage import INBOX_DIR, load_seen, refresh_staging_index, save_seen
from publish_ota import APPROVED_DIR, MANIFEST_PATH, STAGING_DIR, UPDATES_DIR, publish_approved

SUPPORTED_EXTS = {".pdf", ".docx", ".doc", ".txt", ".html", ".htm"}
VALID_CODES = ("blhs", "bltths", "cqdt", "xlvphc")
DEFAULT_DOCS_JS = ROOT_DIR / "data" / "docs.js"


def collect_input_files(raw_paths: list, inbox_dir: Path = INBOX_DIR, allow_dialog: bool = True) -> list:
    """Resolve CLI file/folder args, fallback to crawler/inbox/, or prompt with file dialog."""
    files = []
    if raw_paths:
        for item in raw_paths:
            p = Path(item)
            if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS:
                files.append(p)
            elif p.is_dir():
                files.extend(
                    f for f in sorted(p.iterdir())
                    if f.is_file() and f.suffix.lower() in SUPPORTED_EXTS
                )
        return files

    if inbox_dir.exists():
        files = [
            f for f in sorted(inbox_dir.iterdir())
            if f.is_file() and f.suffix.lower() in SUPPORTED_EXTS
        ]
    if files or not allow_dialog:
        return files

    try:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        picked = filedialog.askopenfilenames(
            title="Chọn văn bản pháp luật (.pdf, .docx) để cập nhật vào Tra cứu Luật 2026",
            filetypes=[
                ("Văn bản pháp luật", "*.pdf *.docx *.txt *.html *.htm"),
                ("PDF", "*.pdf"),
                ("Word (.docx)", "*.docx"),
                ("Tất cả tệp", "*.*"),
            ],
        )
        root.destroy()
        return [Path(p) for p in picked if Path(p).suffix.lower() in SUPPORTED_EXTS]
    except Exception:
        return []


def merge_into_docs_js(new_docs: list, docs_js_path: Path = DEFAULT_DOCS_JS) -> int:
    """Merge imported schema-v2 documents into data/docs.js deduplicating by document ID."""
    if not new_docs:
        return 0
    existing = []
    if docs_js_path.exists():
        raw = docs_js_path.read_text(encoding="utf-8").strip()
        prefix = "window.LUAT_DATA_DOCS ="
        if raw.startswith(prefix):
            payload = raw[len(prefix):].strip().rstrip(";")
            existing = json.loads(payload)

    by_id = {d["id"]: i for i, d in enumerate(existing) if "id" in d}
    for doc in new_docs:
        if doc["id"] in by_id:
            existing[by_id[doc["id"]]] = doc
        else:
            by_id[doc["id"]] = len(existing)
            existing.append(doc)

    docs_js_path.write_text(
        "window.LUAT_DATA_DOCS = " + json.dumps(existing, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    return len(existing)


def _prompt_targets_interactive(filename: str) -> list:
    if not sys.stdin or not sys.stdin.isatty():
        return []
    ans = input(
        f"  -> Khong tu nhan dien duoc Bo luat dich cho '{filename}'.\n"
        "     Nhap ma bo luat (blhs / bltths / cqdt / xlvphc, cach nhau boi dau phay) hoac Enter de bo qua: "
    ).strip().lower()
    return [c.strip() for c in ans.split(",") if c.strip() in VALID_CODES]


def import_documents(
    file_paths: list,
    forced_targets: list = None,
    force: bool = False,
    stage_only: bool = False,
    bake_docs_js: bool = True,
    interactive_target: bool = True,
    staging_dir: Path = STAGING_DIR,
    approved_dir: Path = APPROVED_DIR,
    updates_dir: Path = UPDATES_DIR,
    manifest_path: Path = MANIFEST_PATH,
    docs_js_path: Path = DEFAULT_DOCS_JS,
    seen_file: Path = None,
) -> dict:
    """Extract, parse, stage, publish OTA pack, and optionally bake into data/docs.js."""
    staging_dir.mkdir(parents=True, exist_ok=True)
    seen = json.loads(seen_file.read_text(encoding="utf-8")) if (seen_file and seen_file.exists()) else (
        load_seen() if seen_file is None else {"hashes": {}, "urls": []}
    )

    imported_docs = []
    skipped = []
    for f in file_paths:
        raw_hash = hashlib.sha256(f.read_bytes()).hexdigest()
        if not force and raw_hash in seen.get("hashes", {}):
            skipped.append({"file": f.name, "reason": "Đã nhập trước đó (trùng SHA-256). Dùng --force để cập nhật lại."})
            print(f"[BO QUA] {f.name}: Da co trong he thong (trung SHA-256).")
            continue

        try:
            paras = extract_text_from_file(f)
            try:
                doc = parse_legal_document(
                    paras,
                    source_url=f"local://{f.name}",
                    filename=f.name,
                    forced_targets=forced_targets,
                )
            except ValueError as err:
                if "does not reference any of the 4 target codes" in str(err) and not forced_targets and interactive_target:
                    picked_targets = _prompt_targets_interactive(f.name)
                    if not picked_targets:
                        raise
                    doc = parse_legal_document(
                        paras,
                        source_url=f"local://{f.name}",
                        filename=f.name,
                        forced_targets=picked_targets,
                    )
                else:
                    raise

            (staging_dir / f"{doc['id']}.json").write_text(
                json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            seen.setdefault("hashes", {})[raw_hash] = {
                "docId": doc["id"],
                "stagedAt": datetime.now(timezone.utc).isoformat(),
            }
            imported_docs.append(doc)
            print(
                f"[THANH CONG] {f.name} -> ID={doc['id']} | {doc['code']} | "
                f"Bo luat: {', '.join(doc['targetCodes']).upper()} | {len(doc['guidingLinks'])} lien ket dieu khoan"
            )
        except Exception as exc:
            skipped.append({"file": f.name, "reason": str(exc)})
            print(f"[LOI / TU CHOI] {f.name}: {exc}")

    if seen_file is None:
        save_seen(seen)
    else:
        seen_file.write_text(json.dumps(seen, ensure_ascii=False, indent=2), encoding="utf-8")

    if staging_dir == STAGING_DIR:
        refresh_staging_index()

    manifest = None
    total_docs_in_js = None
    if imported_docs and not stage_only:
        doc_ids = [d["id"] for d in imported_docs]
        manifest = publish_approved(
            doc_ids,
            staging_dir=staging_dir,
            approved_dir=approved_dir,
            updates_dir=updates_dir,
            manifest_path=manifest_path,
        )
        if bake_docs_js:
            total_docs_in_js = merge_into_docs_js(imported_docs, docs_js_path=docs_js_path)
            print(f"[DA DONG GOI] Da tich hop vao {docs_js_path.name} (tong {total_docs_in_js} van ban).")

    return {
        "imported": imported_docs,
        "skipped": skipped,
        "manifest": manifest,
        "totalDocsInJs": total_docs_in_js,
    }


def main():
    ap = argparse.ArgumentParser(description="Nạp nhanh văn bản .pdf / .docx vào Tra cứu Luật 2026.")
    ap.add_argument("paths", nargs="*", help="Đường dẫn tệp .pdf/.docx hoặc thư mục chứa văn bản.")
    ap.add_argument("--target", nargs="+", choices=VALID_CODES, help="Chỉ định rõ Bộ luật đích (nếu văn bản không nêu tên đầy đủ).")
    ap.add_argument("--force", action="store_true", help="Nạp lại ngay cả khi tệp đã tồn tại SHA-256.")
    ap.add_argument("--stage-only", action="store_true", help="Chỉ đưa vào hàng chờ crawler/staging/ để duyệt sau.")
    ap.add_argument("--no-bake", action="store_true", help="Chỉ tạo gói OTA updates/, không sửa data/docs.js.")
    ap.add_argument("--no-dialog", action="store_true", help="Không mở cửa sổ chọn tệp nếu crawler/inbox trống.")
    args = ap.parse_args()

    print("=== CONG CU CAP NHAT VAN BAN (.PDF / .DOCX) - TRA CUU LUAT 2026 ===")
    files = collect_input_files(args.paths, allow_dialog=not args.no_dialog)
    if not files:
        print(
            "Khong co tep .pdf / .docx nao duoc chon.\n"
            "Cach dung nhanh:\n"
            "  1. Keo tha tep .pdf / .docx vao bieu tuong Cap_Nhat_Van_Ban.bat, HOAC\n"
            "  2. Chep tep vao thu muc crawler\\inbox\\ roi chay lai."
        )
        return

    res = import_documents(
        files,
        forced_targets=args.target,
        force=args.force,
        stage_only=args.stage_only,
        bake_docs_js=not args.no_bake,
        interactive_target=not args.no_dialog,
    )
    if res["imported"] and not args.stage_only and res["manifest"]:
        ver = res["manifest"]["version"]
        print(
            "\n--- HUONG DAN DONG BO LEN UNG DUNG ---\n"
            f"1. Tren may nay: mo lai index.html la thay ngay (hoac nap updates\\delta-{ver}.json qua muc Cap nhat OTA).\n"
            "2. Cho tat ca dien thoai/trinh duyet online: day cac thu muc updates/, data/docs.js, crawler/approved/ len GitHub."
        )


if __name__ == "__main__":
    main()


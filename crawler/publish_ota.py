"""1-Click Approval & Signed OTA Delta Publisher for Tra cứu Luật 2026.

Moves approved documents from `crawler/staging/` to `crawler/approved/`, builds a
compact delta JSON pack in `updates/delta-<version>.json` with canonical SHA-256
digest, and updates `updates/manifest.json` for Web/PWA and Android APK clients.
"""
import argparse
import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

CRAWLER_DIR = Path(__file__).resolve().parent
ROOT_DIR = CRAWLER_DIR.parent
STAGING_DIR = CRAWLER_DIR / "staging"
APPROVED_DIR = CRAWLER_DIR / "approved"
UPDATES_DIR = ROOT_DIR / "updates"
MANIFEST_PATH = UPDATES_DIR / "manifest.json"


def load_manifest(manifest_path: Path = MANIFEST_PATH) -> dict:
    if manifest_path.exists():
        return json.loads(manifest_path.read_text(encoding="utf-8"))
    return {
        "schemaVersion": "2.0",
        "appName": "Tra cứu Luật 2026",
        "version": "2026.12.0",
        "publishedAt": "2026-12-05T00:00:00Z",
        "packs": []
    }


def next_version(cur_ver: str) -> str:
    now = datetime.now(timezone.utc)
    prefix = f"{now.year}.{now.month:02d}"
    if cur_ver.startswith(prefix + "."):
        try:
            seq = int(cur_ver.rsplit(".", 1)[1]) + 1
            return f"{prefix}.{seq}"
        except ValueError:
            pass
    return f"{prefix}.1"


def publish_approved(
    doc_ids: list,
    staging_dir: Path = STAGING_DIR,
    approved_dir: Path = APPROVED_DIR,
    updates_dir: Path = UPDATES_DIR,
    manifest_path: Path = MANIFEST_PATH,
) -> dict:
    approved_dir.mkdir(parents=True, exist_ok=True)
    updates_dir.mkdir(parents=True, exist_ok=True)

    docs_to_pack = []
    for did in doc_ids:
        src = staging_dir / f"{did}.json"
        if not src.exists():
            raise FileNotFoundError(f"Staged document not found: {src}")
        doc = json.loads(src.read_text(encoding="utf-8"))
        docs_to_pack.append(doc)
        shutil.move(str(src), str(approved_dir / f"{did}.json"))

    if not docs_to_pack:
        print("No staged documents selected for approval.")
        return load_manifest(manifest_path)

    manifest = load_manifest(manifest_path)
    ver = next_version(manifest.get("version", "2026.12.0"))
    pack_filename = f"delta-{ver}.json"
    pack_payload = {
        "packVersion": ver,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "documents": docs_to_pack
    }
    pack_bytes = json.dumps(pack_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    pack_sha256 = hashlib.sha256(pack_bytes).hexdigest()
    (updates_dir / pack_filename).write_bytes(pack_bytes)

    target_summary = sorted({tc for d in docs_to_pack for tc in d.get("targetCodes", [])})
    manifest["version"] = ver
    manifest["publishedAt"] = pack_payload["createdAt"]
    manifest.setdefault("packs", []).append({
        "version": ver,
        "url": f"./updates/{pack_filename}",
        "sha256": pack_sha256,
        "sizeBytes": len(pack_bytes),
        "docCount": len(docs_to_pack),
        "docCodes": [d["code"] for d in docs_to_pack],
        "targetCodes": target_summary
    })
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    if staging_dir == STAGING_DIR:
        from crawl_and_stage import refresh_staging_index
        refresh_staging_index()

    print(f"[PUBLISHED] OTA pack {pack_filename} (sha256={pack_sha256[:16]}..., docs={len(docs_to_pack)})")
    return manifest


def main():
    ap = argparse.ArgumentParser(description="Approve staged VBQPPL and publish signed OTA delta pack.")
    ap.add_argument("--approve", nargs="*", help="Document ID(s) in crawler/staging to approve.")
    ap.add_argument("--approve-all", action="store_true", help="Approve all staged documents.")
    args = ap.parse_args()

    if args.approve_all:
        ids = [p.stem for p in sorted(STAGING_DIR.glob("*.json")) if p.name != "index.json"]
    else:
        ids = args.approve or []

    publish_approved(ids)


if __name__ == "__main__":
    main()


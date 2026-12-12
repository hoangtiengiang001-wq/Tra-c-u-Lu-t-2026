"""Build self-contained Single-File HTML bundle & Android APK for Tra cứu Luật 2026.

Usage:
  python crawler/build_apk.py [--init-v2-keystore] [--unsigned-only] [--debug-sign] [--out PATH]
"""
import argparse
import base64
import getpass
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ANDROID_DIR = ROOT / "Mobile_Android"
DEFAULT_SDK = Path(os.environ.get("LOCALAPPDATA", "")) / "Android" / "Sdk"
LOCAL_SIGNING_CFG = ANDROID_DIR / "signing.local.json"


def find_sdk_tools():
    sdk = Path(os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or DEFAULT_SDK)
    bt_root = sdk / "build-tools"
    plat_root = sdk / "platforms"
    if not bt_root.exists() or not plat_root.exists():
        raise RuntimeError(f"Không tìm thấy Android SDK tại {sdk}")

    bt_dirs = sorted(bt_root.iterdir(), key=lambda p: p.name, reverse=True)
    bt_dir = next((d for d in bt_dirs if d.name.startswith("35.")), bt_dirs[0])
    plat_dir = plat_root / "android-35"
    if not plat_dir.exists():
        plat_dir = sorted(plat_root.iterdir(), key=lambda p: p.name, reverse=True)[0]

    tools = {
        "aapt2": bt_dir / "aapt2.exe",
        "d8": bt_dir / "d8.bat",
        "zipalign": bt_dir / "zipalign.exe",
        "apksigner_jar": bt_dir / "lib" / "apksigner.jar",
        "android_jar": plat_dir / "android.jar",
    }
    for k, p in tools.items():
        if not p.exists():
            raise RuntimeError(f"Thiếu công cụ Android SDK '{k}' tại {p}")

    javac = shutil.which("javac")
    keytool = shutil.which("keytool")
    if not javac or not keytool:
        raise RuntimeError("Thiếu JDK (javac / keytool) trong PATH")
    java = shutil.which("java") or str(Path(javac).with_name("java.exe"))
    tools["javac"] = Path(javac)
    tools["java"] = Path(java)
    tools["keytool"] = Path(keytool)
    return tools


def run_cmd(cmd, cwd=None, input_text=None):
    str_cmd = [str(c) for c in cmd]
    res = subprocess.run(
        str_cmd,
        cwd=str(cwd) if cwd else None,
        input=input_text,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if res.returncode != 0:
        raise RuntimeError(f"Command failed ({res.returncode}): {' '.join(str_cmd)}\n{res.stdout}\n{res.stderr}")
    return res


def ensure_v2_release_keystore(tools):
    """Ensure local gitignored release keystore v2 exists (preserves legacy luatmoi2026-release.jks untouched)."""
    ks_v2 = ANDROID_DIR / "luatmoi2026-release-v2.jks"
    if ks_v2.exists() and LOCAL_SIGNING_CFG.exists():
        cfg = json.loads(LOCAL_SIGNING_CFG.read_text(encoding="utf-8"))
        return ks_v2, cfg["alias"], cfg["storePass"]

    ks_pass = secrets.token_urlsafe(24)
    alias = "luatmoi2026_v2"
    with tempfile.TemporaryDirectory(prefix="tcl2026_ks_") as td:
        tmp_ks = Path(td) / ks_v2.name
        run_cmd([
            tools["keytool"], "-genkeypair", "-v",
            "-keystore", tmp_ks,
            "-storepass", ks_pass,
            "-alias", alias,
            "-keypass", ks_pass,
            "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
            "-dname", "CN=Tra Cuu Luat 2026, OU=Legal Reference, O=Tra Cuu Luat 2026, L=Tuyen Quang, C=VN",
        ])
        shutil.copyfile(tmp_ks, ks_v2)

    cfg = {
        "keystore": ks_v2.name,
        "alias": alias,
        "storePass": ks_pass,
    }
    LOCAL_SIGNING_CFG.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Created local release keystore: {ks_v2} + {LOCAL_SIGNING_CFG} (gitignored)")
    return ks_v2, alias, ks_pass


def build_single_file_html(out_path: Path | None = None) -> str:
    html = (ROOT / "index.html").read_text(encoding="utf-8")

    icon192_b64 = base64.b64encode((ROOT / "assets" / "icon-192.png").read_bytes()).decode("ascii")
    icon_uri = f"data:image/png;base64,{icon192_b64}"
    html = html.replace('href="./assets/icon-192.png"', f'href="{icon_uri}"')
    html = html.replace('src="./assets/icon-192.png"', f'src="{icon_uri}"')
    html = re.sub(r'\s*<link\s+rel="manifest"\s+href="[^"]+"\s*/?>', "", html)

    css_text = (ROOT / "css" / "styles.css").read_text(encoding="utf-8")
    html = html.replace(
        '<link rel="stylesheet" href="./css/styles.css">',
        f"<style>\n{css_text}\n</style>",
        1,
    )

    js_files = [
        ROOT / "data" / "blhs.js",
        ROOT / "data" / "bltths.js",
        ROOT / "data" / "cqdt.js",
        ROOT / "data" / "xlvphc.js",
        ROOT / "data" / "docs.js",
        ROOT / "data" / "anle.js",
        ROOT / "js" / "ota-sync.js",
        ROOT / "js" / "investigator-tools.js",
        ROOT / "js" / "app.js",
    ]
    scripts_out = ["<script>window.LUAT_SINGLE_FILE = true;</script>"]
    for jf in js_files:
        raw_js = jf.read_text(encoding="utf-8")
        safe_js = re.sub(r"</script", r"<\/script", raw_js, flags=re.IGNORECASE)
        scripts_out.append(f"<script>\n{safe_js}\n</script>")

    old_scripts_block = (
        '<script src="./data/blhs.js"></script>\n'
        '  <script src="./data/docs.js"></script>\n'
        '  <script src="./js/ota-sync.js"></script>\n'
        '  <script src="./js/investigator-tools.js"></script>\n'
        '  <script src="./js/app.js"></script>'
    )
    if old_scripts_block not in html:
        norm_block = old_scripts_block.replace("\n", "\r\n")
        if norm_block in html:
            old_scripts_block = norm_block
        else:
            raise RuntimeError("Không tìm thấy khối <script> chuẩn trong index.html")

    html = html.replace(old_scripts_block, "\n".join(scripts_out), 1)
    if out_path is not None:
        out_path.write_text(html, encoding="utf-8")
    return html


def get_manifest_version():
    tree = ET.parse(ANDROID_DIR / "AndroidManifest.xml")
    root = tree.getroot()
    ns = "{http://schemas.android.com/apk/res/android}"
    ver_name = root.attrib.get(f"{ns}versionName", "2.3.1")
    ver_code = root.attrib.get(f"{ns}versionCode", "14")
    return ver_name, ver_code


def main():
    ap = argparse.ArgumentParser(description="Build & sign Android APK for Tra cứu Luật 2026")
    ap.add_argument("--unsigned-only", action="store_true", help="Only produce zipaligned unsigned APK")
    ap.add_argument("--debug-sign", action="store_true", help="Sign with temporary local debug keystore for testing")
    ap.add_argument("--init-v2-keystore", action="store_true", help="Create/reuse gitignored luatmoi2026-release-v2.jks for automatic signing")
    ap.add_argument("--legacy-key", action="store_true", help="Force signing with legacy luatmoi2026-release.jks")
    ap.add_argument("--ks-pass-env", default="LUAT_KEYSTORE_PASS", help="Env var holding legacy release keystore password")
    ap.add_argument("--alias", default="", help="Optional keystore alias")
    ap.add_argument("--out", default="", help="Optional output signed APK path")
    ap.add_argument("--save-bundle", default="", help="Optional path to save generated single-file assets/index.html")
    args = ap.parse_args()

    ver_name, ver_code = get_manifest_version()
    tools = find_sdk_tools()

    with tempfile.TemporaryDirectory(prefix="tcl2026_apk_") as td:
        work = Path(td)
        res_src = work / "res"
        shutil.copytree(ANDROID_DIR / "res", res_src)
        manifest_src = work / "AndroidManifest.xml"
        shutil.copyfile(ANDROID_DIR / "AndroidManifest.xml", manifest_src)
        src_tree = work / "src"
        shutil.copytree(ANDROID_DIR / "src", src_tree)
        assets_dir = work / "assets"
        assets_dir.mkdir(parents=True, exist_ok=True)

        bundle_path = assets_dir / "index.html"
        bundle_html = build_single_file_html(bundle_path)
        print(f"Bundled assets/index.html: {len(bundle_html.encode('utf-8')):,} bytes")
        if args.save_bundle:
            Path(args.save_bundle).write_text(bundle_html, encoding="utf-8")

        compiled_res = work / "compiled_res.zip"
        run_cmd([tools["aapt2"], "compile", "--dir", res_src, "-o", compiled_res])

        r_java_dir = work / "gen"
        r_java_dir.mkdir(parents=True, exist_ok=True)
        base_apk = work / "base.apk"
        run_cmd([
            tools["aapt2"], "link",
            "-I", tools["android_jar"],
            "--manifest", manifest_src,
            "-R", compiled_res,
            "-A", assets_dir,
            "--java", r_java_dir,
            "--auto-add-overlay",
            "-o", base_apk,
        ])

        classes_dir = work / "classes"
        classes_dir.mkdir(parents=True, exist_ok=True)
        java_files = list(src_tree.rglob("*.java")) + list(r_java_dir.rglob("*.java"))
        run_cmd([
            tools["javac"],
            "--release", "8",
            "-encoding", "UTF-8",
            "-classpath", tools["android_jar"],
            "-d", classes_dir,
            *[str(p) for p in java_files],
        ])

        class_files = list(classes_dir.rglob("*.class"))
        dex_out = work / "dex"
        dex_out.mkdir(parents=True, exist_ok=True)
        run_cmd([
            "cmd.exe", "/c", str(tools["d8"]),
            "--lib", str(tools["android_jar"]),
            "--min-api", "24",
            "--output", str(dex_out),
            *[str(p) for p in class_files],
        ])
        classes_dex = dex_out / "classes.dex"
        assert classes_dex.exists(), "classes.dex was not generated"

        merged_apk = work / "merged.apk"
        with zipfile.ZipFile(base_apk, "r") as zin, zipfile.ZipFile(merged_apk, "w") as zout:
            for item in zin.infolist():
                data = zin.read(item.filename)
                zi = zipfile.ZipInfo(item.filename)
                zi.compress_type = item.compress_type
                zout.writestr(zi, data)
            zout.write(classes_dex, "classes.dex", compress_type=zipfile.ZIP_DEFLATED)

        aligned_apk = work / "aligned.apk"
        run_cmd([tools["zipalign"], "-f", "-p", "4", merged_apk, aligned_apk])
        print(f"Aligned unsigned APK built: {aligned_apk.stat().st_size:,} bytes (v{ver_name}, build {ver_code})")

        unsigned_dest = ANDROID_DIR / f"TraCuuLuat2026-v{ver_name}-unsigned-aligned.apk"
        shutil.copyfile(aligned_apk, unsigned_dest)

        if args.unsigned_only:
            print(f"Saved unsigned aligned APK: {unsigned_dest}")
            return

        out_apk = Path(args.out) if args.out else (ROOT / "TraCuuLuat2026.apk")
        signed_tmp = work / "signed.apk"

        if args.debug_sign:
            dbg_ks = work / "debug.jks"
            dbg_pass = os.environ.get(args.ks_pass_env) or "android&2026^test"
            pass_file = work / "dbg_pass.txt"
            pass_file.write_text(dbg_pass + "\n", encoding="utf-8")
            run_cmd([
                tools["keytool"], "-genkeypair", "-v",
                "-keystore", dbg_ks,
                "-storepass", dbg_pass,
                "-alias", "androiddebugkey",
                "-keypass", dbg_pass,
                "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
                "-dname", "CN=Android Debug,O=Android,C=US",
            ])
            run_cmd([
                tools["java"], "-Xmx1024M", "-jar", tools["apksigner_jar"], "sign",
                "--ks", dbg_ks,
                "--ks-pass", f"file:{pass_file}",
                "--out", signed_tmp,
                aligned_apk,
            ])
        elif args.init_v2_keystore or (not args.legacy_key and LOCAL_SIGNING_CFG.exists()):
            ks_v2, alias_v2, pass_v2 = ensure_v2_release_keystore(tools)
            ks_tmp = work / ks_v2.name
            shutil.copyfile(ks_v2, ks_tmp)
            pass_file = work / "v2_pass.txt"
            pass_file.write_text(pass_v2 + "\n", encoding="utf-8")
            run_cmd([
                tools["java"], "-Xmx1024M", "-jar", tools["apksigner_jar"], "sign",
                "--v1-signing-enabled", "true",
                "--v2-signing-enabled", "true",
                "--v3-signing-enabled", "true",
                "--ks", ks_tmp,
                "--ks-key-alias", alias_v2,
                "--ks-pass", f"file:{pass_file}",
                "--out", signed_tmp,
                aligned_apk,
            ])
        else:
            ks_src = ANDROID_DIR / "luatmoi2026-release.jks"
            if not ks_src.exists():
                raise RuntimeError(f"Không tìm thấy kho khóa ký phát hành: {ks_src}")
            ks_tmp = work / "release.jks"
            shutil.copyfile(ks_src, ks_tmp)
            ks_pass = os.environ.get(args.ks_pass_env, "")
            if not ks_pass:
                if sys.stdin.isatty():
                    print("Luu y: khi go mat khau se an ky tu tren man hinh de bao mat, go xong bam Enter.")
                    ks_pass = getpass.getpass(f"Nhap mat khau kho khoa ({ks_src.name}): ")
                else:
                    raise RuntimeError(
                        f"Chưa có mật khẩu keystore (biến môi trường {args.ks_pass_env}). "
                        f"Đã tạo APK chưa ký tại: {unsigned_dest}"
                    )
            pass_file = work / "ks_pass.txt"
            pass_file.write_text(ks_pass + "\n", encoding="utf-8")
            sign_cmd = [
                tools["java"], "-Xmx1024M", "-jar", tools["apksigner_jar"], "sign",
                "--v1-signing-enabled", "true",
                "--v2-signing-enabled", "true",
                "--v3-signing-enabled", "true",
                "--ks", ks_tmp,
                "--ks-pass", f"file:{pass_file}",
            ]
            if args.alias:
                sign_cmd.extend(["--ks-key-alias", args.alias])
            sign_cmd.extend(["--out", signed_tmp, aligned_apk])
            run_cmd(sign_cmd)

        res_ver = run_cmd([tools["java"], "-Xmx1024M", "-jar", tools["apksigner_jar"], "verify", "--verbose", "--print-certs", signed_tmp])
        print(res_ver.stdout.strip())
        shutil.copyfile(signed_tmp, out_apk)
        print(f"SUCCESS: Signed APK written to {out_apk} ({out_apk.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()

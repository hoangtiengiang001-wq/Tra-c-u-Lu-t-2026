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
import struct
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


LAW_EDITION_LABELS = {
    "blhs": {"2026": "BLHS 2026", "2015": "BLHS 2015"},
    "bltths": {"2026": "BLTTHS 2026", "2015": "BLTTHS 2015"},
    "cqdt": {"2026": "Luật CQĐT 2026", "2015": "Luật CQĐT 2015"},
    "xlvphc": {"2026": "Luật XLVPHC 2026", "2012_2025": "Luật XLVPHC 2012/2025"},
}


def load_article_registry() -> dict:
    """Load full article lookup tables (by 2026 id/num and by legacy oldNum/relatedOld)."""
    mapping = {
        "blhs": ("blhs.js", "LUAT_DATA_BLHS"),
        "bltths": ("bltths.js", "LUAT_DATA_BLTTHS"),
        "cqdt": ("cqdt.js", "LUAT_DATA_CQDT"),
        "xlvphc": ("xlvphc.js", "LUAT_DATA_XLVPHC"),
    }
    registry = {}
    for code, (fname, var) in mapping.items():
        p = DATA_DIR / fname
        by_id, by_num, by_old = {}, {}, {}
        if p.exists():
            raw = p.read_text(encoding="utf-8").strip()
            prefix = f"window.{var} = "
            arr = json.loads(raw[len(prefix):-1])
            for x in arr:
                xid = str(x["id"])
                by_id[xid] = x
                if x.get("num") is not None:
                    by_num[str(x["num"])] = x
                if x.get("oldNum"):
                    by_old.setdefault(str(x["oldNum"]), []).append(x)
                for ro in (x.get("relatedOld") or []):
                    by_old.setdefault(str(ro), []).append(x)
        registry[code] = {"by_id": by_id, "by_num": by_num, "by_old": by_old}
    return registry


def load_valid_article_ids() -> dict:
    reg = load_article_registry()
    return {code: set(info["by_id"].keys()) | set(info["by_num"].keys()) for code, info in reg.items()}


def _extract_docx_paragraph_lines(p, ns: dict) -> list:
    lines = []
    runs = []
    for r in p.findall(".//w:r", ns):
        va = r.find("./w:rPr/w:vertAlign", ns)
        is_sup = va is not None and va.attrib.get(f"{{{ns['w']}}}val") == "superscript"
        parts = []
        for child in r:
            tag = child.tag.rsplit("}", 1)[-1]
            if tag == "t" and child.text:
                parts.append(child.text)
            elif tag == "tab":
                parts.append(" ")
            elif tag == "br":
                parts.append("\n")
        txt = "".join(parts)
        if not txt:
            continue
        if is_sup and re.fullmatch(r"[\[\]\d,\s]+", txt.strip()):
            continue
        runs.append(txt)
    joined = "".join(runs)
    for ln in joined.splitlines():
        cleaned = norm_viet(ln)
        if cleaned:
            lines.append(cleaned)
    return lines


def _extract_docx_paragraph(p, ns: dict) -> str:
    return norm_viet(" ".join(_extract_docx_paragraph_lines(p, ns)))


def _emit_table_row_paragraphs(cells_lines: list, paras: list) -> None:
    """Emit structured letterhead/signature table rows cleanly as separate lines, or data rows joined by ' · '."""
    non_empty = [c for c in cells_lines if c]
    if not non_empty:
        return
    flat = " ".join(" ".join(c) for c in non_empty)
    is_letterhead = bool(
        re.search(r"CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM|Độc lập\s*-\s*Tự do|^\s*Số\s*:|^\s*Kính\s+gửi\s*:", flat, flags=re.I)
    )
    is_footer_sig = bool(re.search(r"\bNơi\s+nhận\s*:", flat, flags=re.I))
    if is_footer_sig and len(non_empty) >= 2:
        # Put signature cell(s) before "Nơi nhận:" so footer parser cleanly separates signLines & recipients
        noi_cells = [c for c in non_empty if any(re.match(r"^Nơi\s+nhận\s*:", ln, flags=re.I) for ln in c)]
        sig_cells = [c for c in non_empty if c not in noi_cells]
        for c in sig_cells:
            paras.extend(c)
        for c in noi_cells:
            paras.extend(c)
        return
    if is_letterhead:
        for c in non_empty:
            paras.extend(c)
        return
    row_cells = [" ".join(c) for c in non_empty]
    paras.append(" · ".join(row_cells))


def _iter_docx_blocks(container, ns: dict, paras: list) -> None:
    for child in list(container):
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            line = _extract_docx_paragraph(child, ns)
            if line:
                paras.append(line)
        elif tag == "tbl":
            for tr in child.findall("./w:tr", ns):
                cells_lines = []
                for tc in tr.findall("./w:tc", ns):
                    cp_lines = []
                    for cp in tc.findall(".//w:p", ns):
                        cp_lines.extend(_extract_docx_paragraph_lines(cp, ns))
                    if cp_lines:
                        cells_lines.append(cp_lines)
                _emit_table_row_paragraphs(cells_lines, paras)
        else:
            _iter_docx_blocks(child, ns, paras)


def _clean_doc_fields(raw_text: str) -> str:
    """Resolve Word binary field codes (\x13 instr \x14 display \x15) cleanly."""
    # Footnote link fields -> keep clean [num] marker (with a leading space if inline)
    def _repl_field(m):
        instr = m.group(1) or ""
        disp = (m.group(2) or "").strip()
        if re.search(r"_ftnref\d+", instr, flags=re.I):
            num = disp.strip("[] ")
            return f"[{num}] " if num else ""
        if re.search(r"_ftn\d+", instr, flags=re.I):
            num = disp.strip("[] ")
            return f" [{num}]" if num else ""
        if re.search(r"\bHYPERLINK\b", instr, flags=re.I):
            return disp
        return disp

    out = re.sub(r"\x13([^\x14\x15]*)\x14([^\x15]*)\x15", _repl_field, raw_text)
    out = re.sub(r"\x13[^\x15]*\x15", "", out)
    out = re.sub(r"[\x01-\x06\x08\x0c\x0e-\x1f]", "", out)
    return out


def _extract_doc_ole_paragraphs(path: Path) -> list:
    """Extract clean paragraphs from a Word 97-2003 OLE binary (.doc) file (or HTML/text .doc fallback)."""
    try:
        import olefile
    except ImportError as exc:
        raise RuntimeError("Thiếu thư viện 'olefile' để đọc tệp .doc nhị phân.") from exc

    if not olefile.isOleFile(str(path)):
        raw = path.read_text(encoding="utf-8", errors="ignore")
        if "<html" in raw.lower() or "<p" in raw.lower():
            raw = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", raw, flags=re.I)
            raw = re.sub(r"</(p|div|li|tr|h[1-6]|br)\s*>", "\n", raw, flags=re.I)
            raw = html.unescape(re.sub(r"<[^>]+>", " ", raw))
        return [norm_viet(ln) for ln in raw.splitlines() if norm_viet(ln)]

    ole = olefile.OleFileIO(str(path))
    try:
        ws = ole.openstream("WordDocument").read()
        flags = struct.unpack_from("<H", ws, 0x000A)[0]
        tbl_name = "1Table" if (flags & 0x0200) else "0Table"
        tbl = ole.openstream(tbl_name).read()
        fc_clx, lcb_clx = struct.unpack_from("<II", ws, 0x01A2)
        clx = tbl[fc_clx:fc_clx + lcb_clx]

        idx = 0
        plc = b""
        while idx < len(clx):
            clxt = clx[idx]
            if clxt == 0x01:
                cb_grpprl = struct.unpack_from("<H", clx, idx + 1)[0]
                idx += 3 + cb_grpprl
            elif clxt == 0x02:
                lcb = struct.unpack_from("<I", clx, idx + 1)[0]
                plc = clx[idx + 5:idx + 5 + lcb]
                break
            else:
                break
        if not plc:
            raise ValueError(f"Không đọc được PieceTable trong tệp .doc '{path.name}'.")

        n = (len(plc) - 4) // 12
        cps = struct.unpack_from(f"<{n + 1}I", plc, 0)
        pcds_off = (n + 1) * 4
        chunks = []
        for i in range(n):
            cnt = cps[i + 1] - cps[i]
            _, fc_raw, _ = struct.unpack_from("<HIH", plc, pcds_off + i * 8)
            fc = fc_raw & 0x3FFFFFFF
            if fc_raw & 0x40000000:
                chunks.append(ws[fc // 2:fc // 2 + cnt].decode("cp1252", errors="replace"))
            else:
                chunks.append(ws[fc:fc + cnt * 2].decode("utf-16-le", errors="replace"))

        ccp_text = struct.unpack_from("<I", ws, 0x004C)[0]
        main_raw = "".join(chunks)[:ccp_text]
    finally:
        ole.close()

    cleaned = _clean_doc_fields(main_raw)
    paras = []
    # In MS-DOC, table rows end with \x07\r?\x07 (or end-of-cell \x07 followed by row-end \x07).
    # Split lines carefully on \r while preserving table row boundaries.
    row_cells = []
    for block in cleaned.split("\r"):
        if "\x07" in block:
            parts = block.split("\x07")
            for idx_p, part in enumerate(parts):
                sub_lines = [norm_viet(ln) for ln in part.replace("\x0b", "\n").splitlines()]
                sub_lines = [ln for ln in sub_lines if ln]
                if idx_p < len(parts) - 1:
                    if sub_lines:
                        row_cells.append(sub_lines)
                    elif idx_p == len(parts) - 2 and row_cells:
                        # Row terminator \x07\x07
                        _emit_table_row_paragraphs(row_cells, paras)
                        row_cells = []
                else:
                    if sub_lines:
                        row_cells.append(sub_lines)
            if block.endswith("\x07\x07") or (len(parts) >= 2 and parts[-1] == "" and parts[-2] == ""):
                _emit_table_row_paragraphs(row_cells, paras)
                row_cells = []
        else:
            if row_cells:
                _emit_table_row_paragraphs(row_cells, paras)
                row_cells = []
            for sub in block.replace("\x0b", "\n").splitlines():
                ln = norm_viet(sub)
                if ln:
                    paras.append(ln)
    if row_cells:
        _emit_table_row_paragraphs(row_cells, paras)
    return paras


_PDF_STRUCTURAL_START_RE = re.compile(
    r"^(?:Phần\s+[IVXLCDM\d]+|Chương\s+[IVXLCDM\d]+|Mục\s+\d+|Tiểu mục\s+\d+|"
    r"Điều\s+\d+[a-z]?\s*[.:]|Khoản\s+\d+\s*[.:]|\d+[a-zđ]?\.\s|[a-zđ]\)\s|[-–•+]\s|"
    r"Căn cứ\s|Theo đề nghị\s|Nơi nhận|TM\.|KT\.|CHỦ TỊCH|BỘ TRƯỞNG|VIỆN TRƯỞNG|"
    r"CHÁNH ÁN|THỦ TƯỚNG|Số\s*:|CỘNG HÒA|Độc lập|Hà Nội|TP\.|"
    r"QUỐC HỘI|CHÍNH PHỦ|TÒA ÁN|VIỆN KIỂM SÁT|BỘ CÔNG AN|"
    r"NGHỊ QUYẾT|NGHỊ ĐỊNH|THÔNG TƯ|QUYẾT ĐỊNH|CÔNG VĂN|CHỈ THỊ)"
)

_PDF_JOIN_HINT_RE = re.compile(
    r"(?:Bộ luật|Luật|Nghị định|Thông tư|Nghị quyết|Quyết định|Điều|Khoản|Điểm|"
    r"của|và|về|tại|theo|trong|đối với|kể từ)\s*$",
    re.I,
)


def _clean_pdf_lines_to_paragraphs(raw_pages: list, filename: str = "PDF") -> list:
    raw_lines = []
    for txt in raw_pages:
        for ln in (txt or "").splitlines():
            ln = ln.replace("\xad", "").replace("\xa0", " ")
            ln = re.sub(r"\s+([\u0300-\u036f])", r"\1", ln)
            ln = norm_viet(ln)
            if not ln:
                continue
            if re.fullmatch(r"-?\s*\d{1,4}\s*-?", ln) or re.fullmatch(r"Trang\s+\d+(?:\s*/\s*\d+)?", ln, re.I):
                continue
            raw_lines.append(ln)

    if len(" ".join(raw_lines)) < 80:
        raise ValueError(
            f"Tệp PDF '{filename}' không có lớp văn bản (PDF dạng ảnh scan). "
            "Máy hiện chưa cài Tesseract OCR nên hãy dùng tệp .docx hoặc PDF có sẵn lớp chữ."
        )

    paras = []
    for ln in raw_lines:
        if not paras:
            paras.append(ln)
            continue
        prev = paras[-1]
        prev_is_upper = len(prev) >= 4 and prev == prev.upper() and any(c.isalpha() for c in prev)
        curr_is_upper = len(ln) >= 4 and ln == ln.upper() and any(c.isalpha() for c in ln)
        ends_terminal = prev.endswith((".", ";", ":", "!", "?", "…", "”", '"'))
        starts_structural = bool(_PDF_STRUCTURAL_START_RE.match(ln))
        starts_cont = bool(ln) and (ln[0].islower() or ln[0] in ",.;:)]”\"")
        wrapped_line = (
            not prev_is_upper
            and not curr_is_upper
            and not ends_terminal
            and not starts_structural
            and (starts_cont or prev.endswith(",") or len(prev) >= 48 or bool(_PDF_JOIN_HINT_RE.search(prev)))
        )
        if wrapped_line:
            paras[-1] = f"{prev} {ln}"
        else:
            paras.append(ln)
    return paras


def _ocr_pdf_if_available(path: Path) -> list:
    """Optional OCR fallback for scanned PDFs when tesseract (vie) + pdftoppm are installed (e.g. GitHub Actions Ubuntu)."""
    import shutil
    import subprocess
    import tempfile

    if not shutil.which("tesseract") or not shutil.which("pdftoppm"):
        return []
    # Check Vietnamese traineddata is installed
    try:
        langs = subprocess.check_output(["tesseract", "--list-langs"], text=True, stderr=subprocess.STDOUT)
        if "vie" not in langs.splitlines():
            return []
    except Exception:
        return []
    out_pages = []
    with tempfile.TemporaryDirectory(prefix="tcl_ocr_") as td:
        prefix = str(Path(td) / "page")
        subprocess.run(["pdftoppm", "-png", "-r", "220", str(path), prefix], check=True, capture_output=True)
        for img in sorted(Path(td).glob("page-*.png")):
            txt = subprocess.check_output(
                ["tesseract", str(img), "stdout", "-l", "vie", "--psm", "6"],
                text=True,
                stderr=subprocess.DEVNULL,
            )
            out_pages.append(txt)
    return out_pages


def extract_text_from_file(path: Path) -> list:
    ext = path.suffix.lower()
    if ext == ".doc":
        return _extract_doc_ole_paragraphs(path)
    if ext == ".docx":
        with zipfile.ZipFile(path) as zf:
            doc = ET.fromstring(zf.read("word/document.xml"))
            ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
            paras = []
            body = doc.find("w:body", ns)
            _iter_docx_blocks(body if body is not None else doc, ns, paras)
            return paras
    if ext == ".pdf":
        import pdfplumber
        raw_pages = []
        with pdfplumber.open(path) as pdf:
            for page in pdf.pages:
                raw_pages.append(page.extract_text() or "")
        if len(" ".join(raw_pages).strip()) < 80:
            ocr_pages = _ocr_pdf_if_available(path)
            if ocr_pages:
                raw_pages = ocr_pages
        return _clean_pdf_lines_to_paragraphs(raw_pages, path.name)
    raw = path.read_text(encoding="utf-8", errors="ignore")
    if ext in (".html", ".htm"):
        raw = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", raw, flags=re.I)
        raw = re.sub(r"</(p|div|li|tr|h[1-6]|br)\s*>", "\n", raw, flags=re.I)
        raw = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    return [norm_viet(ln) for ln in raw.splitlines() if norm_viet(ln)]


def is_excluded_document(paragraphs: list, filename: str = "", cfg: dict = None) -> tuple:
    cfg = cfg or json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    head_text = filename + "\n" + "\n".join(paragraphs[:40])
    # Neutralize legitimate statutory phrases like "ngôn ngữ không phổ biến" (NĐ 23/2015) before checking header markings
    scan_text = re.sub(r"\b(?:ngôn\s+ngữ|ngòn\s+ngữ|thứ\s+tiếng|hiện\s+tượng|trường\s+hợp)\s+không\s+phổ\s+biến\b", "", head_text, flags=re.I)
    for pat in cfg.get("securityExclusionPatterns", []):
        if re.search(pat, scan_text, flags=re.I):
            return True, f"Matched security/internal exclusion pattern: {pat}"
    return False, ""


def is_compendium_document(paragraphs: list, filename: str = "") -> tuple:
    """Detect multi-document compendium compilations (e.g. FDVN books) that should be split instead of ingested as one doc."""
    head = (filename + "\n" + "\n".join(paragraphs[:30])).lower()
    if re.search(r"tổng hợp\s+(?:các\s+)?(?:hướng dẫn nghiệp vụ|nghị quyết\s+của\s+hội đồng thẩm phán)", head) and (
        re.search(r"từ\s+năm\s+\d{4}\s*[–\-]\s*\d{4}", head) or "mục lục" in head or len(paragraphs) > 400
    ):
        return True, "Multi-document compendium compilation (must be split by individual document rather than ingested whole)"
    return False, ""


def _parse_vn_date(text: str, prefix_regex: str = "") -> tuple:
    """Return (iso_date, dd/mm/yyyy) from 'ngày DD tháng MM năm YYYY' or 'DD/MM/YYYY'."""
    rx_long = re.compile(
        prefix_regex + r"ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(20\d{2})",
        flags=re.I,
    )
    m = rx_long.search(text)
    if not m:
        rx_short = re.compile(
            prefix_regex + r"(?:ngày\s+)?(\d{1,2})[/-](\d{1,2})[/-](20\d{2})",
            flags=re.I,
        )
        m = rx_short.search(text)
    if not m:
        return "", ""
    d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if not (1 <= mo <= 12 and 1 <= d <= 31):
        return "", ""
    return f"{y:04d}-{mo:02d}-{d:02d}", f"{d:02d}/{mo:02d}/{y:04d}"


def detect_doc_metadata(paragraphs: list) -> dict:
    # Restrict doc-number extraction to actual header lines BEFORE body starts (prevents cited NQ inside Câu 1 from hijacking ID)
    header_paras = []
    for p in paragraphs[:35]:
        if re.match(r"^(?:Điều\s+1\b|Câu(?:\s+hỏi)?\s+0?1\b|[IVX]+\.\s+(?:Về|Một|Vướng|Những|Hình)|1\.\s+)", p, flags=re.I):
            break
        header_paras.append(p)
    header_scan = "\n".join(header_paras or paragraphs[:12])
    top = "\n".join(paragraphs[:45])
    # Join wrapped doc-code continuation (hyphen at end of line or start of next line)
    header_joined = re.sub(r"(Số:\s*[0-9]+(?:/[0-9]{4})?/[A-ZĐ0-9&-]+)-\s*\n\s*([A-ZĐ0-9&-]+)", r"\1-\2", header_scan)
    header_joined = re.sub(r"(Số:\s*[0-9]+(?:/[0-9]{4})?/[A-ZĐ0-9&-]+)\s*\n\s*-([A-ZĐ0-9&-]+)", r"\1-\2", header_joined)
    m_num = re.search(
        r"(?:Số|Nghị quyết số|Nghị định số|Thông tư(?:\s+liên\s+tịch)?\s+số|Quyết định số|Công văn số|Chỉ thị số|Hướng dẫn số)\s*:?\s*([0-9]+(?:\s*/\s*[0-9]{4})?\s*/\s*[A-ZĐ0-9]+(?:-[A-ZĐ0-9&]+)*)",
        header_joined,
        flags=re.I,
    )
    doc_code = re.sub(r"\s*([/-])\s*", r"\1", m_num.group(1)).strip().rstrip("/-") if m_num else ""
    doc_code = re.sub(r"\s*(?:V/v|Về)\b.*$", "", doc_code, flags=re.I).strip()

    doc_type = "van_ban_hd"
    doc_type_label = "Văn bản hướng dẫn thi hành"
    category = "nghi_quyet"
    heading_lines = "\n".join(
        p for p in (header_paras or paragraphs[:20])
        if not re.match(r"^(?:căn cứ|theo đề nghị)\b", p, flags=re.I)
    ).upper()
    code_up = doc_code.upper()
    is_giai_dap_hdtp = bool(re.search(r"NỘI DUNG GIẢI ĐÁP|GIẢI ĐÁP TRỰC TUYẾN|TỔNG HỢP.*GIẢI ĐÁP", heading_lines))
    if "TTLT" in code_up or re.search(r"(?:^|\n)\s*THÔNG TƯ LIÊN TỊCH\b", heading_lines):
        doc_type, doc_type_label = "thong_tu_lt", "Thông tư liên tịch"
    elif "/NĐ-CP" in code_up or re.search(r"(?:^|\n)\s*NGHỊ ĐỊNH\b", heading_lines):
        doc_type, doc_type_label = "nghi_dinh", "Nghị định Chính phủ"
    elif "/TT-" in code_up or re.search(r"(?:^|\n)\s*THÔNG TƯ\b", heading_lines):
        doc_type, doc_type_label = "thong_tu", "Thông tư"
    elif "NQ-HĐTP" in code_up or (re.search(r"(?:^|\n)\s*NGHỊ QUYẾT\b", heading_lines) and "HĐTP" in heading_lines):
        doc_type, doc_type_label = "nq_hdtp", "Nghị quyết HĐTP TANDTC"
    elif "/NQ-" in code_up or re.search(r"(?:^|\n)\s*NGHỊ QUYẾT\b", heading_lines):
        doc_type, doc_type_label = "nghi_quyet", "Nghị quyết"
    elif "HDLN" in code_up or re.search(r"(?:^|\n)\s*HƯỚNG DẪN(?:\s+LIÊN\s+NGÀNH)?\s*$", heading_lines):
        doc_type, doc_type_label = "cong_van_hd", "Hướng dẫn liên ngành"
    elif is_giai_dap_hdtp or "/GĐ-TANDTC" in code_up or "/GĐ-" in code_up or re.search(r"(?:^|\n)\s*GIẢI\s+ĐÁP\b", heading_lines):
        doc_type, doc_type_label = "cong_van_hd", "Giải đáp nghiệp vụ TANDTC"
    elif "/QĐ-" in code_up or re.search(r"(?:^|\n)\s*QUYẾT ĐỊNH\b", heading_lines):
        doc_type, doc_type_label = "quyet_dinh", "Quyết định"
    elif "/CV-" in code_up or "CÔNG VĂN" in heading_lines or "V/V " in heading_lines or "VỀ VIỆC " in heading_lines or "/VKSTC-" in code_up or "/TANDTC-" in code_up:
        doc_type, doc_type_label = "cong_van_hd", "Công văn hướng dẫn"
    elif "ÁN LỆ" in heading_lines:
        doc_type, doc_type_label = "an_le", "Án lệ TANDTC"

    preamble_pre_art1 = []
    letterhead_lines = []
    for p in paragraphs[:25]:
        if re.match(r"^(?:Chương\s+[IVXLCDM]+|Điều\s+1\b)", p, flags=re.I):
            break
        if doc_type == "thong_tu_lt" and re.match(r"^THÔNG TƯ LIÊN TỊCH\b", p, flags=re.I) and preamble_pre_art1:
            break
        if not re.match(r"^(?:căn cứ|theo đề nghị)\b", p, flags=re.I):
            preamble_pre_art1.append(p)
        if not letterhead_lines or not re.match(r"^(?:Số|Kính gửi|V/v|Về việc|Ngày|1\.)\b", p, flags=re.I):
            if len(letterhead_lines) < 5 and not re.match(r"^(?:CỘNG HÒA|Độc lập|[-–—]{3,})", p, flags=re.I):
                letterhead_lines.append(p)
    issuing_scope = "\n".join(preamble_pre_art1 or paragraphs[:10]).lower()
    letterhead_scope = "\n".join(letterhead_lines).lower()
    body_cands = [
        "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "Tòa án nhân dân tối cao",
        "Viện kiểm sát nhân dân tối cao",
        "Ủy ban Thường vụ Quốc hội",
        "Quốc hội",
        "Chính phủ",
        "Bộ Công an",
        "Bộ Tư pháp",
        "Bộ Quốc phòng",
        "Bộ Tài chính",
        "Bộ Nông nghiệp và Phát triển nông thôn",
        "Bộ Y tế",
    ]
    body_aliases = [
        ("viện ksnd tối cao", "Viện kiểm sát nhân dân tối cao"),
        ("vksnd tối cao", "Viện kiểm sát nhân dân tối cao"),
        ("tand tối cao", "Tòa án nhân dân tối cao"),
    ]
    def _find_bodies(scope_str: str) -> list:
        norm_scope = re.sub(r"\s+", " ", scope_str)
        hits = []
        for bc in body_cands:
            pos = norm_scope.find(bc.lower())
            if pos >= 0:
                hits.append((pos, bc))
        for pat, canon in body_aliases:
            pos = norm_scope.find(pat)
            if pos >= 0 and all(b != canon for _, b in hits):
                hits.append((pos, canon))
        hits.sort(key=lambda t: t[0])
        out = [bc for _, bc in hits]
        if "Hội đồng Thẩm phán Tòa án nhân dân tối cao" in out and "Tòa án nhân dân tối cao" in out:
            out = [b for b in out if b != "Tòa án nhân dân tối cao"]
        if "Ủy ban Thường vụ Quốc hội" in out and "Quốc hội" in out:
            out = [b for b in out if b != "Quốc hội"]
        return out

    matched_bodies = _find_bodies(letterhead_scope) if doc_type == "cong_van_hd" else []
    if not matched_bodies:
        matched_bodies = _find_bodies(issuing_scope)
    if doc_type == "thong_tu_lt" and len(matched_bodies) >= 2:
        issuing_body = "Liên ngành: " + " - ".join(matched_bodies[:5])
    elif matched_bodies:
        issuing_body = matched_bodies[0]
    else:
        issuing_body = "Cơ quan nhà nước có thẩm quyền"

    # Extract issued date (ngày DD tháng MM năm YYYY or DD/MM/YYYY)
    issued_date, issued_vn = _parse_vn_date(top)
    if not issued_date:
        issued_date = date.today().isoformat()
        y, m, d_part = issued_date.split("-")
        issued_vn = f"{d_part}/{m}/{y}"

    header_block = "\n".join(paragraphs[:8])
    full_text = "\n".join(paragraphs)
    eff_iso, eff_vn = _parse_vn_date(
        header_block,
        r"có hiệu lực(?:\s+thi hành)?(?:\s+(?:kể\s+)?từ)?\s+",
    )
    if not eff_iso:
        eff_iso, eff_vn = _parse_vn_date(
            full_text,
            r"có hiệu lực(?:\s+thi hành)?\s+(?:kể\s+)?từ\s+",
        )
    if not eff_iso:
        eff_iso, eff_vn = issued_date, issued_vn

    # Detect title from heading lines
    title = ""
    amend_note = ""
    m_amend = re.search(r"(\(ĐƯỢC SỬA ĐỔI[^)]+\))", header_block, flags=re.I)
    if m_amend:
        amend_note = " " + m_amend.group(1)
    for i, p in enumerate(paragraphs[:25]):
        if re.match(r"^(NGHỊ ĐỊNH|THÔNG TƯ|QUYẾT ĐỊNH|NGHỊ QUYẾT)\s+[0-9]+/", p, flags=re.I):
            continue
        if re.match(r"^(NGHỊ ĐỊNH|NGHỊ QUYẾT|THÔNG TƯ LIÊN TỊCH|THÔNG TƯ|QUYẾT ĐỊNH|CHỈ THỊ|HƯỚNG DẪN|TỔNG HỢP)\b", p, flags=re.I):
            parts = [p]
            is_tong_hop = p.upper().startswith("TỔNG HỢP")
            for j in range(i + 1, min(i + 7, len(paragraphs))):
                nxt = paragraphs[j].strip()
                if not nxt:
                    break
                if re.match(r"^(?:căn cứ|theo đề nghị|kính gửi|cộng hòa|độc lập|chương\s+[ivxlcdm]+|điều\s+1\b|câu(?:\s+hỏi)?\s+0?1\b|quốc hội\b|bộ trưởng\b|viện trưởng\b|chánh án\b|hội đồng thẩm phán tòa án nhân dân tối cao$|chính phủ$|ủy ban thường vụ\b|[IVX]+\.\s|\()", nxt, flags=re.I):
                    break
                if re.fullmatch(r"[\-—–_=*·•\s]{3,}", nxt):
                    break
                if not is_tong_hop and len(nxt) >= 4 and nxt == nxt.upper() and any(c.isalpha() for c in nxt):
                    break
                parts.append(nxt)
                if len(" ".join(parts)) >= 320:
                    break
            title = " ".join(parts).strip()
            if amend_note and amend_note.strip().lower() not in title.lower():
                title = f"{title}{amend_note}"
            break
        if re.match(r"^(v/v|về việc)\b", p, flags=re.I):
            sub_clean = re.sub(r"\s+·\s+.*$", "", p).strip()
            title = (f"Công văn {doc_code} " if doc_code else "") + sub_clean
            break
        m_inline_vv = re.search(r"\b(V/v\b[:\s].+|Về việc\b\s+.+)$", p, flags=re.I)
        if doc_type == "cong_van_hd" and m_inline_vv:
            sub_clean = re.sub(r"\s+·\s+.*$", "", m_inline_vv.group(1)).strip()
            title = (f"Công văn {doc_code} " if doc_code else "") + sub_clean
            break
    if not title:
        title = paragraphs[0][:180] if paragraphs else "Văn bản hướng dẫn thi hành"

    if "HDLN" in code_up:
        short_prefix = "HDLN"
    elif is_giai_dap_hdtp and not doc_code:
        short_prefix = "GĐ-HĐTP"
    else:
        short_prefix = {
            "nghi_dinh": "NĐ",
            "nq_hdtp": "NQ",
            "nghi_quyet": "NQ",
            "thong_tu_lt": "TTLT",
            "thong_tu": "TT",
            "quyet_dinh": "QĐ",
            "an_le": "Án lệ",
            "cong_van_hd": "CV",
        }.get(doc_type, "VB")
    if doc_code:
        display_code = doc_code if any(doc_code.upper().startswith(k) for k in ("NQ", "NĐ", "TT", "CV", "QĐ", "HDLN", "ÁN LỆ")) else f"{short_prefix} {doc_code}".strip()
        slug = re.sub(r"[^a-z0-9]+", "-", strip_accents(display_code)).strip("-")
    elif is_giai_dap_hdtp:
        display_code = f"Giải đáp HĐTP {issued_vn}"
        slug = f"gd-hdtp-{issued_vn.replace('/', '-')}"
    else:
        hash6 = hashlib.sha256("\n".join(paragraphs).encode("utf-8")).hexdigest()[:6]
        display_code = f"{short_prefix} ({issued_vn})"
        slug_title = re.sub(r"[^a-z0-9]+", "-", strip_accents(title[:48])).strip("-")
        slug = f"{strip_accents(short_prefix)}-{slug_title}-{hash6}".strip("-")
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
    ("cqdt", re.compile(r"(?:Luật\s+Tổ\s+chức\s+cơ\s+quan\s+điều\s+tra\s+hình\s+sự|Luật\s+(?:TC)?CQĐT(?:HS)?)", re.I)),
    ("bltths", re.compile(r"(?:Bộ\s+luật\s+Tố\s+tụng\s+hình\s+sự|\bBLTTHS\b)", re.I)),
    ("blhs", re.compile(r"(?:Bộ\s+luật\s+Hình\s+sự|\bBLHS\b)", re.I)),
    ("xlvphc", re.compile(r"(?:Luật\s+Xử\s+lý\s+vi\s+phạm\s+hành\s+chính|Luật\s+XLVPHC)", re.I)),
]


def detect_law_edition_for_code(code: str, scope_lower: str, issued_date: str = "") -> str:
    """Distinguish whether a document implements the 2026 Code or the current pre-2027 (2015/2012) Code."""
    new_markers = {
        "blhs": ("36/2026/qh16", "54/2026/qh16", "bộ luật hình sự năm 2026", "bộ luật hình sự số 36/2026"),
        "bltths": ("50/2026/qh16", "60/2026/qh16", "bộ luật tố tụng hình sự năm 2026", "bộ luật tố tụng hình sự số 50/2026"),
        "cqdt": ("35/2026/qh16", "luật tổ chức cơ quan điều tra hình sự năm 2026", "số 35/2026/qh16"),
        "xlvphc": ("40/2026/qh16", "luật xử lý vi phạm hành chính năm 2026", "số 40/2026/qh16"),
    }
    old_markers = {
        "blhs": ("100/2015/qh13", "bộ luật hình sự năm 2015", "12/2017/qh14", "86/2025/qh15"),
        "bltths": ("101/2015/qh13", "bộ luật tố tụng hình sự năm 2015", "99/2025/qh15"),
        "cqdt": ("99/2015/qh13", "luật tổ chức cơ quan điều tra hình sự năm 2015"),
        "xlvphc": ("15/2012/qh13", "67/2020/qh14", "88/2025/qh15", "63/vbhn", "luật xử lý vi phạm hành chính năm 2012"),
    }
    legacy_tag = "2012_2025" if code == "xlvphc" else "2015"
    if any(m in scope_lower for m in new_markers.get(code, ())):
        return "2026"
    if any(m in scope_lower for m in old_markers.get(code, ())):
        return legacy_tag
    if issued_date and issued_date < "2026-11-20":
        return legacy_tag
    return "2026"


def _pick_best_old_match(candidates: list, old_num: str) -> dict:
    if not candidates:
        return None
    for c in candidates:
        if str(c.get("oldNum") or "") == old_num and c.get("status") != "abolished":
            return c
    for c in candidates:
        if str(c.get("oldNum") or "") == old_num:
            return c
    return candidates[0]


def extract_targets_and_links(
    paragraphs: list,
    valid_ids: dict = None,
    cfg: dict = None,
    forced_targets: list = None,
    issued_date: str = "",
    return_editions: bool = False,
) -> tuple:
    cfg = cfg or json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    registry = load_article_registry()
    full_text = "\n".join(paragraphs)
    preamble = "\n".join(paragraphs[:70])
    basis_lines = "\n".join(p for p in paragraphs if re.match(r"^(?:căn cứ|thi hành|hướng dẫn)\b", p, re.I))
    match_scope = f"{preamble}\n{basis_lines}"
    match_scope_lower = match_scope.lower()

    target_codes = [c for c in (forced_targets or []) if c in cfg["targetLawRules"]]
    for code, rule in cfg["targetLawRules"].items():
        if code in target_codes:
            continue
        if any(bid.lower() in full_text.lower() for bid in rule["basisIdentifiers"]):
            target_codes.append(code)
            continue
        if any(pat.lower() in match_scope_lower for pat in rule["namePatterns"]):
            target_codes.append(code)

    target_editions = {
        c: detect_law_edition_for_code(c, match_scope_lower, issued_date=issued_date)
        for c in target_codes
    }

    # Extract article-level citations across paragraphs, tracking current source "Điều X"
    cur_src_ref = "Quy định chung"
    links = []
    seen = set()

    law_scan_re = re.compile(
        r"(Bộ\s+luật\s+Tố\s+tụng\s+dân\s+sự(?:\s+năm\s+\d{4})?|\bBLTTDS\b|"
        r"Bộ\s+luật\s+Dân\s+sự(?:\s+năm\s+\d{4})?|\bBLDS\b|"
        r"Luật\s+Tố\s+tụng\s+hành\s+chính(?:\s+năm\s+\d{4})?|\bLTTHC\b|"
        r"Luật\s+Thi\s+hành\s+án\s+hình\s+sự(?:\s+năm\s+\d{4})?|\bTHAHS\b|"
        r"Luật\s+Thi\s+hành\s+án\s+dân\s+sự(?:\s+năm\s+\d{4})?|"
        r"Luật\s+Giám\s+định\s+tư\s+pháp(?:\s+năm\s+\d{4})?|"
        r"Luật\s+Tư\s+pháp\s+người\s+chưa\s+thành\s+niên(?:\s+năm\s+\d{4})?|"
        r"Luật\s+Quản\s+lý,\s*sử\s+dụng\s+vũ\s+khí,\s*vật\s+liệu\s+nổ\s+và\s+công\s+cụ\s+hỗ\s+trợ|"
        r"Luật\s+Hôn\s+nhân\s+và\s+gia\s+đình(?:\s+năm\s+\d{4})?|"
        r"Luật\s+Đất\s+đai(?:\s+năm\s+\d{4})?|"
        r"Luật\s+Tổ\s+chức\s+cơ\s+quan\s+điều\s+tra\s+hình\s+sự(?:\s+năm\s+(?!1999|2003)\d{4})?|Luật\s+(?:TC)?CQĐT(?:HS)?|"
        r"Bộ\s+luật\s+Tố\s+tụng\s+hình\s+sự(?:\s+năm\s+\d{4})?|\bBLTTHS\b|"
        r"Bộ\s+luật\s+Hình\s+sự(?:\s+năm\s+\d{4})?|\bBLHS\b|"
        r"Luật\s+Xử\s+lý\s+vi\s+phạm\s+hành\s+chính(?:\s+năm\s+\d{4})?|Luật\s+XLVPHC|"
        r"Bộ\s+luật\s+này)",
        flags=re.I,
    )
    ref_chunk_re = re.compile(
        r"((?:(?:các\s+điều|điểm\s+[a-zđ]|khoản\s+\d+[a-z]?|chương\s+[ivxlcdm]+|mục\s+\d+|điều|và|hoặc|[–\-]|,|\d+[a-z]?|[a-zđ](?=\s*(?:,|và\b|hoặc\b)))\s*)+)$",
        flags=re.I,
    )

    def roman_section_has_items(from_idx: int, exp_num: int):
        exp_rx = re.compile(rf"^{exp_num}\.\s+") if exp_num > 1 else None
        for k in range(from_idx + 1, len(paragraphs)):
            probe = paragraphs[k]
            if re.match(r"^([IVX]{1,4})\.\s+", probe) and len(probe) <= 130:
                return ""
            if re.match(r"^(?:1\.\s+|Câu(?:\s+hỏi)?\s+\d+\s*[.:])", probe, flags=re.I):
                return "one"
            if exp_rx and exp_rx.match(probe):
                return "cont"
        return ""

    cur_roman = ""
    cur_anchor = "Toàn văn"
    cur_src_ref = "Toàn văn văn bản"
    in_statute_articles = False
    expected_num = 1
    quote_depth = 0
    cur_article_paras = []
    last_code_in_doc = target_codes[0] if len(target_codes) == 1 else ""
    for idx_p, p in enumerate(paragraphs):
        if re.match(r"^[AB]\.\s+[A-ZÀ-ỸĐ]", p) and p == p.upper() and len(p) <= 140:
            cur_roman = ""
            cur_anchor = "Toàn văn"
            cur_src_ref = p[:75]
            expected_num = 1
            quote_depth = 0
            cur_article_paras = []
        m_roman = re.match(r"^([IVX]{1,4})\.\s+(.+)$", p)
        rom_match_type = ""
        if m_roman and len(p) <= 140 and not re.match(r"^\d", m_roman.group(2)):
            rom_match_type = roman_section_has_items(idx_p, expected_num)
        if m_roman and len(p) <= 140 and (not p.endswith(".") or rom_match_type) and not re.match(r"^\d", m_roman.group(2)):
            cur_roman = m_roman.group(1).upper()
            cur_anchor = f"Mục {cur_roman}"
            cur_src_ref = f"Mục {cur_roman} ({m_roman.group(2)[:70]})"
            if rom_match_type == "one" or cur_roman == "I" or not rom_match_type:
                expected_num = 1
            quote_depth = 0
            cur_article_paras = []
            if re.search(r"dân\s+sự|hành\s+chính|khiếu\s+kiện|tố\s+tụng\s+dân|kinh\s+doanh", m_roman.group(2), flags=re.I) and "xử lý hành chính" not in m_roman.group(2).lower():
                last_code_in_doc = ""
        m_cau = re.match(r"^(Câu(?:\s+hỏi)?\s+0*(\d+))\s*[.:]\s*(.*)$", p, flags=re.I)
        m_dec = re.match(r"^(\d+\.\d+)\.\s+(.*)$", p)
        m_sub = re.match(r"^(\d+)\.\s+(.*)$", p)
        m_head = re.match(r"^(Điều\s+\d+[a-z]?)\.\s*(.*)$", p)
        is_statute_head = bool(m_head and (in_statute_articles or re.match(r"^Điều\s+0?1\b", p)))
        scan_p = p
        if is_statute_head:
            in_statute_articles = True
            cur_anchor = m_head.group(1)
            cur_src_ref = f"{m_head.group(1)} ({m_head.group(2)[:70]})".strip()
            scan_p = m_head.group(2).strip()
            quote_depth = 0
            cur_article_paras = []
        elif not in_statute_articles and m_cau and quote_depth <= 0:
            cur_anchor = f"Câu {int(m_cau.group(2))}"
            cur_src_ref = f"{cur_anchor} — {m_cau.group(3)[:75]}".strip(" —")
            cur_article_paras = []
        elif not in_statute_articles and m_dec and quote_depth <= 0 and int(m_dec.group(1).split(".")[0]) <= 120:
            cur_anchor = f"Mục {m_dec.group(1)}"
            cur_src_ref = f"{cur_anchor} ({m_dec.group(2)[:70]})".strip()
            cur_article_paras = []
        elif not in_statute_articles and m_sub and quote_depth <= 0 and 1 <= int(m_sub.group(1)) <= 120 and len(m_sub.group(2)) >= 4 and not p.startswith("“"):
            num_val = int(m_sub.group(1))
            prev_line = cur_article_paras[-1] if cur_article_paras else ""
            has_upcoming_expected = num_val == 1 and expected_num > 2 and any(
                re.match(rf"^{expected_num}\.\s+", paragraphs[k])
                for k in range(idx_p + 1, min(len(paragraphs), idx_p + 20))
            )
            looks_answer_sub = (
                num_val == 1
                and expected_num > 2
                and bool(re.match(r"^(?:trả\s+lời|giải\s+đáp)\s*:\s*$", prev_line, flags=re.I))
            )
            if num_val == expected_num or (num_val == 1 and not has_upcoming_expected and not looks_answer_sub):
                expected_num = num_val + 1
                prefix_sec = f"{cur_roman}." if cur_roman else ""
                cur_anchor = f"Mục {prefix_sec}{m_sub.group(1)}"
                cur_src_ref = f"{cur_anchor} ({m_sub.group(2)[:70]})".strip()
                cur_article_paras = []
            else:
                cur_article_paras.append(p)
        else:
            cur_article_paras.append(p)
        quote_depth = max(0, quote_depth + p.count("“") - p.count("”"))
        if p.endswith("?") or re.match(r"^Về nội dung này\b", p, flags=re.I):
            quote_depth = 0
        if not scan_p or scan_p.lower().startswith("căn cứ "):
            continue

        prev_law_end = 0
        last_code_is_old = False
        for m_law in law_scan_re.finditer(scan_p):
            law_str = m_law.group(1)
            law_str_low = law_str.lower()
            tail_after = scan_p[m_law.start():m_law.end() + 32].lower()
            if any(tag in law_str_low or tag in tail_after for tag in ("năm 1999", "năm 2003", "19/2003/qh11", "19/2003/qhl1", "15/1999/qh10")):
                prev_law_end = m_law.end()
                last_code_in_doc = ""
                last_code_is_old = True
                continue
            prefix = re.sub(r"\s+của\s*$", "", scan_p[prev_law_end:m_law.start()], flags=re.I)
            prev_law_end = m_law.end()
            t_code = None
            if "bộ luật này" in law_str_low:
                if last_code_is_old:
                    continue
                t_code = last_code_in_doc or (target_codes[0] if len(target_codes) == 1 else None)
            else:
                last_code_is_old = False
                for cand_code, rx in LAW_NAME_TO_CODE:
                    if rx.search(law_str):
                        t_code = cand_code
                        last_code_in_doc = cand_code
                        break
            if not t_code:
                last_code_in_doc = ""
                continue
            # Also catch earlier "Điều X ... và [tên tội] quy định tại Điều Y của Bộ luật..." in the same sentence
            m_ref = ref_chunk_re.search(prefix)
            if not m_ref:
                continue
            cite_phrases = [m_ref.group(1).strip(" ,;-")]
            before_ref = prefix[:m_ref.start()]
            # Look inside the same sentence (after last '.') for an earlier "Điều N ... (và|hoặc) Tội ... quy định tại" sharing this Law
            last_sent = before_ref.split(".")[-1]
            for extra_m in re.finditer(r"((?:điểm\s+[a-zđ]\s+)?(?:khoản\s+\d+[a-z]?\s+)?(?:các\s+)?điều\s+\d+[a-z]?(?:\s*(?:,|và|hoặc|[–\-])\s*(?:điều\s+)?\d+[a-z]?)*)", last_sent, flags=re.I):
                ep = extra_m.group(1).strip(" ,;-")
                ctx_win = last_sent[max(0, extra_m.start() - 50):extra_m.end() + 55]
                if ep and not re.search(r"\b(?:nghị\s+định|thông\s+tư|ttlt|nghị\s+quyết|quyết\s+định|pháp\s+lệnh|năm\s+1999|năm\s+2003|19/2003/qh11|luật\s+(?!hình|tố\s+tụng\s+hình|tổ\s+chức\s+cơ\s+quan|xử\s+lý\s+vi\s+phạm))", ctx_win, flags=re.I):
                    cite_phrases.insert(0, ep)
            if t_code not in target_codes:
                target_codes.append(t_code)
                target_editions[t_code] = detect_law_edition_for_code(
                    t_code, match_scope_lower, issued_date=issued_date
                )

            # Determine which edition this specific citation refers to
            if "năm 2026" in law_str_low:
                cited_edition = "2026"
            elif "năm 2015" in law_str_low:
                cited_edition = "2015"
            elif "năm 2012" in law_str_low:
                cited_edition = "2012_2025"
            else:
                cited_edition = target_editions.get(t_code, "2026")

            for cite_phrase in cite_phrases:
                if not re.search(r"\b(?:điều|các\s+điều)\b", cite_phrase, flags=re.I):
                    continue
                # Split multi-Điều list like "khoản 1 Điều 141, khoản 1 Điều 142" so each Điều keeps only its own clause
                sub_cites = re.split(
                    r"(?:,\s*|\s+(?:và|hoặc)\s+)(?=(?:(?:điểm\s+[a-zđ](?:\s*(?:,|và|hoặc)\s*[a-zđ])*\s+)?(?:khoản\s+\d+[a-z]?(?:\s*(?:,|và|hoặc)\s*\d+[a-z]?)*\s+)?(?:các\s+)?điều\s+\d+))",
                    cite_phrase,
                    flags=re.I,
                )
                for sub_c in sub_cites:
                    sub_c = sub_c.strip(" ,;-")
                    if not re.search(r"\b(?:điều|các\s+điều)\b", sub_c, flags=re.I):
                        continue
                    # Extract clause/point prefix before "Điều" cleanly (only điểm/khoản tokens, never stray article numbers)
                    m_clause_part = re.match(r"^(.*?)\b(?:các\s+)?điều\b", sub_c, flags=re.I)
                    raw_cl = m_clause_part.group(1).strip(" ,;-") if m_clause_part else ""
                    m_clean_cl = re.search(
                        r"((?:các\s+)?(?:điểm\s+[a-zđ](?:\s*(?:,|và|hoặc)\s*(?:điểm\s+)?[a-zđ])*|khoản\s+\d+[a-z]?(?:\s*(?:,|và|hoặc)\s*(?:khoản\s+)?\d+[a-z]?)*)(?:\s*(?:,|và|hoặc|\s)\s*(?:(?:các\s+)?(?:điểm\s+[a-zđ](?:\s*(?:,|và|hoặc)\s*(?:điểm\s+)?[a-zđ])*|khoản\s+\d+[a-z]?(?:\s*(?:,|và|hoặc)\s*(?:khoản\s+)?\d+[a-z]?)*)))*)$",
                        raw_cl,
                        flags=re.I,
                    )
                    cited_clause = m_clean_cl.group(1).strip(" ,;-") if m_clean_cl else ""
                    clause_match_nums = re.findall(r"\bkhoản\s+(\d+[a-z]?)", cited_clause, flags=re.I) if cited_clause else []
                    clause_match_points = [pt.lower() for pt in re.findall(r"\bđiểm\s+([a-zđ])(?=\s|$|,)", cited_clause, flags=re.I)] if cited_clause else []

                    # Strip clause/point/chapter markers before extracting article IDs and ranges
                    clean_nums = re.sub(
                        r"\bkhoản\s+\d+[a-z]?(?:\s*(?:,|và|hoặc)\s*(?:khoản\s+)?\d+[a-z]?)*|"
                        r"\bđiểm\s+[a-zđ](?:\s*(?:,|và|hoặc)\s*(?:điểm\s+)?[a-zđ])*|"
                        r"\bchương\s+[ivxlcdm]+\b|\bmục\s+\d+\b",
                        " ",
                        sub_c,
                        flags=re.I,
                    )
                    art_nums = []
                    for rng in re.finditer(r"(\d+)\s*[–\-]\s*(\d+)", clean_nums):
                        a, b = int(rng.group(1)), int(rng.group(2))
                        if 0 < b - a <= 20:
                            art_nums.extend(str(k) for k in range(a, b + 1))
                    for single in re.findall(r"\b(\d+[a-z]?)\b", clean_nums):
                        if single not in art_nums:
                            art_nums.append(single)

                    code_reg = registry.get(t_code) or {"by_id": {}, "by_num": {}, "by_old": {}}
                    for anum in art_nums:
                        if cited_edition == "2026":
                            art_obj = code_reg["by_id"].get(anum) or code_reg["by_num"].get(anum)
                            if not art_obj:
                                continue
                            resolved_id = str(art_obj["id"])
                            mapped_from_old = False
                            relation = "huong_dan_thi_hanh"
                            summary = f"Hướng dẫn / quy định chi tiết {sub_c} {law_str}."
                        else:
                            art_obj = _pick_best_old_match(code_reg["by_old"].get(anum) or [], anum)
                            if not art_obj:
                                continue
                            resolved_id = str(art_obj["id"])
                            new_num = str(art_obj.get("num") or resolved_id.replace("old_", ""))
                            mapped_from_old = (new_num != str(anum)) or (art_obj.get("status") == "abolished")
                            relation = "huong_dan_luat_hien_hanh"
                            old_lbl = LAW_EDITION_LABELS.get(t_code, {}).get(cited_edition, law_str)
                            new_lbl = LAW_EDITION_LABELS.get(t_code, {}).get("2026", t_code.upper())
                            if art_obj.get("status") == "abolished":
                                summary = f"Áp dụng cho Điều {anum} {old_lbl} (điều đã bãi bỏ/chuyển hóa tại {new_lbl})."
                            elif mapped_from_old:
                                summary = f"Áp dụng cho Điều {anum} {old_lbl} (quy đổi tương ứng Điều {new_num} {new_lbl})."
                            else:
                                summary = f"Áp dụng cho Điều {anum} {old_lbl} (giữ nguyên số Điều {new_num} {new_lbl})."

                        key = (t_code, resolved_id, cur_src_ref, cited_edition, anum, cited_clause)
                        if key in seen:
                            continue
                        seen.add(key)
                        link_obj = {
                            "targetCode": t_code,
                            "articleId": resolved_id,
                            "citedEdition": cited_edition,
                            "citedArticleNum": str(anum),
                            "mappedFromOld": mapped_from_old,
                            "sectionAnchor": cur_anchor,
                            "sourceRef": cur_src_ref,
                            "relation": relation,
                            "summary": summary,
                            "excerpt": p[:380]
                        }
                        if cited_clause:
                            link_obj["citedClause"] = cited_clause
                            link_obj["clause2026"] = cited_clause
                        if clause_match_nums:
                            link_obj["clauseMatchNums"] = clause_match_nums
                        if clause_match_points:
                            link_obj["clauseMatchPoints"] = clause_match_points
                        links.append(link_obj)

    if return_editions:
        return target_codes, links, target_editions
    return target_codes, links


def parse_legal_document(
    paragraphs: list,
    source_url: str = "",
    filename: str = "",
    forced_targets: list = None,
) -> dict:
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    excluded, reason = is_excluded_document(paragraphs, filename=filename, cfg=cfg)
    if excluded:
        raise ValueError(f"Document rejected by safety filter: {reason}")
    is_comp, comp_reason = is_compendium_document(paragraphs, filename=filename)
    if is_comp:
        raise ValueError(f"Compendium skipped: {comp_reason}")

    meta = detect_doc_metadata(paragraphs)
    target_codes, guiding_links, target_editions = extract_targets_and_links(
        paragraphs,
        cfg=cfg,
        forced_targets=forced_targets,
        issued_date=meta.get("issuedDate", ""),
        return_editions=True,
    )
    if not target_codes:
        raise ValueError("Document does not reference any of the 4 target codes (BLHS, BLTTHS, CQĐT, XLVPHC).")

    has_2026 = any(ed == "2026" for ed in target_editions.values())
    law_era = "2026" if has_2026 else "current_2015"
    if law_era == "2026":
        law_era_label = "Thi hành Luật mới 2026"
    else:
        ed_names = [
            LAW_EDITION_LABELS.get(c, {}).get(target_editions.get(c, "2015"), c.upper())
            for c in target_codes
        ]
        law_era_label = f"Áp dụng cho {', '.join(ed_names)} (luật hiện hành trước 01/3/2027)"

    linked_preview = []
    seen_lp = set()
    for gl in guiding_links[:12]:
        k = (gl["targetCode"], gl["articleId"])
        if k not in seen_lp:
            seen_lp.add(k)
            if gl.get("citedEdition") != "2026" and gl.get("citedArticleNum"):
                lbl = f"Đ.{gl['citedArticleNum']} ({gl['citedEdition']}) → Đ.{gl['articleId']} ({gl['targetCode'].upper()} 2026)"
            else:
                lbl = f"Đ.{gl['articleId']} ({gl['targetCode'].upper()})"
            linked_preview.append({
                "code": gl["targetCode"],
                "num": gl["articleId"],
                "citedNum": gl.get("citedArticleNum"),
                "citedEdition": gl.get("citedEdition"),
                "label": lbl
            })

    if law_era == "2026":
        subtitle = f"{meta['issuingBody']} · {meta['badge']} · Liên kết {len(guiding_links)} mục điều khoản"
    else:
        subtitle = f"{meta['issuingBody']} · {meta['badge']} · {law_era_label}" + (
            f" · Quy đổi đối chiếu {len(guiding_links)} mục điều khoản sang Luật 2026"
            if guiding_links
            else " · Gắn tham khảo chuyển tiếp"
        )

    search_blob = " ".join([
        meta["code"], meta["title"], subtitle, meta["docTypeLabel"], law_era_label,
        " ".join(paragraphs),
        " ".join(f"{g['sourceRef']} {g['summary']}" for g in guiding_links)
    ])

    return {
        **meta,
        "lawEra": law_era,
        "lawEraLabel": law_era_label,
        "targetLawEditions": target_editions,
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

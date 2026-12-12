"""Integrate legal guidance documents from 'Hướng dẫn áp dụng Luật/' into Tra cứu Luật 2026.

Reads verbatim document text from the .doc/.docx files via citation_extractor,
attaches verified article & clause-level guidingLinks to BLHS and BLTTHS (plus
applicable XLVPHC links), saves approved JSONs to crawler/approved/, merges into
data/docs.js, and publishes signed OTA pack updates/delta-2026.12.4.json.
"""
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

CRAWLER_DIR = Path(__file__).resolve().parent
ROOT_DIR = CRAWLER_DIR.parent
if str(CRAWLER_DIR) not in sys.path:
    sys.path.insert(0, str(CRAWLER_DIR))

from citation_extractor import (
    detect_doc_metadata,
    extract_text_from_file,
    load_article_registry,
    strip_accents,
)
from import_local import merge_into_docs_js

GUIDANCE_DIR = ROOT_DIR / "Hướng dẫn áp dụng Luật"
APPROVED_DIR = CRAWLER_DIR / "approved"
UPDATES_DIR = ROOT_DIR / "updates"
MANIFEST_PATH = UPDATES_DIR / "manifest.json"
DOCS_JS_PATH = ROOT_DIR / "data" / "docs.js"
PACK_VERSION = "2026.12.4"


def _extract_section_blocks(paragraphs: list) -> dict:
    """Index paragraphs by clean section anchors like 'I.1', 'II.3', '1.1', '2.1', '1', 'II', 'ALL'."""
    blocks = {}
    cur_roman = ""
    cur_key = None
    cur_lines = []
    quote_depth = 0
    expected_num = 1

    def _flush():
        nonlocal cur_key, cur_lines, quote_depth
        if cur_key and cur_lines:
            blocks[cur_key] = list(cur_lines)
        cur_key = None
        cur_lines = []
        quote_depth = 0

    for p in paragraphs:
        if re.match(
            r"^Nơi\s+nhận\s*:|^Trên\s+đây\s+là\s+(?:kết\s+quả|hướng\s+dẫn|nội\s+dung)\b|"
            r"^Chánh\s+án\s+Tòa\s+án\s+nhân\s+dân\s+tối\s+cao\s+xin\s+chân\s+thành\s+cảm\s+ơn|^Trân\s+trọng\./",
            p,
            re.I,
        ):
            _flush()
            break
        m_rom = re.match(r"^([IVX]{1,4})\.\s+(.+)$", p)
        if m_rom and len(p) <= 130 and not p.endswith(".") and not re.match(r"^([IVX]{1,4})\.\s+\d", p):
            _flush()
            cur_roman = m_rom.group(1).upper()
            cur_key = cur_roman
            cur_lines = [p]
            expected_num = 1
            continue

        m_sub = re.match(r"^(\d+\.\d+)\.\s+(.*)$", p)
        if m_sub and quote_depth <= 0:
            _flush()
            cur_key = m_sub.group(1)
            cur_lines = [p]
            quote_depth = max(0, p.count("“") - p.count("”"))
            continue

        m_num = re.match(r"^(\d+)\.\s+(.*)$", p)
        if m_num and not (cur_key and re.match(r"^\d+\.\d+$", cur_key)):
            num_val = int(m_num.group(1))
            is_explicit_item = bool(re.match(r"^(?:Nội dung\s+thứ|Về\s+việc|Đối\s+với\s+một\s+số)\b", m_num.group(2), re.I))
            looks_like_quoted_statute = (not is_explicit_item) and (
                quote_depth > 0
                or p.startswith("“")
                or (cur_lines and re.search(r"(?:quy\s+định(?:\s+như\s+sau)?|hướng\s+dẫn|như\s+sau)\s*:\s*$", cur_lines[-1], re.I))
            )
            if not looks_like_quoted_statute and (num_val == expected_num or num_val == 1):
                _flush()
                cur_key = f"{cur_roman}.{num_val}" if cur_roman else str(num_val)
                cur_lines = [p]
                quote_depth = max(0, p.count("“") - p.count("”"))
                expected_num = num_val + 1
                continue

        if cur_key:
            cur_lines.append(p)
            quote_depth = max(0, quote_depth + p.count("“") - p.count("”"))
            if p.endswith("?") or re.match(r"^Về nội dung này\b", p, re.I):
                quote_depth = 0

    _flush()
    # Build clean ALL body excluding letterhead, date, and Kính gửi recipient bullets
    all_clean = []
    in_kinh_gui = False
    for p in paragraphs:
        if re.match(r"^Nơi\s+nhận\s*:|^KT\.|^TM\.|^TL\.|^CHÁNH ÁN|^PHÓ CHÁNH ÁN|^VỤ TRƯỞNG", p, re.I):
            break
        if re.match(r"^(?:TÒA ÁN|VIỆN KIỂM SÁT|HỘI ĐỒNG THẨM PHÁN|CỘNG HÒA|Độc lập|[-–—]{3,}|Số:|V/v|Hà Nội,|TP\.|Trân trọng)", p, re.I):
            in_kinh_gui = False
            continue
        if re.match(r"^Kính\s+gửi\s*:", p, re.I):
            in_kinh_gui = True
            continue
        if in_kinh_gui:
            if p.startswith(("-", "–")) and len(p) <= 120:
                continue
            in_kinh_gui = False
        all_clean.append(p)
    blocks["ALL"] = all_clean
    return blocks


def _section_excerpt(blocks: dict, block_key: str, max_chars: int = 1800) -> str:
    if block_key not in blocks and block_key != "ALL":
        raise KeyError(f"Missing extracted section block: {block_key!r}")
    lines = blocks.get(block_key) or blocks.get("ALL") or []
    if len(lines) > 1 and not re.match(r"^(?:[a-zđ]\)|[-–•+]|\d+\.)", lines[1]):
        # Strip pure question/heading line only when next line is prose answer (not sub-points a), b))
        first = lines[0]
        if first.endswith("?") or first.endswith(":") or len(first) <= 180 or re.match(r"^[IVX]+\.\s+", first):
            body_lines = lines[1:]
        else:
            body_lines = lines
    else:
        body_lines = lines
    joined = "\n".join(body_lines).strip()
    if len(joined) <= max_chars:
        return joined
    cut = joined[:max_chars]
    last_dot = max(cut.rfind(". "), cut.rfind(".\n"))
    if last_dot > max_chars * 0.6:
        return cut[: last_dot + 1].strip()
    return cut.rsplit(" ", 1)[0].strip() + "…"


# Curated link specs for each guidance document:
# (block_key, targetCode, old_num, cited_clause, clause_2026, clause_nums, clause_points, source_ref_title, summary, extra_note)
DOC_SPECS = {
    "45_TANDTC-PC_438602.doc": {
        "title": "Công văn số 45/TANDTC-PC ngày 30/3/2020 về việc xét xử tội phạm liên quan đến phòng, chống dịch bệnh Covid-19",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "sourceUrl": "local://45_TANDTC-PC_438602.doc",
        "links": [
            ("1.1", "blhs", "240", "điểm c khoản 1", "điểm c khoản 1", ["1"], ["c"],
             "Mục 1.1 — Trốn cách ly, khai báo gian dối gây lây lan dịch bệnh",
             "Người đã mắc bệnh, nghi ngờ mắc bệnh hoặc từ vùng dịch đã thông báo cách ly mà trốn khỏi nơi cách ly, không tuân thủ cách ly, từ chối cách ly hoặc khai báo y tế gian dối gây lây truyền dịch bệnh cho người khác thì bị xử lý theo điểm c khoản 1 Điều 240 BLHS 2015 (nay là Điều 225 BLHS 2026).", None),
            ("1.2", "blhs", "295", "khoản 1", "khoản 1", ["1"], [],
             "Mục 1.2 — Vi phạm quy định cách ly, phong tỏa gây thiệt hại từ 100 triệu đồng",
             "Người chưa bị xác định mắc bệnh nhưng sống trong khu vực có quyết định cách ly/phong tỏa mà trốn, không tuân thủ cách ly hoặc khai báo gian dối gây thiệt hại từ 100 triệu đồng trở lên do phát sinh chi phí phòng, chống dịch bị xử lý về Tội vi phạm quy định về an toàn ở nơi đông người theo Điều 295 BLHS 2015 (nay là Điều 284 BLHS 2026).", None),
            ("1.3", "blhs", "295", "khoản 1", "khoản 1", ["1"], [],
             "Mục 1.3 — Cơ sở kinh doanh hoạt động trái lệnh tạm đình chỉ phòng dịch",
             "Chủ cơ sở hoặc người quản lý cơ sở kinh doanh dịch vụ (quán bar, vũ trường, karaoke, mát-xa, thẩm mỹ...) vẫn hoạt động khi đã có quyết định tạm đình chỉ để phòng dịch, gây thiệt hại từ 100 triệu đồng trở lên bị xử lý theo Điều 295 BLHS 2015 (nay là Điều 284 BLHS 2026).", None),
            ("1.4", "blhs", "288", "Toàn điều", "Toàn điều", [], [],
             "Mục 1.4 — Đưa thông tin giả mạo, sai sự thật về dịch bệnh lên mạng",
             "Đưa lên mạng máy tính, mạng viễn thông thông tin giả mạo, sai sự thật, xuyên tạc về tình hình dịch bệnh gây dư luận xấu bị xử lý theo Điều 288 BLHS 2015 (nay là Điều 279 BLHS 2026).", None),
            ("1.5", "blhs", "155", "Toàn điều", "Toàn điều", [], [],
             "Mục 1.5 — Đưa trái phép thông tin cá nhân xúc phạm nhân viên y tế, người bệnh",
             "Đưa trái phép thông tin cá nhân, bí mật đời tư xúc phạm nghiêm trọng nhân phẩm, danh dự của nhân viên y tế, người tham gia chống dịch, người mắc/nghi mắc bệnh bị xử lý về Tội làm nhục người khác theo Điều 155 BLHS 2015 (nay là Điều 138 BLHS 2026).", None),
            ("1.6", "blhs", "174", "Toàn điều", "Toàn điều", [], [],
             "Mục 1.6 — Thông tin sai sự thật về thuốc, vật tư y tế để chiếm đoạt tài sản",
             "Lợi dụng dịch bệnh đưa ra thông tin không đúng sự thật về công dụng thuốc, vật tư y tế nhằm chiếm đoạt tài sản bị xử lý về Tội lừa đảo chiếm đoạt tài sản theo Điều 174 BLHS 2015 (nay là Điều 157 BLHS 2026).", None),
            ("1.7", "blhs", "188", "Toàn điều", "Toàn điều", [], [],
             "Mục 1.7 — Đưa trái phép thuốc, vật tư y tế phòng dịch ra khỏi biên giới",
             "Đã, đang hoặc nhằm đưa trái phép thuốc, vật tư y tế phòng, chống dịch ra khỏi biên giới nhằm thu lợi bất chính bị xử lý về Tội buôn lậu theo Điều 188 BLHS 2015 (nay là Điều 170 BLHS 2026).", None),
            ("1.8", "blhs", "196", "Toàn điều", "Toàn điều", [], [],
             "Mục 1.8 — Mua vét hàng bình ổn giá, hàng định giá khi khan hiếm dịch bệnh",
             "Lợi dụng sự khan hiếm hoặc tạo khan hiếm giả tạo trong dịch bệnh để mua vét hàng hóa bình ổn giá hoặc hàng Nhà nước định giá nhằm bán lại thu lợi bất chính bị xử lý về Tội đầu cơ theo Điều 196 BLHS 2015 (nay là Điều 178 BLHS 2026).", None),
            ("1.9", "blhs", "330", "Toàn điều", "Toàn điều", [], [],
             "Mục 1.9 — Cản trở người thi hành công vụ trong phòng, chống dịch bệnh",
             "Dùng vũ lực, đe dọa dùng vũ lực hoặc thủ đoạn khác cản trở người thi hành công vụ trong phòng, chống dịch bị xử lý về Tội chống người thi hành công vụ theo Điều 330 BLHS 2015 (nay là Điều 322 BLHS 2026).", None),
            ("1.10", "blhs", "360", "Toàn điều", "Toàn điều", [], [],
             "Mục 1.10 — Thiếu trách nhiệm trong phòng, chống dịch gây hậu quả nghiêm trọng",
             "Người có trách nhiệm trong phòng, chống dịch không triển khai hoặc triển khai không kịp thời, không đầy đủ biện pháp theo quy định gây hậu quả nghiêm trọng bị xử lý theo Điều 360 BLHS 2015 (nay là Điều 352 BLHS 2026).", None),
            ("2.2", "blhs", "65", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2.1–2.3 — Áp dụng hình phạt, án treo đối với tội phạm phòng, chống dịch",
             "Xử phạt nghiêm khắc trường hợp gây hậu quả nghiêm trọng (lây cho >=02 người, chết người); áp dụng hình phạt tiền, cải tạo không giam giữ hoặc án treo theo Điều 65 BLHS 2015 (nay là Điều 68 BLHS 2026) nếu chưa gây hậu quả hoặc hậu quả ít nghiêm trọng.", None),
            ("3.1", "bltths", "456", "Toàn điều", "Toàn điều", [], [],
             "Mục 3.1 — Áp dụng thủ tục rút gọn & rút ngắn 1/2 thời hạn xét xử",
             "Chủ động phối hợp CQĐT và VKS áp dụng thủ tục rút gọn theo Điều 456 BLTTHS 2015 (nay là Điều 463 BLTTHS 2026) nếu đủ điều kiện; vụ án không đủ điều kiện rút gọn thì xét xử trong thời hạn không quá 1/2 thời hạn luật định.", None),
        ],
    },
    "64_TANDTC-PC_410624.doc": {
        "title": "Công văn số 64/TANDTC-PC ngày 03/4/2019 thông báo kết quả giải đáp trực tuyến một số vướng mắc về hình sự, dân sự và tố tụng hành chính",
        "issuingBody": "Tòa án nhân dân tối cao",
        "sourceUrl": "local://64_TANDTC-PC_410624.doc",
        "links": [
            ("I.1", "blhs", "63", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.1 — Hiểu thế nào là \"đã bồi thường được một phần nghĩa vụ dân sự\" khi xét giảm mức hình phạt",
             "\"Đã bồi thường được một phần nghĩa vụ dân sự\" tại khoản 1 Điều 63 BLHS 2015 (nay là khoản 1 Điều 66 BLHS 2026) được hiểu là đã bồi thường ít nhất 1/2 nghĩa vụ dân sự theo bản án/quyết định (hoặc có văn bản miễn giảm/thỏa thuận hợp pháp thể hiện đã bồi thường 1/2).", None),
            ("I.1", "blhs", "40", "điểm c khoản 3 (BLHS 2015)", "Đối chiếu (BLHS 2026 đã bỏ tử hình tội tham ô, nhận hối lộ)", ["3"], ["c"],
             "Mục I.1 — Viện dẫn đối chiếu điểm c khoản 3 Điều 40 BLHS 2015 (nộp lại ít nhất 3/4 tài sản)",
             "Mức nộp ít nhất 3/4 tài sản tham ô, nhận hối lộ tại điểm c khoản 3 Điều 40 BLHS 2015 được dùng để đối chiếu xác định mức 1/2 tại khoản 1 Điều 63. Lưu ý: BLHS 2026 (Điều 43) đã bỏ án tử hình đối với tội tham ô tài sản, nhận hối lộ.", None),
            ("I.2", "blhs", "327", "điểm d khoản 2", "điểm d khoản 2", ["2"], ["d"],
             "Mục I.2 — Tình tiết \"chứa mại dâm 04 người trở lên\" tại điểm d khoản 2 Điều 327",
             "\"Chứa mại dâm 04 người trở lên\" quy định tại điểm d khoản 2 Điều 327 BLHS 2015 (nay là điểm d khoản 2 Điều 319 BLHS 2026) được hiểu là 04 người bán dâm trở lên (không tính người mua dâm).", None),
            ("I.2", "blhs", "328", "điểm đ khoản 2", "điểm đ khoản 2", ["2"], ["đ"],
             "Mục I.2 — Tình tiết \"đối với 02 người trở lên\" tại điểm đ khoản 2 Điều 328",
             "\"Đối với 02 người trở lên\" quy định tại điểm đ khoản 2 Điều 328 BLHS 2015 (nay là điểm đ khoản 2 Điều 320 BLHS 2026) được hiểu là đối với 02 người bán dâm trở lên.", None),
            ("I.3", "blhs", "172", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.3 — Cộng tổng trị giá tài sản khi nhiều lần xâm phạm sở hữu liên tiếp dưới mức tối thiểu",
             "Vận dụng TTLT 02/2001: người thực hiện nhiều lần cùng loại hành vi xâm phạm sở hữu (mỗi lần dưới mức tối thiểu, chưa bị XPHC và chưa hết thời hiệu XPHC, liên tục kế tiếp về thời gian) mà tổng trị giá bằng hoặc trên mức tối thiểu thì truy cứu TNHS theo tổng trị giá tài sản.", None),
            ("I.3", "blhs", "173", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.3 — Cộng tổng trị giá tài sản khi nhiều lần trộm cắp dưới mức tối thiểu liên tiếp",
             "Thực hiện nhiều lần cùng loại hành vi xâm phạm sở hữu liên tục, kế tiếp về thời gian, chưa bị XPHC và chưa hết thời hiệu XPHC: nếu tổng trị giá tài sản từ mức tối thiểu trở lên thì truy cứu TNHS về tội tương ứng theo tổng trị giá (lưu ý nâng ngưỡng định lượng tại Điều 156 BLHS 2026).", None),
            ("I.3", "blhs", "174", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.3 — Cộng tổng trị giá tài sản khi nhiều lần lừa đảo dưới mức tối thiểu liên tiếp",
             "Nhiều lần cùng loại hành vi chiếm đoạt liên tục, kế tiếp về thời gian, chưa bị XPHC và còn thời hiệu XPHC được cộng tổng trị giá để xem xét TNHS theo Điều 174 BLHS 2015 (nay là Điều 157 BLHS 2026).", None),
            ("I.3", "blhs", "175", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.3 — Cộng tổng trị giá tài sản khi nhiều lần lạm dụng tín nhiệm dưới mức tối thiểu",
             "Nhiều lần cùng loại hành vi xâm phạm sở hữu liên tục, kế tiếp về thời gian, chưa bị XPHC và còn thời hiệu XPHC được cộng tổng trị giá để xem xét TNHS theo Điều 175 BLHS 2015 (nay là Điều 158 BLHS 2026).", None),
            ("I.3", "blhs", "176", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.3 — Cộng tổng trị giá tài sản khi nhiều lần xâm phạm sở hữu dưới mức tối thiểu",
             "Nhiều lần cùng loại hành vi xâm phạm sở hữu liên tục, kế tiếp về thời gian, chưa bị XPHC và còn thời hiệu XPHC được cộng tổng trị giá để xem xét TNHS theo tội danh tương ứng.", None),
            ("I.3", "blhs", "178", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.3 — Cộng tổng trị giá thiệt hại nhiều lần hủy hoại, làm hư hỏng tài sản liên tiếp",
             "Nhiều lần cùng loại hành vi xâm phạm sở hữu liên tục, kế tiếp về thời gian, chưa bị XPHC và còn thời hiệu XPHC được cộng tổng trị giá để xem xét TNHS theo Điều 178 BLHS 2015 (nay là Điều 161 BLHS 2026).", None),
            ("I.4", "blhs", "52", "điểm g khoản 1 và khoản 2", "điểm h khoản 1 và khoản 2", ["1", "2"], ["h"],
             "Mục I.4 — Cộng trị giá tài sản vào khung tăng nặng vẫn áp dụng tình tiết \"phạm tội 02 lần trở lên\"",
             "Nhiều lần cùng phạm tội xâm phạm sở hữu đã cộng tổng trị giá tài sản để xử lý theo khung tăng nặng thì vẫn bị áp dụng tình tiết tăng nặng \"phạm tội 02 lần trở lên\" (điểm g khoản 1 Đ.52 BLHS 2015, chuyển sang điểm h khoản 1 Đ.55 BLHS 2026), không trái khoản 2 Điều luật.", None),
            ("I.4", "blhs", "173", "khoản 1, khoản 2", "khoản 1, khoản 2", ["1", "2"], [],
             "Mục I.4 — Ví dụ trộm cắp tài sản nhiều lần cộng tổng trị giá vẫn áp dụng tăng nặng \"02 lần trở lên\"",
             "Ví dụ trong giải đáp: trộm cắp 02 lần với tổng trị giá 50 triệu đồng dù đã áp dụng khung tăng nặng theo tổng trị giá vẫn áp dụng tình tiết \"phạm tội 02 lần trở lên\" nên không được hưởng án treo.", None),
            ("I.4", "blhs", "65", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.4 — Phạm tội 02 lần trở lên không được hưởng án treo dù đã cộng giá trị định khung",
             "Vẫn áp dụng tình tiết tăng nặng \"phạm tội 02 lần trở lên\" để bảo đảm công bằng khi xem xét điều kiện không được hưởng án treo theo Điều 65 BLHS 2015 (nay là Điều 68 BLHS 2026) và NQ 02/2018/NQ-HĐTP.", None),
            ("I.4", "blhs", "3", "Toàn điều", "Toàn điều", [], [],
             "Mục I.4 — Bảo đảm nguyên tắc xử lý phân hóa tội phạm, cá thể hóa TNHS",
             "Áp dụng đồng thời khung tăng nặng theo tổng giá trị tài sản và tình tiết \"phạm tội 02 lần trở lên\" nhằm bảo đảm nguyên tắc xử lý tại Điều 3 BLHS.", None),
            ("I.5", "blhs", "321", "điểm c khoản 2", "điểm c khoản 2", ["2"], ["c"],
             "Mục I.5 — Đánh bạc qua mạng internet, không gian mạng",
             "Khi áp dụng điểm c khoản 2 Điều 321 BLHS 2015 (nay là điểm c khoản 2 Điều 313 BLHS 2026), chỉ cần chứng minh bị cáo sử dụng trang mạng đánh bạc trực tuyến không được phép hoạt động tại Việt Nam để đánh bạc; không bắt buộc chứng minh việc nhận, trả tiền thắng thua qua tài khoản mạng.", None),
            ("I.5", "blhs", "322", "điểm c khoản 2", "điểm c khoản 2", ["2"], ["c"],
             "Mục I.5 — Tổ chức đánh bạc hoặc gá bạc qua mạng internet, không gian mạng",
             "Áp dụng điểm c khoản 2 Điều 322 BLHS 2015 (nay là điểm c khoản 2 Điều 314 BLHS 2026): chỉ cần chứng minh việc sử dụng trang mạng đánh bạc trực tuyến trái phép để phạm tội; phương thức thanh toán thắng thua chỉ làm sáng tỏ tình tiết khác.", None),
            ("I.6", "blhs", "175", "điểm a khoản 1", "điểm a khoản 1", ["1"], ["a"],
             "Mục I.6 — Sử dụng vốn vay sai mục đích tiêu xài vs \"có điều kiện, khả năng nhưng cố tình không trả\"",
             "Người vay dùng vốn vay tiêu xài, xây nhà, mua sắm đồ dùng dẫn đến mất khả năng trả nợ không bị coi là \"sử dụng tài sản vào mục đích bất hợp pháp\". Tuy nhiên, nếu đến hạn có điều kiện, khả năng (có nhà, đất, tài sản nhưng chây ì, tẩu tán, chống đối) mà cố tình không trả thì bị xử lý theo điểm a khoản 1 Điều 175 BLHS 2015 (nay là Điều 158 BLHS 2026).", None),
            ("I.7", "blhs", "70", "khoản 2", "khoản 2", ["2"], [],
             "Mục I.7 — Đương nhiên xóa án tích khi chưa thi hành hình phạt bổ sung, án phí",
             "Chưa thi hành hình phạt bổ sung, chưa nộp án phí hình sự sơ thẩm và các quyết định khác của bản án (kể cả vì lý do không nhận được thông báo của CQ THADS) thì chưa đương nhiên được xóa án tích theo Điều 70 BLHS 2015 (nay là Điều 73 BLHS 2026).", None),
            ("I.8", "blhs", "323", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.8 — Tiêu thụ tài sản khi người phạm tội trước chưa đủ tuổi chịu TNHS",
             "Mặt chủ quan của Điều 323 BLHS 2015 (nay là Điều 315 BLHS 2026) chỉ buộc biết tài sản do người khác phạm tội mà có, không buộc biết người đó đã bị xử lý hay chưa. Nếu người phạm tội trước chưa đủ tuổi chịu TNHS mà người chứa chấp, tiêu thụ biết rõ tài sản do phạm tội mà có thì vẫn bị truy cứu TNHS.", None),
            ("I.9", "blhs", "12", "Tuổi chịu TNHS (tham khảo tính tuổi từ Đ.417 BLTTHS 2015)", "Tham khảo áp dụng nguyên tắc có lợi", [], [],
             "Mục I.9 — Tính tuổi chịu TNHS theo ngày sinh (không tính giờ, phút sinh)",
             "Căn cứ Điều 417 BLTTHS 2015 (nay tách sang Luật Tư pháp người chưa thành niên) và nguyên tắc có lợi cho người bị buộc tội: dù xác định được giờ, phút sinh vẫn tính tuổi chịu TNHS theo ngày sinh.", None),
            ("I.9", "bltths", "206", "khoản 2 (tham khảo xác định tuổi từ Đ.417 BLTTHS 2015)", "khoản 2", ["2"], [],
             "Mục I.9 — Xác định tuổi người bị buộc tội theo ngày sinh (không tính giờ, phút sinh)",
             "Theo Điều 417 BLTTHS 2015 (nay thuộc Luật Tư pháp người chưa thành niên) và nguyên tắc có lợi, việc xác định tuổi của người bị buộc tội được tính theo ngày sinh mà không tính theo giờ, phút sinh.", None),
        ],
    },
    "212_TANDTC-PC_424257.doc": {
        "title": "Công văn số 212/TANDTC-PC ngày 13/9/2019 thông báo kết quả giải đáp trực tuyến một số vướng mắc trong xét xử",
        "issuingBody": "Tòa án nhân dân tối cao",
        "sourceUrl": "local://212_TANDTC-PC_424257.doc",
        "links": [
            ("I.1", "blhs", "201", "khoản 1, khoản 2", "khoản 1, khoản 2", ["1", "2"], [],
             "Mục I.1 — 6 hướng dẫn định tội, tính thu lợi bất chính & xử lý tiền vay trong tội cho vay lãi nặng",
             "Thu lợi bất chính = tổng lãi thu được trừ lãi suất 20%/năm theo BLDS; cộng tổng lãi của tất cả người vay nếu liên tục kế tiếp; trả lại phần lãi >20% cho người vay (trừ mục đích bất hợp pháp thì sung công); tịch thu sung công tiền gốc và tiền lãi <=20%; không bắt buộc trưng cầu giám định tư pháp về tiền lãi.", None),
            ("I.1", "blhs", "52", "điểm g khoản 1", "điểm h khoản 1", ["1"], ["h"],
             "Mục I.1 — Nhiều lần cho vay lãi nặng có tổng thu lợi bất chính >= 100 triệu đồng",
             "Ngoài việc áp dụng khung tăng nặng theo tổng số tiền thu lợi bất chính >=100 triệu đồng (chưa bị truy cứu và còn thời hiệu), vẫn áp dụng tình tiết tăng nặng \"phạm tội 02 lần trở lên\" (điểm g khoản 1 Đ.52 BLHS 2015, nay là điểm h khoản 1 Đ.55 BLHS 2026).", None),
            ("I.1", "bltths", "65", "Toàn điều", "Toàn điều", [], [],
             "Mục I.1 — Tư cách tố tụng của người vay tiền trong vụ án cho vay lãi nặng",
             "Theo Điều 65 BLTTHS 2015 (nay là Điều 69 BLTTHS 2026), người vay tiền trong vụ án cho vay lãi nặng tham gia tố tụng với tư cách người có quyền lợi, nghĩa vụ liên quan (không phải bị hại).", None),
            ("I.2", "blhs", "66", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.2 — Mới được giảm thời hạn chấp hành án phạt tù trong 01 năm vẫn có thể xét tha tù trước thời hạn",
             "Pháp luật về tha tù trước thời hạn có điều kiện không giới hạn khoảng thời gian kể từ khi được giảm thời hạn chấp hành án phạt tù; đủ điều kiện theo Điều 66 BLHS 2015 (nay là Điều 69 BLHS 2026) và NQ 01/2018/NQ-HĐTP thì được xem xét.", None),
            ("I.3", "blhs", "51", "điểm s, điểm t khoản 1", "điểm s, điểm t khoản 1", ["1"], ["s", "t"],
             "Mục I.3 — Phân biệt \"tích cực hợp tác...\" (điểm t) và \"thành khẩn khai báo, ăn năn hối cải\" (điểm s)",
             "Điểm t và điểm s khoản 1 Điều 51 BLHS 2015 (nay là Điều 54 BLHS 2026) là 02 tình tiết giảm nhẹ độc lập: điểm t là hợp tác làm sáng tỏ nhanh vụ án, phát hiện tội phạm/đồng phạm mới; điểm s là thành khẩn khai nhận hành vi của mình và ăn năn hối lỗi.", None),
            ("I.4", "blhs", "168", "khoản 2", "khoản 2", ["2"], [],
             "Mục I.4 — Xử phạt dưới mức khởi điểm khung khoản 2 (04 năm tù) đối với người từ đủ 16 đến dưới 18 tuổi",
             "Điều 101 BLHS 2015 (nay thuộc Luật Tư pháp người chưa thành niên) chỉ khống chế mức phạt tù tối đa 3/4 khung hình phạt, không khống chế mức tối thiểu nên người từ đủ 16 đến dưới 18 tuổi phạm tội cướp tài sản theo khoản 2 (7–15 năm) có thể bị xử 04 năm tù.", None),
            ("I.5", "blhs", "51", "khoản 2", "khoản 2", ["2"], [],
             "Mục I.5 — Các tình tiết về nhân thân, hoàn cảnh được coi là tình tiết giảm nhẹ theo khoản 2",
             "Tham khảo điểm c mục 5 NQ 01/2000/NQ-HĐTP để áp dụng khoản 2 Điều 51 BLHS 2015 (nay là Điều 54 BLHS 2026): gia đình bồi thường thay, bị hại xin giảm nhẹ, thân nhân người có công/liệt sĩ, tàn tật do tai nạn lao động >=31%, phục vụ công tác đột xuất (chống bão, lụt, cấp cứu)...", None),
            ("I.6", "bltths", "342", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.6 — Bổ sung kháng cáo xin giảm bồi thường thiệt hại tại phiên tòa phúc thẩm",
             "Theo khoản 1 Điều 342 BLTTHS 2015 (nay là Điều 359 BLTTHS 2026), người kháng cáo có quyền thay đổi, bổ sung kháng cáo tại phiên tòa phúc thẩm nhưng HĐXX phải xem xét thận trọng để không gây bất lợi cho bị hại, đương sự không được triệu tập tham gia phiên tòa.", None),
            ("I.6", "bltths", "345", "Toàn điều", "Toàn điều", [], [],
             "Mục I.6 — Phạm vi xét xử phúc thẩm khi bị cáo bổ sung kháng cáo giảm bồi thường",
             "Theo Điều 345 BLTTHS 2015 (nay là Điều 362 BLTTHS 2026), HĐXX phúc thẩm có thể xem xét phần kháng cáo bổ sung xin giảm mức bồi thường nhưng bảo đảm không gây bất lợi cho bị hại, đương sự vắng mặt.", None),
            ("I.7", "blhs", "51", "khoản 1, khoản 2", "khoản 1, khoản 2", ["1", "2"], [],
             "Mục I.7 — Nộp ít nhất 1/2 tiền thu lợi bất chính hoặc tiền phạt bổ sung ở cấp phúc thẩm",
             "Tự nguyện nộp ít nhất 1/2 số tiền thu lợi bất chính hoặc tiền phạt bổ sung theo bản án có thể được HĐXX phúc thẩm áp dụng tình tiết giảm nhẹ tại khoản 2 Điều 51 BLHS 2015 (nay là Điều 54 BLHS 2026); việc có giảm hình phạt chính hay không phải nhận định rõ trong bản án.", None),
            ("I.8", "blhs", "48", "Toàn điều", "Toàn điều", [], [],
             "Mục I.8 — Trách nhiệm bồi thường thiệt hại liên đới trong vụ án có đồng phạm",
             "Căn cứ Điều 48 BLHS 2015 (nay là Điều 51 BLHS 2026) và Điều 587 BLDS 2015: các đồng phạm phải liên đới bồi thường tương ứng mức độ lỗi; không xác định được mức độ lỗi thì bồi thường theo phần bằng nhau.", None),
            ("I.9", "blhs", "51", "điểm n khoản 1", "điểm n khoản 1", ["1"], ["n"],
             "Mục I.9 — Sau khi bị khởi tố mới có thai vẫn được áp dụng tình tiết giảm nhẹ \"phụ nữ có thai\"",
             "Điểm n khoản 1 Điều 51 BLHS 2015 (nay là Điều 54 BLHS 2026) không phân biệt có thai tại thời điểm phạm tội hay trong quá trình truy cứu TNHS; sau khi bị khởi tố mới có thai vẫn được áp dụng tình tiết giảm nhẹ này.", None),
            ("I.10", "blhs", "174", "Toàn điều", "Toàn điều", [], [],
             "Mục I.10 — Làm giả giấy tờ, tài liệu để lừa đảo chiếm đoạt tài sản xử lý cả 02 tội",
             "Hành vi làm giả giấy tờ, tài liệu để lừa đảo chiếm đoạt tài sản xâm phạm 02 khách thể khác nhau nên nếu đủ yếu tố cấu thành thì xử lý về cả Tội lừa đảo chiếm đoạt tài sản (Đ.174→157) và Tội làm giả/sử dụng tài liệu giả (Đ.341→333).", None),
            ("I.10", "blhs", "341", "Toàn điều", "Toàn điều", [], [],
             "Mục I.10 — Làm giả giấy tờ, tài liệu để lừa đảo chiếm đoạt tài sản xử lý cả 02 tội",
             "Xử lý đồng thời Tội làm giả con dấu, tài liệu của cơ quan, tổ chức; tội sử dụng con dấu hoặc tài liệu giả (Đ.341 BLHS 2015, nay là Đ.333 BLHS 2026) và Tội lừa đảo chiếm đoạt tài sản (Đ.174→157).", None),
            ("II.1", "xlvphc", "61", "khoản 2, khoản 3", "khoản 2, khoản 3 (Đ.50 Luật XLVPHC 2026)", ["2", "3"], [],
             "Mục II.1 — Thời hạn ra quyết định XPVPHC trường hợp giải trình theo Điều 61",
             "Vụ việc thuộc trường hợp giải trình theo khoản 2, 3 Điều 61 Luật XLVPHC 2012 (nay là Đ.50 Luật XLVPHC 2026) có thời hạn ra QĐ xử phạt tối đa 30 ngày (đặc biệt nghiêm trọng có thể gia hạn thêm tối đa 30 ngày).", None),
            ("II.1", "xlvphc", "63", "khoản 3", "khoản 3 (Đ.52 Luật XLVPHC 2026)", ["3"], [],
             "Mục II.1 — Thời hạn ra quyết định XPVPHC đối với hồ sơ do cơ quan TTHS chuyển đến",
             "Hồ sơ vụ vi phạm do cơ quan tiến hành tố tụng hình sự chuyển đến mà phải xác minh thêm tình tiết thì thời hạn ra QĐ xử phạt tối đa không quá 45 ngày kể từ ngày nhận được hồ sơ theo khoản 3 Điều 63 Luật XLVPHC (nay là Đ.52 Luật XLVPHC 2026).", None),
            ("II.1", "xlvphc", "66", "khoản 1", "khoản 1 (Đ.55 Luật XLVPHC 2026)", ["1"], [],
             "Mục II.1 — Thời hạn ra quyết định XPVPHC khi phải xác minh sau khi lập biên bản",
             "Phân biệt thời hạn tính từ khi lập biên bản VPHC (7 ngày / 30 ngày / gia hạn 30 ngày) nếu xác minh sau khi lập biên bản, với trường hợp chỉ lập biên bản làm việc rồi mới lập biên bản VPHC sau khi xác minh.", None),
        ],
    },
    "233_TANDTC-PC_462987.doc": {
        "title": "Công văn số 233/TANDTC-PC ngày 01/10/2019 về việc trao đổi nghiệp vụ",
        "issuingBody": "Tòa án nhân dân tối cao",
        "sourceUrl": "local://233_TANDTC-PC_462987.doc",
        "links": [
            *[
                ("1", "blhs", old_c, "Toàn điều", "Toàn điều", [], [],
                 f"Mục 1 — Chuyển tiếp NQ 41/2017/QH14 đối với hành vi cố ý làm trái xảy ra trước 01/01/2018 (Đ.{old_c} BLHS 2015)",
                 f"Hành vi cố ý làm trái trước 01/01/2018: nếu sau đó mới phát hiện (hoặc từng không phê chuẩn khởi tố/đình chỉ nay phục hồi điều tra) thì áp dụng các tội danh tương ứng của BLHS 2015 (trong đó có Đ.{old_c}, nay quy đổi tại BLHS 2026); không áp dụng Đ.165 BLHS 1999.", None)
                for old_c in ["217", "218", "219", "220", "221", "222", "223", "224", "230"]
            ],
            ("2", "blhs", "299", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Một hành vi thỏa mãn dấu hiệu nhiều tội (ví dụ đốt xe gây hoảng sợ công chúng)",
             "Thực hiện 01 hành vi nhưng thỏa mãn dấu hiệu cấu thành của nhiều tội phạm thì bị truy cứu TNHS về tội nặng hơn (ví dụ: đốt ô tô gây hoảng sợ công chúng chỉ xử lý về Tội khủng bố Đ.299→288 mà không xử thêm Tội hủy hoại tài sản Đ.178→161).", None),
            ("2", "blhs", "178", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Một hành vi thỏa mãn cả Tội khủng bố và Tội hủy hoại tài sản chỉ xử tội nặng hơn",
             "Khi chỉ thực hiện 01 hành vi (đốt ô tô nhằm gây hoảng sợ trong công chúng), chỉ bị truy cứu về tội nặng hơn (Đ.299→288), không xử lý đồng thời Tội hủy hoại tài sản (Đ.178→161).", None),
            ("2", "blhs", "341", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Chuỗi hành vi liên tục kế tiếp (làm giả giấy tờ để lừa đảo / gian lận bảo hiểm)",
             "Thực hiện chuỗi hành vi liên tục, hành vi trước là tiền đề để thực hiện hành vi sau (làm giả GCNQSDĐ rồi lừa bán đất; làm giả hồ sơ BHXH/BHYT để chiếm đoạt tiền) thì xử lý về nhiều tội tương ứng. (Lưu ý văn bản gốc gõ nhầm '541'/'351' thay cho Điều 341).", None),
            ("2", "blhs", "174", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Làm giả GCNQSDĐ rồi lừa bán đất xử lý cả 02 tội (Đ.341→333 & Đ.174→157)",
             "Hành vi làm giả GCNQSDĐ là tiền đề để lừa bán đất chiếm đoạt tiền nên xử lý về cả Tội làm giả/sử dụng tài liệu giả (Đ.341→333) và Tội lừa đảo chiếm đoạt tài sản (Đ.174→157).", None),
            ("2", "blhs", "214", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Làm giả hồ sơ BHXH, BHTN để chiếm đoạt tiền xử lý cả Đ.341→333 & Đ.214→198",
             "Viện dẫn NQ 05/2019/NQ-HĐTP: làm giả hồ sơ BHXH, BHTN để chiếm đoạt tiền ngoài bị truy cứu theo Đ.214 (nay là Đ.198) còn bị truy cứu thêm tội làm giả/sử dụng tài liệu giả (Đ.341→333).", None),
            ("2", "blhs", "215", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Làm giả hồ sơ BHYT, thẻ BHYT để chiếm đoạt tiền xử lý cả Đ.341→333 & Đ.215→199",
             "Làm giả hồ sơ BHYT, thẻ BHYT để chiếm đoạt tiền hoặc gây thiệt hại thì xử lý cả Đ.215 (nay là Đ.199) và Đ.341 (nay là Đ.333) nếu đủ yếu tố cấu thành.", None),
            ("2", "blhs", "304", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Sử dụng trái phép súng quân dụng bắn chết người xử lý cả 02 tội",
             "Sử dụng trái phép vũ khí quân dụng (Đ.304→295) bắn chết người (Đ.123→105) là chuỗi hành vi liên tiếp nên bị truy cứu TNHS về cả 02 tội.", None),
            ("2", "blhs", "123", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Dùng súng quân dụng bắn chết người xử lý cả Tội sử dụng VKQD & Tội giết người",
             "Chuỗi hành vi sử dụng trái phép khẩu súng K54 (Đ.304→295) bắn chết người (Đ.123→105) bị truy cứu về cả 02 tội.", None),
            ("2", "blhs", "353", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Tham ô tài sản rồi dùng tiền tham ô đầu tư BĐS xử lý cả tội Rửa tiền",
             "Lợi dụng chức vụ chiếm đoạt tiền (Đ.353→345) rồi dùng tiền tham ô đầu tư kinh doanh bất động sản (Đ.324→316) bị truy cứu về cả 02 tội.", None),
            ("2", "blhs", "324", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Truy cứu đồng thời tội rửa tiền và tội phạm nguồn (tham ô tài sản)",
             "Viện dẫn NQ 03/2019/NQ-HĐTP: dùng tiền tham ô đầu tư BĐS bị truy cứu đồng thời về Tội tham ô tài sản (Đ.353→345) và Tội rửa tiền (Đ.324→316).", None),
            ("2", "blhs", "243", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Vào rừng chặt cây rồi lén lút lấy gỗ mang bán xử lý cả 02 tội",
             "Hành vi chặt phá làm cây rừng chết đã cấu thành Tội hủy hoại rừng (Đ.243→229); hành vi lén lút lấy gỗ/sản phẩm rừng đưa ra khỏi rừng bán cấu thành thêm Tội trộm cắp tài sản (Đ.173→156).", None),
            ("2", "blhs", "173", "Toàn điều", "Toàn điều", [], [],
             "Mục 2 — Lén lút chặt cây rừng rồi lấy gỗ đưa ra khỏi rừng bán xử lý cả Đ.243→229 & Đ.173→156",
             "Ngoài Tội hủy hoại rừng (Đ.243→229), hành vi lén lút lấy gỗ, sản phẩm từ rừng thuộc sở hữu của Nhà nước/tổ chức/cá nhân cấu thành Tội trộm cắp tài sản (Đ.173→156).", None),
            ("3", "blhs", "47", "khoản 1, khoản 2", "khoản 1, khoản 2", ["1", "2"], [],
             "Mục 3 — Bị hại từ chối nhận lại tài sản bị chiếm đoạt và không yêu cầu bồi thường",
             "Tại phiên tòa dù đã được giải thích quyền đòi lại tài sản/bồi thường nhưng bị hại có ý kiến không yêu cầu bị cáo trả lại tài sản bị chiếm đoạt và không yêu cầu bồi thường thì Tòa án không tuyên tịch thu sung ngân sách nhà nước mà ghi nhận ý kiến của bị hại trong bản án (khoản 2 Đ.47→50).", None),
        ],
    },
    "89_TANDTC-PC_447302.doc": {
        "title": "Công văn số 89/TANDTC-PC ngày 30/6/2020 thông báo kết quả giải đáp trực tuyến một số vướng mắc trong xét xử",
        "issuingBody": "Tòa án nhân dân tối cao",
        "sourceUrl": "local://89_TANDTC-PC_447302.doc",
        "links": [
            ("I.1", "blhs", "255", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.1 — Trực tiếp cung cấp ma túy cho người khác sử dụng là \"Tổ chức sử dụng trái phép chất ma túy\"",
             "Tổ chức sử dụng trái phép chất ma túy (Đ.255→241) không đồng nhất với \"phạm tội có tổ chức\" (Đ.17). Hành vi trực tiếp cung cấp ma túy cho người khác sử dụng, dù không có người chỉ huy, điều hành, vẫn xử lý về tội Tổ chức sử dụng trái phép chất ma túy.", None),
            ("I.1", "blhs", "17", "Toàn điều", "Toàn điều", [], [],
             "Mục I.1 — Phân biệt \"phạm tội có tổ chức\" (Điều 17) với \"tổ chức sử dụng trái phép chất ma túy\"",
             "Phạm tội có tổ chức tại Điều 17 đòi hỏi câu kết chặt chẽ giữa những người cùng thực hiện tội phạm; còn tội Tổ chức sử dụng trái phép chất ma túy không bắt buộc phải có sự phân công, chỉ đạo, điều hành chặt chẽ.", None),
            ("I.2", "blhs", "258", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.2 — Phân biệt rủ rê, lôi kéo sử dụng ma túy với người nghiện góp tiền cùng sử dụng",
             "Dụ dỗ, khêu gợi sự ham muốn để người khác (kể cả chưa nghiện) sử dụng ma túy với mình là phạm tội tại khoản 1 Điều 258 (nay là Đ.245). Nhưng các con nghiện cùng nhau góp tiền, cùng sử dụng ma túy thì không xác định là rủ rê, lôi kéo theo Đ.258.", None),
            ("I.3", "blhs", "251", "điểm b, điểm c khoản 2", "điểm b, điểm c khoản 2", ["2"], ["b", "c"],
             "Mục I.3 — Tình tiết \"đối với 02 người trở lên\" (điểm c) vs \"phạm tội 02 lần trở lên\" (điểm b)",
             "\"Đối với 02 người trở lên\" (điểm c khoản 2 Đ.251→237) là bán ma túy cho >=02 người trong 01 lần phạm tội; bán cho 02 người ở 02 ngày/lần khác nhau áp dụng \"phạm tội 02 lần trở lên\" (điểm b khoản 2); kết hợp cả hai thì áp dụng cả điểm b và điểm c.", None),
            ("I.4", "blhs", "249", "điểm c, điểm g khoản 1", "điểm c, điểm g khoản 1", ["1"], ["c", "g"],
             "Mục I.4 — Viên nén ma túy tổng hợp chứa nhiều chất ma túy có phải giám định hàm lượng không",
             "Chất thu giữ đã được giám định là ma túy tổng hợp dạng viên nén chứa nhiều chất ma túy (như MDMA, Methamphetamine, Methylphenidate) thì không thuộc trường hợp bắt buộc giám định hàm lượng để phân tách khối lượng từng chất (trừ trường hợp pha loãng dung dịch, hòa rắn thành lỏng...).", None),
            ("I.4", "bltths", "206", "khoản 5", "khoản 5", ["5"], [],
             "Mục I.4 — Trưng cầu giám định chất ma túy theo khoản 5 Điều 206 (nay là Điều 223)",
             "Thực hiện giám định chất ma túy theo Điều 206 BLTTHS (nay là Đ.223) và điểm i khoản 1 Điều 2 NQ 41/2017/QH14; viên nén chứa nhiều chất ma túy không thuộc diện phải giám định hàm lượng.", None),
            ("I.5", "blhs", "251", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.5 — Trộn chất rắn khác hàm lượng ma túy thấp & bán chất không phải ma túy nhưng tưởng thật",
             "Có căn cứ trộn ma túy với chất rắn khác thành viên nén, hàm lượng thấp thì phải căn cứ kết luận giám định hàm lượng để xác định khối lượng ma túy. Nếu chất thu giữ không phải ma túy nhưng người bán ý thức là ma túy thật vẫn xử lý theo khoản 1 Điều 251 (nay là Đ.237).", None),
            ("I.5", "blhs", "174", "Toàn điều", "Toàn điều", [], [],
             "Mục I.5 — Biết là ma túy giả nhưng lừa người khác là ma túy thật để bán",
             "Người biết là chất ma túy giả nhưng làm cho người khác tưởng là thật để mua bán thì không xử lý về tội phạm ma túy mà bị truy cứu về Tội lừa đảo chiếm đoạt tài sản theo Điều 174 (nay là Đ.157) nếu đủ yếu tố cấu thành.", None),
            ("I.5", "bltths", "206", "khoản 5", "khoản 5", ["5"], [],
             "Mục I.5 — Giám định hàm lượng khi trộn ma túy thể rắn với chất rắn khác",
             "Tuân thủ Điều 206 BLTTHS (nay là Đ.223) và giám định hàm lượng để xác định chính xác khối lượng chất ma túy trong hỗn hợp trộn chất rắn khác có hàm lượng ma túy thấp.", None),
            *[
                ("I.6", "blhs", old_c,
                 "điểm i khoản 2; điểm b, h khoản 3; điểm b khoản 4" if old_c == "251" else "khoản 1–4",
                 "điểm i khoản 2; điểm b, h khoản 3; điểm b khoản 4" if old_c == "251" else "khoản 1–4",
                 ["2", "3", "4"] if old_c == "251" else ["1", "2", "3", "4"], ["h"] if old_c == "251" else [],
                 f"Mục I.6 — Cộng tổng khối lượng >=02 chất ma túy cùng quy định trong một điểm (Đ.{old_c} BLHS 2015)",
                 "Thu giữ từ 02 chất ma túy trở lên cùng quy định tại một điểm của điều luật (ví dụ Heroine và MDMA) thì cộng khối lượng các chất lại, đối chiếu khung hình phạt tương ứng và áp dụng điểm \"Có 02 chất ma túy trở lên mà tổng khối lượng hoặc thể tích tương đương...\" (NĐ 19/2018/NĐ-CP).", None)
                for old_c in ["248", "249", "250", "251", "252"]
            ],
            ("I.7", "blhs", "251", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.7 — Bắt quả tang bán ma túy, khám nhà thu ma túy khác khai vừa dùng vừa bán",
             "Nếu chứng minh lượng ma túy cất giấu ở nhà chỉ để sử dụng thì xử lý 02 tội (Mua bán Đ.251→237 + Tàng trữ Đ.249→235); nếu khai còn cất giấu ở nhà để mua bán thì cộng tổng khối lượng xử lý về Tội mua bán trái phép chất ma túy.", None),
            ("I.7", "blhs", "249", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.7 — Phân tách tội Tàng trữ với Mua bán khi khám xét thu thêm ma túy ở nhà",
             "Bị bắt quả tang bán ma túy nhưng chứng minh lượng ma túy thu giữ thêm tại nhà là để sử dụng (không nhằm mục đích bán) thì xem xét xử lý đồng thời về cả Tội mua bán (Đ.251→237) và Tội tàng trữ trái phép chất ma túy (Đ.249→235).", None),
            ("I.8", "blhs", "188", "Toàn điều", "Toàn điều", [], [],
             "Mục I.8 — Định giá hàng hóa buôn lậu đã tiêu thụ hết không thu hồi được",
             "Hàng hóa buôn lậu đã tiêu thụ hết không thể thu hồi định giá: nếu kết luận của cơ quan chuyên môn về giá trị hàng hóa phù hợp với các chứng cứ, tài liệu khác trong hồ sơ thì có giá trị làm căn cứ chứng minh tội phạm.", None),
            ("I.9", "blhs", "264", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.9 — \"Gây thiệt hại cho người khác\" tại Điều 264 có tính người được giao xe không",
             "\"Người khác\" quy định tại khoản 1 Điều 264 BLHS 2015 (nay là Đ.251 BLHS 2026) được hiểu là bất kỳ người nào, trừ người giao phương tiện giao thông (bao gồm cả trường hợp chính người được giao điều khiển phương tiện bị chết/thương tích).", None),
            ("I.11", "blhs", "7", "khoản 3", "khoản 3", ["3"], [],
             "Mục I.11 — Không áp dụng quy định mới bất lợi về vi phạm nghĩa vụ án treo cho hành vi trước 01/01/2018",
             "Theo khoản 3 Điều 7 BLHS và điểm b khoản 1 Điều 2 NQ 41/2017/QH14, không áp dụng quy định mới không có lợi về hậu quả vi phạm nghĩa vụ 02 lần trở lên khi cho hưởng án treo đối với hành vi phạm tội trước 01/01/2018.", None),
            ("I.11", "blhs", "65", "đoạn 2 khoản 1 và khoản 5", "khoản 1 và khoản 4", ["1", "4"], [],
             "Mục I.11 — Áp dụng án treo (NQ 02/2018/NQ-HĐTP) với hành vi xảy ra trước 01/01/2018",
             "Hành vi trước 01/01/2018 vẫn áp dụng Đ.65 & NQ 02/2018/NQ-HĐTP để xem xét án treo, nhưng không áp dụng quy định bất lợi về vi phạm nghĩa vụ 02 lần trở lên (khoản 5 Đ.65 BLHS 2015, nay là khoản 4 Đ.68 BLHS 2026).", None),
            ("I.12", "blhs", "65", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.12 — Đang bị khởi tố, điều tra, truy tố ở vụ án khác không được hưởng án treo",
             "Theo khoản 2 Điều 2 NQ 02/2018/NQ-HĐTP, người đang bị khởi tố, điều tra, truy tố trong vụ án khác hoặc có hành vi phạm tội khác đã bị xét xử trong vụ án khác không bảo đảm điều kiện nhân thân tốt nên không được hưởng án treo.", None),
            ("I.13", "blhs", "321", "khoản 1, khoản 2", "khoản 1, khoản 2", ["1", "2"], [],
             "Mục I.13 (đã đính chính tại CV 136/TANDTC-PC) — Tính tiền đánh bạc trên chiếu bạc vs đánh với chủ bạc",
             "Các bị cáo cùng đánh bạc với nhau (phỏm, chắn, liêng, sâm...) tính tổng số tiền thu trên chiếu bạc để xem xét TNHS; đánh với chủ bạc (lô đề, cá độ bóng đá, đua ngựa...) căn cứ số tiền từng bị cáo dùng đánh bạc để xác định khung, mức hình phạt. (Lưu ý: CV 136/TANDTC-PC ngày 25/8/2020 đã đính chính bỏ cụm từ \"xóc đĩa\").", None),
            ("I.13", "bltths", "15", "Toàn điều", "Toàn điều", [], [],
             "Mục I.13 — Trách nhiệm chứng minh số tiền bị cáo dùng đánh bạc",
             "Theo quy định của BLTTHS (nguyên tắc xác định sự thật vụ án tại Điều 15, nay là Điều 16 BLTTHS 2026), việc chứng minh số tiền từng bị cáo dùng vào việc đánh bạc thuộc trách nhiệm của cơ quan tiến hành tố tụng.", None),
            ("I.14", "blhs", "134", "khoản 6", "khoản 6", ["6"], [],
             "Mục I.14 — Bàn bạc, chuẩn bị hung khí nguy hiểm đi gây thương tích nhưng bị ngăn chặn kịp thời",
             "Đã bàn bạc thống nhất và hoàn thành việc chuẩn bị hung khí nguy hiểm (búa đinh, dao phay, kiếm, tuýt sắt...) nhằm tấn công gây thương tích, dù trên đường đi bị phát hiện ngăn chặn kịp thời chưa gây thương tích, vẫn đủ dấu hiệu cấu thành theo khoản 6 Điều 134 BLHS 2015 (nay là khoản 6 Điều 116 BLHS 2026).", None),
            ("I.15", "blhs", "66", "khoản 3", "khoản 3", ["3"], [],
             "Mục I.15 — Cách tính thời hạn 15 ngày có hiệu lực của QĐ tha tù trước thời hạn có điều kiện",
             "Ngày đầu tiên của thời hạn 15 ngày xác định hiệu lực của Quyết định tha tù trước thời hạn có điều kiện (theo CV 170/TANDTC-PC) là ngày tiếp theo ngày ký ban hành (bắt đầu từ 0 giờ ngày hôm sau, kết thúc 24 giờ ngày thứ 15, có hiệu lực từ 0 giờ ngày kế tiếp).", None),
            ("II.1", "bltths", "268", "khoản 1, khoản 2", "khoản 1, khoản 2", ["1", "2"], [],
             "Mục II.1 — Thẩm quyền xét xử sơ thẩm khi bị cáo đang mang án chung thân hoặc tử hình ở bản án khác",
             "Bị cáo bị truy tố tội thuộc thẩm quyền TAND cấp huyện (nay là TAND khu vực) nhưng đã bị áp dụng tù chung thân hoặc tử hình tại một bản án khác có hiệu lực pháp luật thì phải báo cáo TAND cấp tỉnh thống nhất VKS cấp tỉnh rút hồ sơ lên truy tố, xét xử ở cấp tỉnh.", None),
            ("II.2", "bltths", "298", "khoản 3", "khoản 3", ["3"], [],
             "Mục II.2 — Giới hạn xét xử: xét xử tội danh nặng hơn khác khách thể",
             "Quyền xét xử bị cáo về tội danh nặng hơn tại khoản 3 Điều 298 BLTTHS 2015 (nay là Điều 315 BLTTHS 2026) sau khi đã trả hồ sơ mà VKS giữ nguyên truy tố áp dụng cả đối với các tội phạm khác nhau về khách thể (VD: VKS truy tố Che giấu tội phạm, Tòa có thể xét xử Giết người nếu đủ căn cứ và bảo đảm quyền bào chữa, thành phần HĐXX).", None),
            ("II.3", "bltths", "119", "Toàn điều", "Toàn điều", [], [],
             "Mục II.3 — Không tạm giam bị can/bị cáo đang chấp hành án tù hoặc đang cai nghiện bắt buộc",
             "Người đang thi hành án phạt tù ở vụ án trước thì không ra QĐ tạm giam (không có căn cứ tại Đ.119→130) mà ra QĐ trích xuất; người đang thi hành QĐ cai nghiện bắt buộc thì yêu cầu Giám đốc cơ sở cai nghiện ra QĐ tạm đình chỉ theo Đ.117 XLVPHC rồi mới xem xét áp dụng biện pháp ngăn chặn.", None),
            ("II.3", "xlvphc", "117", "Toàn điều", "Đ.102 Luật XLVPHC 2026", [], [],
             "Mục II.3 — Tạm đình chỉ quyết định đưa vào cơ sở cai nghiện bắt buộc để giải quyết vụ án hình sự",
             "Khi bị can, bị cáo đang chấp hành QĐ đưa vào cơ sở cai nghiện bắt buộc, Tòa án yêu cầu Giám đốc cơ sở ra QĐ tạm đình chỉ thi hành theo Điều 117 Luật XLVPHC (nay là Đ.102 Luật XLVPHC 2026) rồi mới áp dụng biện pháp ngăn chặn tố tụng hình sự.", None),
            ("II.4", "bltths", "325", "Toàn điều", "Toàn điều", [], [],
             "Mục II.4 — Viện kiểm sát rút một phần quyết định truy tố tại phiên tòa",
             "Khi KSV chỉ rút truy tố đối với một/một số tội hoặc một/một số bị cáo (rút một phần truy tố), HĐXX vẫn xét xử toàn bộ vụ án và có thể chấp nhận hoặc không chấp nhận việc rút truy tố đó; căn cứ chấp nhận hoặc không chấp nhận phải ghi rõ trong bản án.", None),
            ("II.5", "blhs", "65", "khoản 5", "khoản 4", ["4"], [],
             "Mục II.5 — Vi phạm nghĩa vụ án treo khi bản án chưa có hiệu lực pháp luật",
             "Sau khi tuyên án sơ thẩm dù bản án chưa có hiệu lực và chưa có QĐ thi hành án, người hưởng án treo vắng mặt/vi phạm quy chế nơi cư trú vẫn bị xác định vi phạm nghĩa vụ (Đ.87 Luật THAHS) vì thời gian thử thách tính từ ngày tuyên án sơ thẩm; xử lý theo khoản 5 Đ.65 BLHS 2015 (nay là khoản 4 Đ.68 BLHS 2026).", None),
            ("II.6", "blhs", "67", "Toàn điều", "Toàn điều", [], [],
             "Mục II.6 — Người đang được hoãn chấp hành án phạt tù tự nguyện xin đi chấp hành án",
             "Người đang được hoãn chấp hành án (nuôi con <36 tháng tuổi hoặc mang thai) chưa hết thời hạn hoãn nhưng tự nguyện xin đi chấp hành án phải làm đơn gửi Chánh án Tòa án đã ra QĐ hoãn để ra QĐ thi hành án thay thế QĐ hoãn.", None),
            ("II.6", "bltths", "364", "khoản 1", "khoản 1", ["1"], [],
             "Mục II.6 — Ra quyết định thi hành án thay thế quyết định hoãn khi người bị kết án tự nguyện",
             "Chánh án Tòa án đã ra quyết định hoãn chấp hành án phạt tù ra quyết định thi hành án, trong đó ghi rõ nội dung quyết định này thay thế quyết định hoãn chấp hành án phạt tù.", None),
        ],
    },
    "136_TANDTC-PC_451379.doc": {
        "title": "Công văn số 136/TANDTC-PC ngày 25/8/2020 về việc đính chính Công văn số 89/TANDTC-PC ngày 30/6/2020 của TANDTC",
        "issuingBody": "Tòa án nhân dân tối cao",
        "sourceUrl": "local://136_TANDTC-PC_451379.doc",
        "links": [
            ("ALL", "blhs", "321", "khoản 1, khoản 2", "khoản 1, khoản 2", ["1", "2"], [],
             "Đính chính Mục 13 Phần I CV 89/TANDTC-PC — Tội đánh bạc (bỏ cụm từ \"xóc đĩa\")",
             "Đính chính bỏ cụm từ \"xóc đĩa\" tại ví dụ con bạc đánh với chủ bạc ở Mục 13 Phần I CV 89; khẳng định đánh bạc với nhau (phỏm, chắn, liêng, sâm...) tính tổng tiền trên chiếu bạc, còn đánh với chủ bạc (lô đề, cá độ bóng đá, đua ngựa...) tính số tiền từng bị cáo dùng đánh bạc.", None),
            ("ALL", "bltths", "15", "Toàn điều", "Toàn điều", [], [],
             "Đính chính Mục 13 Phần I CV 89 — Trách nhiệm chứng minh số tiền đánh bạc",
             "Theo quy định của Bộ luật Tố tụng hình sự (Đ.15 BLTTHS 2015, nay là Đ.16 BLTTHS 2026), việc chứng minh số tiền các bị cáo dùng vào việc đánh bạc là trách nhiệm của cơ quan tiến hành tố tụng.", None),
        ],
    },
    "1557_VKSTC-V1_471662.doc": {
        "title": "Công văn số 1557/VKSTC-V1 ngày 20/4/2021 về việc hướng dẫn nghiệp vụ áp dụng các điều 347, 348 và 349 BLHS",
        "issuingBody": "Viện kiểm sát nhân dân tối cao",
        "sourceUrl": "local://1557_VKSTC-V1_471662.doc",
        "links": [
            ("2.1", "blhs", "348", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2.1 — Phân biệt Tội tổ chức, môi giới cho người khác xuất cảnh trái phép (Đ.348→340) với trốn đi nước ngoài",
             "Tổ chức, môi giới cho người khác xuất cảnh trái phép (Đ.348→340) là vì động cơ vụ lợi đưa người từ Việt Nam ra nước ngoài trái phép chỉ với mục đích đưa người khác qua biên giới (khác với mục đích trốn tránh pháp luật hoặc ở lại lao động, cư trú trái phép ở nước ngoài tại Đ.349→341).", None),
            ("2.1", "blhs", "349", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2.1 — Phân biệt Tội tổ chức, môi giới cho người khác trốn đi nước ngoài (Đ.349→341)",
             "Tổ chức, môi giới cho người khác trốn đi nước ngoài (Đ.349→341) là đưa ra khỏi lãnh thổ VN với mục đích để người đó trốn ra nước ngoài hoặc ở lại nước ngoài trái phép (trốn truy nã, trốn nợ, lao động/cư trú bất hợp pháp...), thường có chuỗi hành vi thỏa thuận chi phí, phương tiện, thủ đoạn.", None),
            ("2.2", "blhs", "347", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2.2 — Tình tiết \"đã bị xử phạt hành chính về hành vi này\" tại Điều 347 (nay là Đ.339)",
             "Điều 347 BLHS 2015 (nay là Đ.339 BLHS 2026) quy định 03 hành vi độc lập (xuất cảnh trái phép, nhập cảnh trái phép, ở lại Việt Nam trái phép), nên tình tiết \"đã bị xử phạt hành chính về hành vi này\" được hiểu là đã bị xử phạt hành chính về hành vi tương ứng.", None),
            ("2.3", "blhs", "348", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2.3 — Thực hiện nhiều hành vi phạm tội quy định tại Điều 348 (nay là Đ.340)",
             "Thực hiện nhiều hành vi độc lập mà mỗi hành vi đủ yếu tố cấu thành tội độc lập (VD: tổ chức xuất cảnh trái phép rồi lại tổ chức nhập cảnh trái phép) thì xử lý về nhiều tội; tổ chức nhập cảnh trái phép làm điều kiện để ở lại VN trái phép thì xử lý về \"Tội tổ chức cho người khác ở lại Việt Nam trái phép\".", None),
            ("2.4", "blhs", "348", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2.4 — Tổ chức ở lại VN trái phép đối với người đã nhập cảnh hợp pháp hoặc trái phép",
             "Việc người được tổ chức đã nhập cảnh hợp pháp hay nhập cảnh trái phép vào Việt Nam không ảnh hưởng đến việc định tội đối với người tổ chức, môi giới cho người khác ở lại Việt Nam trái phép.", None),
            ("2.5", "blhs", "348", "Toàn điều", "Toàn điều", [], [],
             "Mục 2.5 — Xử lý phạm tội chưa đạt khi chưa đưa được người qua biên giới",
             "Tổ chức, môi giới xuất cảnh trái phép nhưng chưa đưa được qua biên giới đã bị phát hiện, bắt giữ: nếu đã thực hiện hành vi khách quan trong cấu thành tội phạm thì vẫn chịu TNHS ở giai đoạn phạm tội chưa đạt.", None),
            ("2.5", "blhs", "349", "Toàn điều", "Toàn điều", [], [],
             "Mục 2.5 — Xử lý phạm tội chưa đạt đối với hành vi tổ chức, môi giới trốn đi nước ngoài",
             "Chưa đưa được người qua biên giới đã bị phát hiện, bắt giữ nhưng đã thực hiện hành vi khách quan trong cấu thành tội phạm thì vẫn chịu TNHS trong trường hợp phạm tội chưa đạt.", None),
            ("2.6", "blhs", "348", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2.6 — Đưa dẫn người đã nhập cảnh trái phép vào sâu trong nội địa Việt Nam",
             "Người được thuê biết trước việc nhập cảnh trái phép và tiếp nhận ý chí vì vụ lợi đưa vào sâu nội địa -> đồng phạm Tội tổ chức, môi giới nhập cảnh trái phép; biết rõ đã nhập cảnh trái phép và chở vào sâu nội địa để lưu trú, tìm việc làm -> Tội tổ chức cho người khác ở lại VN trái phép.", None),
            ("2.7", "blhs", "341", "Toàn điều", "Toàn điều", [], [],
             "Mục 2.7 — Làm giả, sử dụng tài liệu giả để tổ chức xuất, nhập cảnh trái phép xử lý nhiều tội",
             "Làm giả hoặc sử dụng con dấu, tài liệu giả để tổ chức, môi giới xuất/nhập cảnh/trốn đi nước ngoài xâm phạm nhiều khách thể khác nhau thì xử lý về nhiều tội (Đ.341→333 cùng Đ.348→340 hoặc Đ.349→341), vận dụng Mục I.10 CV 212/TANDTC-PC.", None),
            ("2.8", "blhs", "348", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2.8 — Xác định yếu tố \"vụ lợi\" quy định tại khoản 1 Điều 348 (nay là Đ.340)",
             "Yếu tố \"vụ lợi\" tại khoản 1 Điều 348 (nay là Đ.340) là động cơ nhằm đạt được lợi ích vật chất hoặc phi vật chất không chính đáng cho mình hoặc cơ quan, tổ chức, cá nhân khác (trường hợp phi vật chất phải chứng minh rõ để bảo đảm căn cứ buộc tội).", None),
            ("2.9", "blhs", "348", "điểm đ khoản 2, điểm b khoản 3", "điểm đ khoản 2, điểm b khoản 3", ["2", "3"], ["đ", "b"],
             "Mục 2.9 — Cách tính số tiền \"thu lợi bất chính\" tại Điều 348 (nay là Đ.340)",
             "Số tiền đã chi thực tế và hợp lý cho việc tổ chức, môi giới như chi phí làm visa, mua vé máy bay, thuê dịch vụ vận tải... thì không tính vào số tiền đã thu lợi bất chính tại điểm đ khoản 2, điểm b khoản 3 Điều 348 (nay là Đ.340).", None),
            ("2.9", "blhs", "349", "điểm đ khoản 2, điểm b khoản 3", "điểm đ khoản 2, điểm b khoản 3", ["2", "3"], ["đ", "b"],
             "Mục 2.9 — Cách tính số tiền \"thu lợi bất chính\" tại Điều 349 (nay là Đ.341)",
             "Các khoản chi thực tế và hợp lý như làm visa, mua vé máy bay, thuê dịch vụ vận tải... không tính vào số tiền đã thu lợi bất chính quy định tại điểm đ khoản 2, điểm b khoản 3 Điều 349 (nay là Đ.341).", None),
        ],
    },
    "300_TANDTC-V1_577955.docx": {
        "title": "Công văn số 300/TANDTC-V1 ngày 10/8/2023 về việc trả lời kiến nghị của cử tri tỉnh Bình Dương",
        "issuingBody": "Tòa án nhân dân tối cao",
        "sourceUrl": "local://300_TANDTC-V1_577955.docx",
        "links": [
            ("1", "blhs", "260", "điểm b khoản 2", "điểm b khoản 2", ["2"], ["b"],
             "Mục 1 — Căn cứ áp dụng tình tiết nồng độ cồn vượt quá mức quy định (QĐ 320/QĐ-BYT)",
             "Mức dưới 10,9 mmol/lít tại QĐ 320/QĐ-BYT chỉ là phân loại y tế, không có nghĩa người bình thường có cồn tự nhiên. Tuy nhiên, để áp dụng tình tiết định khung (điểm b khoản 2 Đ.260 BLHS 2015, nay là điểm b khoản 2 Đ.247 BLHS 2026) phải có chứng cứ chứng minh người phạm tội sử dụng rượu, bia và nồng độ cồn vượt quá mức quy định.", None),
            ("2", "blhs", "66", "khoản 1", "khoản 1", ["1"], [],
             "Mục 2 — Cơ quan nhận xét điều kiện \"không ảnh hưởng đến ANTT, ATXH\" khi xét tha tù trước thời hạn",
             "Dù pháp luật chưa chỉ đích danh cơ quan xác minh, theo Điều 36 Luật Tổ chức chính quyền địa phương thì Chủ tịch UBND cấp xã có trách nhiệm bảo đảm ANTT tại địa phương, nên UBND cấp xã là cơ quan phù hợp để nhận xét việc tha tù trước thời hạn có điều kiện có ảnh hưởng đến ANTT, ATXH hay không.", None),
        ],
    },
    "196_TANDTC-PC_581498.doc": {
        "title": "Công văn số 196/TANDTC-PC ngày 03/10/2023 thông báo kết quả giải đáp trực tuyến một số vướng mắc trong công tác xét xử",
        "issuingBody": "Tòa án nhân dân tối cao",
        "sourceUrl": "local://196_TANDTC-PC_581498.doc",
        "links": [
            ("I.1", "blhs", "178", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.1 — Đập phá nhà, công trình xây dựng trái phép trên đất lấn chiếm",
             "Người khác xây dựng nhà, công trình, vật kiến trúc trái phép trên đất lấn chiếm bị cơ quan nhà nước xử lý theo thẩm quyền; đối tượng khác đến đập phá các công trình này thì vẫn phạm Tội hủy hoại hoặc cố ý làm hư hỏng tài sản theo Điều 178 BLHS 2015 (nay là Điều 161 BLHS 2026) nếu đủ yếu tố cấu thành.", None),
            ("I.2", "blhs", "341", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.2 — Nhờ người khác làm giả giấy tờ rồi sử dụng chỉ phạm tội Sử dụng con dấu, tài liệu giả",
             "Điều 341 BLHS 2015 (nay là Điều 333 BLHS 2026) quy định 02 tội danh độc lập; nếu đủ cấu thành cả hai thì xử lý 02 tội danh và tổng hợp hình phạt. Trường hợp chỉ nhờ người khác làm giả rồi sử dụng thì chỉ phạm tội \"Sử dụng con dấu hoặc tài liệu giả của cơ quan, tổ chức\", không phạm tội \"Làm giả...\".", None),
            ("I.3", "bltths", "326", "khoản 3", "khoản 3", ["3"], [],
             "Mục I.3 — Kiến nghị thu hồi GCNQSDĐ cấp do giả chữ ký thay vì tịch thu, tiêu hủy",
             "GCNQSDĐ là quyết định hành chính nên không tịch thu, tiêu hủy theo Điều 106 BLTTHS (nay là Đ.111). Khi xét xử vụ án hình sự, HĐXX căn cứ khoản 3 Điều 326 BLTTHS 2015 (nay là khoản 3 Điều 343 BLTTHS 2026) kiến nghị cơ quan có thẩm quyền thu hồi giá trị pháp lý của GCNQSDĐ; bản thu giữ là tài liệu lưu hồ sơ vụ án.", None),
            ("I.3", "bltths", "106", "khoản 2", "khoản 2", ["2"], [],
             "Mục I.3 — Không áp dụng Điều 106 (nay là Đ.111) để tịch thu, tiêu hủy GCNQSDĐ giả chữ ký",
             "GCNQSDĐ được cấp từ việc giả chữ ký không bị tịch thu, tiêu hủy theo Điều 106 BLTTHS (nay là Đ.111); bản thu giữ được lưu trong hồ sơ vụ án và HĐXX kiến nghị cơ quan nhà nước có thẩm quyền thu hồi.", None),
            ("I.4", "blhs", "188", "Toàn điều", "Toàn điều", [], [],
             "Mục I.4 — Nhập nguyên liệu SXXK rồi tự ý chuyển tiêu thụ nội địa phạm tội Buôn lậu",
             "Nhập khẩu nguyên liệu SXXK, tạm nhập tái xuất đúng thủ tục hải quan nhưng sau đó tự ý tiêu thụ nội địa không khai báo hải quan là vi phạm thủ tục quản lý xuất nhập khẩu đang chịu sự giám sát hải quan nên phạm Tội buôn lậu theo Điều 188 BLHS 2015 (nay là Đ.170 BLHS 2026), không phải Tội trốn thuế.", None),
            ("I.5", "blhs", "352", "khoản 2", "khoản 2", ["2"], [],
             "Mục I.5 — Nhân viên thu tiền cước viễn thông chiếm đoạt tiền của khách hàng là người có chức vụ",
             "Căn cứ khoản 2 Điều 352 BLHS 2015 (nay là Đ.344 BLHS 2026) và khoản 5 Điều 2 NQ 03/2020/NQ-HĐTP, nhân viên được giao nhiệm vụ thu tiền cước viễn thông có trách nhiệm trực tiếp quản lý tiền thu được đã lợi dụng nhiệm vụ chiếm đoạt -> phạm tội Tham ô tài sản.", None),
            ("I.5", "blhs", "353", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.5 — Nhân viên thu tiền cước viễn thông chiếm đoạt tiền thu của khách hàng phạm tội Tham ô",
             "Hành vi thu tiền của khách hàng cho Công ty rồi không nộp về mà chiếm đoạt cấu thành Tội tham ô tài sản theo Điều 353 BLHS 2015 (nay là Điều 345 BLHS 2026), không phải Tội lạm dụng tín nhiệm chiếm đoạt tài sản.", None),
            ("I.6", "blhs", "209", "khoản 1", "khoản 1", ["1"], [],
             "Mục I.6 — Chủ thể tội cố ý công bố thông tin sai lệch trong hoạt động chứng khoán",
             "Chủ thể của tội phạm tại khoản 1 Điều 209 BLHS 2015 (nay là Điều 193 BLHS 2026) là người hoặc pháp nhân thương mại có trách nhiệm công bố thông tin về chứng khoán; người tham gia giao dịch mua, bán chứng khoán thông thường không phải chủ thể tội này.", None),
            ("I.7", "blhs", "48", "Toàn điều", "Toàn điều", [], [],
             "Mục I.7 — Công chứng viên không đồng phạm trong vụ án lừa đảo có phải liên đới bồi thường không",
             "Nếu không có chứng cứ chứng minh Công chứng viên đồng phạm, sử dụng tiền chiếm đoạt và Văn phòng Công chứng đã thực hiện công chứng theo quy định, không thể biết thủ đoạn gian dối của bị cáo thì không buộc Công chứng viên liên đới bồi thường; chỉ buộc bị cáo hoàn trả cho bị hại.", None),
            ("I.7", "blhs", "174", "Toàn điều", "Toàn điều", [], [],
             "Mục I.7 — Trách nhiệm bồi thường của bị cáo lừa đảo khi có hợp đồng công chứng",
             "Không buộc Công chứng viên liên đới bồi thường nếu không đồng phạm và không thể biết thủ đoạn gian dối; bị cáo lừa đảo phải chịu trách nhiệm bồi thường toàn bộ số tiền chiếm đoạt của bị hại.", None),
            ("I.8", "blhs", "174", "Toàn điều", "Toàn điều", [], [],
             "Mục I.8 — Bán 01 thửa đất 02 lần: xác định bị hại và số tiền bị chiếm đoạt",
             "Hợp đồng chuyển nhượng thứ nhất đã công chứng và trả đủ tiền hợp pháp theo BLDS, sau đó A tiếp tục lừa bán thửa đất cho người mua thứ hai (C) thì bị hại là người mua sau (C) và tài sản chiếm đoạt là số tiền A nhận của C (không phải giá trị thửa đất theo định giá).", None),
            ("I.9", "bltths", "268", "điểm b khoản 2", "điểm b khoản 2", ["2"], ["b"],
             "Mục I.9 — Xác định \"bị cáo, bị hại, đương sự ở nước ngoài hoặc tài sản ở nước ngoài\"",
             "\"Ở nước ngoài\" tại điểm b khoản 2 Điều 268 BLTTHS 2015 (nay là Đ.285 BLTTHS 2026) căn cứ vào vị trí địa lý thực tế ở ngoài lãnh thổ Việt Nam tại thời điểm cơ quan có thẩm quyền giải quyết vụ án (bao gồm người nước ngoài/Việt Nam đang ở nước ngoài, tổ chức không có trụ sở/chi nhánh/VPĐD tại VN, tài sản ngoài biên giới VN).", None),
            ("II", "bltths", "364", "khoản 3", "khoản 3", ["3"], [],
             "Mục II — Thẩm quyền ra QĐ thi hành án và yêu cầu ra QĐ truy nã khi người bị kết án bỏ trốn sau ủy thác",
             "Khi Tòa án nhận ủy thác xác minh nhưng người bị kết án phạt tù tại ngoại đã bỏ trốn không rõ địa chỉ thì Tòa án đã xét xử sơ thẩm (đã ủy thác) ra QĐ thi hành án và yêu cầu CQ THAHS Công an cấp tỉnh nơi người bị kết án cư trú ra quyết định truy nã theo khoản 3 Điều 364 BLTTHS 2015 (nay là Đ.381 BLTTHS 2026).", None),
        ],
    },
}


def build_integrated_doc(filename: str, spec: dict, registry: dict) -> dict:
    path = GUIDANCE_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"Missing guidance file: {path}")

    paras = extract_text_from_file(path)
    meta = detect_doc_metadata(paras)
    meta["title"] = spec["title"]
    meta["issuingBody"] = spec["issuingBody"]

    blocks = _extract_section_blocks(paras)

    guiding_links = []
    target_codes = []
    target_editions = {}

    for item in spec["links"]:
        (
            block_key,
            t_code,
            old_num,
            cited_clause,
            clause_2026,
            clause_nums,
            clause_points,
            src_ref,
            summary,
            extra_note,
        ) = item
        code_reg = registry.get(t_code) or {"by_id": {}, "by_num": {}, "by_old": {}}
        cands = code_reg["by_old"].get(str(old_num)) or []
        art_obj = next((c for c in cands if str(c.get("oldNum") or "") == str(old_num) and c.get("status") != "abolished"), None)
        if not art_obj and cands:
            art_obj = cands[0]
        if not art_obj:
            raise ValueError(f"[{filename}] Could not resolve oldNum={old_num} in {t_code}")

        resolved_id = str(art_obj["id"])
        new_num = str(art_obj.get("num") or resolved_id.replace("old_", ""))
        mapped_from_old = (new_num != str(old_num)) or (art_obj.get("status") == "abolished")
        cited_edition = "2012_2025" if t_code == "xlvphc" else "2015"

        if t_code not in target_codes:
            target_codes.append(t_code)
            target_editions[t_code] = cited_edition

        anchor_label = "Toàn văn" if block_key == "ALL" else f"Mục {block_key}"
        link_entry = {
            "targetCode": t_code,
            "articleId": resolved_id,
            "citedEdition": cited_edition,
            "citedArticleNum": str(old_num),
            "citedClause": cited_clause,
            "clause2026": clause_2026,
            "clauseMatchNums": clause_nums,
            "clauseMatchPoints": clause_points,
            "mappedFromOld": mapped_from_old,
            "sectionAnchor": anchor_label,
            "sourceRef": src_ref,
            "relation": "huong_dan_luat_hien_hanh",
            "summary": summary,
            "excerpt": _section_excerpt(blocks, block_key),
        }
        if extra_note:
            link_entry["clauseNote"] = extra_note
        guiding_links.append(link_entry)

    # Sort target_codes consistently: blhs, bltths, cqdt, xlvphc
    order = {"blhs": 0, "bltths": 1, "cqdt": 2, "xlvphc": 3}
    target_codes.sort(key=lambda c: order.get(c, 99))

    ed_labels = {"blhs": "BLHS 2015", "bltths": "BLTTHS 2015", "cqdt": "Luật CQĐT 2015", "xlvphc": "Luật XLVPHC 2012/2025"}
    law_era_label = f"Áp dụng cho {', '.join(ed_labels[c] for c in target_codes)} (đối chiếu Luật 2026)"

    linked_preview = []
    seen_lp = set()
    for gl in guiding_links:
        k = (gl["targetCode"], gl["articleId"])
        if k in seen_lp:
            continue
        seen_lp.add(k)
        lbl = f"Đ.{gl['citedArticleNum']} ({gl['citedEdition']}) → Đ.{gl['articleId']} ({gl['targetCode'].upper()} 2026)"
        linked_preview.append({
            "code": gl["targetCode"],
            "num": gl["articleId"],
            "citedNum": gl["citedArticleNum"],
            "citedEdition": gl["citedEdition"],
            "label": lbl,
        })

    subtitle = (
        f"{meta['issuingBody']} · {meta['badge']} · {law_era_label} · "
        f"Liên kết {len(guiding_links)} nội dung hướng dẫn tới {len(linked_preview)} điều khoản BLHS/BLTTHS"
    )

    search_blob = " ".join([
        meta["code"],
        meta["title"],
        subtitle,
        meta["docTypeLabel"],
        law_era_label,
        " ".join(paras),
        " ".join(f"{g['sourceRef']} {g['summary']} {g.get('citedClause', '')}" for g in guiding_links),
    ])

    return {
        **meta,
        "lawEra": "current_2015",
        "lawEraLabel": law_era_label,
        "targetLawEditions": target_editions,
        "subtitle": subtitle,
        "sourceUrl": spec["sourceUrl"],
        "targetCodes": target_codes,
        "guidingLinks": guiding_links,
        "linkedArticles": linked_preview,
        "tableRows": [],
        "body": paras,
        "searchKey": strip_accents(f"{meta['code']} {meta['title']} {subtitle}"),
        "bodySearch": strip_accents(search_blob),
        "contentSha256": hashlib.sha256("\n".join(paras).encode("utf-8")).hexdigest(),
    }


def main():
    registry = load_article_registry()
    APPROVED_DIR.mkdir(parents=True, exist_ok=True)
    UPDATES_DIR.mkdir(parents=True, exist_ok=True)

    integrated_docs = []
    for filename, spec in DOC_SPECS.items():
        doc = build_integrated_doc(filename, spec, registry)
        out_json = APPROVED_DIR / f"{doc['id']}.json"
        out_json.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
        integrated_docs.append(doc)
        print(
            f"[OK] {filename} -> {doc['id']} | targets={doc['targetCodes']} | "
            f"links={len(doc['guidingLinks'])} | uniqueArticles={len(doc['linkedArticles'])} | body={len(doc['body'])}"
        )

    total_docs = merge_into_docs_js(integrated_docs, docs_js_path=DOCS_JS_PATH)
    print(f"[MERGED] data/docs.js now has {total_docs} documents.")

    pack_filename = f"delta-{PACK_VERSION}.json"
    pack_payload = {
        "packVersion": PACK_VERSION,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "documents": integrated_docs,
    }
    pack_bytes = json.dumps(pack_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    pack_sha256 = hashlib.sha256(pack_bytes).hexdigest()
    (UPDATES_DIR / pack_filename).write_bytes(pack_bytes)

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    manifest["version"] = PACK_VERSION
    manifest["publishedAt"] = pack_payload["createdAt"]
    manifest["packs"] = [p for p in manifest.get("packs", []) if p.get("version") != PACK_VERSION]
    manifest["packs"].append({
        "version": PACK_VERSION,
        "url": f"./updates/{pack_filename}",
        "sha256": pack_sha256,
        "sizeBytes": len(pack_bytes),
        "docCount": len(integrated_docs),
        "docCodes": [d["code"] for d in integrated_docs],
        "targetCodes": sorted({tc for d in integrated_docs for tc in d["targetCodes"]}),
    })
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[PUBLISHED] {pack_filename} (size={len(pack_bytes)} bytes, sha256={pack_sha256[:16]}...)")


if __name__ == "__main__":
    main()

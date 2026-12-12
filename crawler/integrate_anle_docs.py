"""Extract, validate, link, and bundle all 90 official Vietnamese Judicial Precedents (Án lệ 01–90)
into `data/anle.js` (`window.LUAT_DATA_ANLE`) with verified cross-links to BLHS 2026 & BLTTHS 2026.

Usage:
    python crawler/integrate_anle_docs.py
    python crawler/integrate_anle_docs.py --relink-only
"""
import argparse
import hashlib
import html as html_lib
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
CRAWLER_DIR = Path(__file__).resolve().parent
DATA_ANLE_JS = ROOT_DIR / "data" / "anle.js"
BLHS_JS = ROOT_DIR / "data" / "blhs.js"
BLTTHS_JS = ROOT_DIR / "data" / "bltths.js"

if str(CRAWLER_DIR) not in sys.path:
    sys.path.insert(0, str(CRAWLER_DIR))

from citation_extractor import norm_viet

DEFAULT_SCRATCH = Path(
    r"C:\Users\Admin\.gemini\antigravity\brain\cf255172-a355-45e7-902a-e939881e19e5\scratch"
)

CYR_FIX = str.maketrans({
    "\u04cb": "ệ", "\u04ca": "Ệ",
    "\u04ea": "Ủ", "\u04eb": "ủ",
    "\u04cf": "ị", "\u04ce": "Ị",
    "\u04dd": "ộ", "\u04dc": "Ộ",
    "\u04b1": "ậ", "\u04b0": "Ậ",
    "\u04c3": "ế", "\u04c2": "Ế",
    "\u04e7": "ợ", "\u04e6": "Ợ",
    "\u04e9": "ụ", "\u04e8": "Ụ",
    "\u04d5": "ệ", "\u04db": "ỗ",
    "\u04d3": "ả", "\u0443": "y",
    "\u04af": "ự", "\u04d6": "Ệ",
})

BATCH_DECISIONS = {
    range(1, 7): ("220/QĐ-CA", "06/04/2016", "01/06/2016", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 06/4/2016 và được công bố theo Quyết định số 220/QĐ-CA ngày 06/4/2016 của Chánh án Tòa án nhân dân tối cao."),
    range(7, 11): ("698/QĐ-CA", "17/10/2016", "01/12/2016", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 03/10/2016 và được công bố theo Quyết định số 698/QĐ-CA ngày 17/10/2016 của Chánh án Tòa án nhân dân tối cao."),
    range(11, 17): ("299/QĐ-CA", "28/12/2017", "01/02/2018", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 14/12/2017 và được công bố theo Quyết định số 299/QĐ-CA ngày 28/12/2017 của Chánh án Tòa án nhân dân tối cao."),
    range(17, 27): ("269/QĐ-CA", "06/11/2018", "01/01/2019", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 17/10/2018 và được công bố theo Quyết định số 269/QĐ-CA ngày 06/11/2018 của Chánh án Tòa án nhân dân tối cao."),
    range(27, 30): ("293/QĐ-CA", "09/09/2019", "25/10/2019", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 22/8/2019 và được công bố theo Quyết định số 293/QĐ-CA ngày 09/9/2019 của Chánh án Tòa án nhân dân tối cao."),
    range(30, 38): ("50/QĐ-CA", "25/02/2020", "15/04/2020", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 05/02/2020 và được công bố theo Quyết định số 50/QĐ-CA ngày 25/02/2020 của Chánh án Tòa án nhân dân tối cao."),
    range(38, 44): ("276/QĐ-CA", "02/10/2020", "15/11/2020", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 13/8/2020 và được công bố theo Quyết định số 276/QĐ-CA ngày 02/10/2020 của Chánh án Tòa án nhân dân tối cao."),
    range(44, 53): ("594/QĐ-CA", "31/12/2021", "01/02/2022", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua và công bố theo Quyết định số 594/QĐ-CA ngày 31/12/2021 của Chánh án Tòa án nhân dân tối cao (áp dụng từ 01/02/2022)."),
    range(53, 57): ("323/QĐ-CA", "14/10/2022", "01/12/2022", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 07/9/2022 và được công bố theo Quyết định số 323/QĐ-CA ngày 14/10/2022 của Chánh án Tòa án nhân dân tối cao."),
    range(57, 64): ("39/QĐ-CA", "24/02/2023", "01/04/2023", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua các ngày 01, 02, 03/02/2023 và được công bố theo Quyết định số 39/QĐ-CA ngày 24/02/2023 của Chánh án Tòa án nhân dân tối cao."),
    range(64, 71): ("364/QĐ-CA", "01/10/2023", "01/11/2023", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 18/8/2023 và được công bố theo Quyết định số 364/QĐ-CA ngày 01/10/2023 của Chánh án Tòa án nhân dân tối cao."),
    range(71, 73): ("119A/QĐ-CA", "15/05/2024", "15/06/2024", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua các ngày 20, 21, 23/02/2024 và được công bố theo Quyết định số 119A/QĐ-CA ngày 15/5/2024 của Chánh án Tòa án nhân dân tối cao."),
    range(73, 83): ("339/QĐ-CA", "25/12/2025", "01/02/2026", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 25/11/2025 và được công bố theo Quyết định số 339/QĐ-CA ngày 25/12/2025 của Chánh án Tòa án nhân dân tối cao."),
    range(83, 91): ("162/QĐ-CA", "29/05/2026", "01/07/2026", "Được Hội đồng Thẩm phán Tòa án nhân dân tối cao thông qua ngày 21/5/2026 và được công bố theo Quyết định số 162/QĐ-CA ngày 29/5/2026 của Chánh án Tòa án nhân dân tối cao."),
}

KNOWN_CASE_SOURCE_FALLBACK = {
    71: "Quyết định giám đốc thẩm số 14/2022/DS-GĐT ngày 28/4/2022 của Hội đồng Thẩm phán Tòa án nhân dân tối cao về vụ án dân sự “Tranh chấp quyền sử dụng đất và yêu cầu hủy quyết định giải quyết khiếu nại của Ủy ban nhân dân”.",
    72: "Quyết định giám đốc thẩm số 60/2022/DS-GĐT ngày 19/12/2022 của Hội đồng Thẩm phán Tòa án nhân dân tối cao về vụ án dân sự “Tranh chấp thừa kế quyền sử dụng đất” giữa nguyên đơn bà Nguyễn Thị G với bị đơn ông Nguyễn Văn U.",
}

# Verified clause-level legal cross-links for all 21 Criminal & Criminal Procedure Án lệ
# All 2026 article IDs & clauses verified directly against data/blhs.js and data/bltths.js.
ANLE_CURATED_LINKS = {
    1: [
        ("blhs", "105", "93", "1999", "điểm m, n khoản 1", "điểm m, n khoản 1", ["1"],
         "Giết người có đồng phạm: nếu người chủ mưu chỉ thuê gây thương tích ở chân, tay và không mong muốn/không bỏ mặc hậu quả chết người xảy ra ngoài ý thức chủ quan thì không bị kết án về tội Giết người."),
        ("blhs", "116", "104", "1999", "khoản 3 (dẫn đến chết người)", "điểm a khoản 4", ["4"],
         "Cố ý gây thương tích dẫn đến chết người: người chủ mưu chỉ yêu cầu tấn công vào chân, tay mà người thực hành đâm vào đùi gây sốc mất máu chết ngoài ý muốn thì chịu TNHS về tội Cố ý gây thương tích làm chết người."),
    ],
    17: [
        ("blhs", "105", "93", "1999", "điểm n khoản 1, khoản 2", "điểm n khoản 1, khoản 2", ["1", "2"],
         "Tình tiết “Có tính chất côn đồ” trong tội Giết người có đồng phạm: đồng phạm chỉ rủ đánh dằn mặt vì mâu thuẫn nhỏ nhưng người thực hành chém liên tiếp vùng đầu/mặt và đồng phạm khác tiếp tục xông vào đánh giữ — bị hại chết/không chết ngoài ý muốn đều thuộc trường hợp có tính chất côn đồ."),
    ],
    18: [
        ("blhs", "105", "93", "1999", "điểm d khoản 1", "điểm d khoản 1", ["1"],
         "Giết người đang thi hành công vụ: bị cáo lái xe đâm thẳng vào CSGT khi bị yêu cầu dừng xe xử lý vi phạm và cố ý tăng ga hất/cán nạn nhân ngã xuống đường thì bị truy cứu về tội Giết người với tình tiết “Giết người đang thi hành công vụ”."),
    ],
    19: [
        ("blhs", "345", "278", "1999", "điểm c khoản 2", "điểm d khoản 2", ["2"],
         "Xác định giá trị tài sản bị chiếm đoạt trong tội Tham ô tài sản: phần tiền bị cáo rút/chi từ quỹ nhưng đã thực tế chi trả hợp lệ cho khách hàng/sổ tiết kiệm không bị tính vào số tiền chiếm đoạt; chỉ tính số tiền thực sự chiếm đoạt."),
        ("blhs", "54", "46", "1999", "điểm b, p khoản 1, khoản 2", "điểm b, s khoản 1, khoản 2", ["1", "2"],
         "Áp dụng tình tiết giảm nhẹ TNHS tự nguyện khắc phục hậu quả, thành khẩn khai báo, ăn năn hối cải và các tình tiết khác theo khoản 2 khi xem xét giảm nhẹ cho bị cáo phạm tội Tham ô tài sản."),
        ("blhs", "57", "47", "1999", "Toàn điều", "Toàn điều", [],
         "Căn cứ quyết định hình phạt dưới mức thấp nhất của khung hình phạt được áp dụng khi bị cáo có nhiều tình tiết giảm nhẹ theo quy định."),
        ("blhs", "68", "60", "1999", "Toàn điều", "Toàn điều", [],
         "Xem xét điều kiện cho hưởng án treo khi xác định lại mức độ chiếm đoạt và hình phạt tương xứng đối với bị cáo phạm tội Tham ô tài sản."),
    ],
    28: [
        ("blhs", "107", "95", "1999", "khoản 1", "khoản 1", ["1"],
         "Giết người trong trạng thái tinh thần bị kích động mạnh: bị hại thực hiện chuỗi hành vi trái pháp luật tấn công bị cáo liên tục với mức độ tăng dần khiến bị cáo bị ức chế tâm lý, mất khả năng tự chủ và đâm bị hại để thoát thân."),
    ],
    29: [
        ("blhs", "151", "133", "1999", "Toàn điều", "Toàn điều", [],
         "Tài sản bị chiếm đoạt trong tội Cướp tài sản: hành vi dùng vũ lực tấn công bị hại làm mất khả năng chống cự nhằm mục đích không phải trả số tiền bị cáo có nghĩa vụ thanh toán cho bị hại vẫn cấu thành tội Cướp tài sản."),
    ],
    30: [
        ("blhs", "105", "93", "1999", "Toàn điều", "Toàn điều", [],
         "Chuyển tội danh sang Giết người: sau khi gây tai nạn giao thông, bị cáo cố ý điều khiển ô tô chèn qua người bị hại đang bị thương nằm dưới gầm xe làm nạn nhân chết thì phạm tội Giết người."),
        ("blhs", "247", "202", "1999", "Toàn điều", "Toàn điều", [],
         "Phân biệt với tội Vi phạm quy định về tham gia giao thông đường bộ: giai đoạn xảy ra tai nạn ban đầu là vô ý, nhưng hành vi cố ý cho xe cán tiếp lên nạn nhân để tước đoạt tính mạng cấu thành tội Giết người (Điều 105)."),
    ],
    45: [
        ("blhs", "105", "123", "2015", "Toàn điều", "Toàn điều", [],
         "Phạm tội Giết người thuộc trường hợp phạm tội chưa đạt: đồng phạm bàn bạc giết người, chuẩn bị hung khí nhưng đâm nhầm người khác không phải bị hại mục tiêu dẫn đến hậu quả người định giết chưa chết."),
        ("blhs", "15", "15", "2015", "Toàn điều", "Toàn điều", [],
         "Xác định “Phạm tội chưa đạt” trong vụ án có đồng phạm giết người khi hậu quả chết người đối với nạn nhân dự kiến không xảy ra ngoài ý muốn chủ quan."),
    ],
    46: [
        ("blhs", "128", "116", "1999", "điểm c khoản 2", "khoản 1, điểm d khoản 2", ["1", "2"],
         "Tình tiết “Đối với người mà người phạm tội có trách nhiệm chăm sóc, giáo dục”: áp dụng đối với giáo viên trực tiếp giảng dạy, quản lý, giáo dục học sinh tại trường học dù không phải giáo viên chủ nhiệm."),
    ],
    47: [
        ("blhs", "105", "123", "2015", "điểm a, n khoản 1", "điểm a, n khoản 1", ["1"],
         "Định tội danh Giết người (thay vì Cố ý gây thương tích): bị cáo dùng hung khí nguy hiểm (dao nhọn) đâm vào vùng trọng yếu của cơ thể bị hại (ngực, bụng...), việc nạn nhân không chết là ngoài ý muốn chủ quan."),
        ("blhs", "15", "15", "2015", "Toàn điều", "Toàn điều", [],
         "Trường hợp dùng hung khí nguy hiểm đâm vào vùng trọng yếu làm nạn nhân không chết ngoài ý muốn thì bị cáo phải chịu TNHS về tội Giết người chưa đạt."),
    ],
    48: [
        ("blhs", "54", "51", "2015", "khoản 2", "khoản 2", ["2"],
         "Tình tiết giảm nhẹ “nộp lại tiền thu lợi bất chính”: không phải tình tiết tự nguyện sửa chữa, bồi thường thiệt hại tại điểm b khoản 1 mà được xem xét là tình tiết giảm nhẹ khác theo khoản 2."),
    ],
    57: [
        ("blhs", "154", "171", "2015", "Toàn điều", "Toàn điều", [],
         "Hành vi gian dối nhằm tiếp cận tài sản trong tội Cướp giật tài sản: bị cáo giả vờ hỏi mua/xem tài sản để nạn nhân đưa vào tay rồi lợi dụng sơ hở nhanh chóng giật lấy và tẩu thoát ngay."),
    ],
    58: [
        ("blhs", "230", "244", "2015", "điểm c khoản 3", "điểm c khoản 3", ["3"],
         "Định khung hình phạt theo điểm c khoản 3 Điều 230 BLHS 2026 (cũ Đ.244 BLHS 2015): căn cứ số lượng cá thể hoặc khối lượng ngà voi, sừng tê giác tàng trữ, vận chuyển, mua bán trái phép để áp dụng đúng khung tăng nặng."),
    ],
    59: [
        ("blhs", "105", "123", "2015", "Toàn điều", "Toàn điều", [],
         "Lỗi cố ý gián tiếp trong vụ án Giết người: biết rõ bị hại đang ở dưới sông/nước sâu hoặc tình trạng nguy hiểm đến tính mạng do hành vi tấn công của mình gây ra nhưng cố ý bỏ mặc không cứu giúp làm nạn nhân chết."),
    ],
    64: [
        ("blhs", "152", "169", "2015", "khoản 1, điểm a khoản 2", "khoản 1, điểm a khoản 2", ["1", "2"],
         "Định khung theo giá trị tài sản định chiếm đoạt dù chưa chiếm đoạt được trong tội Bắt cóc nhằm chiếm đoạt tài sản; đồng thời xác định tình tiết “có tổ chức” khi có người khởi xướng, phân công và cấu kết chặt chẽ."),
    ],
    65: [
        ("blhs", "132", "150", "2015", "Toàn điều", "Toàn điều", [],
         "Truy cứu TNHS tội Mua bán người: dù bị hại ban đầu đồng ý đi làm việc qua trung gian nhưng bị cáo đã lừa dối, chuyển giao bị hại cho chủ khác cưỡng ép lao động trái ý muốn nhằm hưởng tiền chênh lệch."),
    ],
    66: [
        ("blhs", "132", "150", "2015", "Toàn điều", "Toàn điều", [],
         "Định tội danh “Mua bán người” khi bị cáo lừa gạt, hứa hẹn lợi ích đưa nạn nhân ra nước ngoài rồi giao cho người khác gả bán để nhận tiền."),
        ("blhs", "341", "349", "2015", "Toàn điều", "Toàn điều", [],
         "Phân biệt với tội Tổ chức, môi giới cho người khác trốn đi nước ngoài hoặc ở lại nước ngoài trái phép: nếu có hành vi chuyển giao con người để nhận tiền hoặc lợi ích vật chất thì xử lý về tội Mua bán người (Điều 132)."),
    ],
    73: [
        ("blhs", "55", "52", "2015", "điểm e khoản 1", "điểm g khoản 1", ["1"],
         "Tình tiết tăng nặng “Cố tình thực hiện tội phạm đến cùng”: sau khi dùng hung khí đâm bị hại rơi xuống biển, bị cáo tiếp tục đe dọa không cho người khác cứu giúp bị hại."),
        ("blhs", "105", "123", "2015", "Toàn điều", "Toàn điều", [],
         "Áp dụng tình tiết tăng nặng “Cố tình thực hiện tội phạm đến cùng” trong quá trình xét xử tội Giết người khi bị cáo quyết liệt ngăn cản việc cứu chữa bị hại."),
    ],
    74: [
        ("blhs", "156", "173", "2015", "khoản 1", "khoản 1", ["1"],
         "Định tội danh “Trộm cắp tài sản”: chủ sở hữu lén lút lấy lại phương tiện của chính mình đang bị cơ quan có thẩm quyền tạm giữ hợp pháp để xử lý vi phạm hành chính vẫn cấu thành tội Trộm cắp tài sản."),
    ],
    75: [
        ("blhs", "156", "173", "2015", "khoản 1", "khoản 1", ["1"],
         "Thủ đoạn gian dối để trộm cắp tài sản: chủ sở hữu không giao tài sản cho ai trông coi; bị cáo nói dối người ngồi gần bàn rằng mình là người thân quen để lén lấy tài sản đi — phạm tội Trộm cắp tài sản (không phải Lừa đảo)."),
        ("blhs", "157", "174", "2015", "Toàn điều", "Toàn điều", [],
         "Phân biệt với tội Lừa đảo chiếm đoạt tài sản: người bị bị cáo lừa dối không phải chủ sở hữu và cũng không được giao quyền quản lý, trông coi tài sản nên hành vi chiếm đoạt là Trộm cắp tài sản (Điều 156)."),
    ],
    76: [
        ("blhs", "50", "47", "2015", "điểm a khoản 1", "điểm a khoản 1", ["1"],
         "Tịch thu sung ngân sách nhà nước công cụ, phương tiện phạm tội: ô tô bị cáo đã mua, thanh toán/nhận quản lý sử dụng vào việc phạm tội dù chưa làm thủ tục sang tên theo quy định vẫn bị tịch thu."),
        ("bltths", "111", "106", "2015", "điểm a khoản 2", "điểm a khoản 2", ["2"],
         "Xử lý vật chứng là phương tiện dùng vào việc phạm tội đã mua bán thực tế nhưng chưa đăng ký sang tên: xác định thuộc quyền sở hữu của bị cáo để tịch thu nộp ngân sách nhà nước."),
    ],
}


def clean_line(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "")
    return re.sub(r"\s+", " ", s.replace("\xa0", " ")).strip()


def fix_cyr(s: str) -> str:
    return unicodedata.normalize("NFC", (s or "").translate(CYR_FIX))


def strip_page_footer_lines(page_text: str) -> list:
    lines = page_text.splitlines()
    while lines and re.match(r"^\s*\d{1,3}\s*$", lines[-1]):
        lines.pop()
    while lines and not lines[-1].strip():
        lines.pop()
    return [clean_line(l) for l in lines if clean_line(l)]


STANDALONE_HEADING_RE = re.compile(
    r"^(?:\d+\.\d+\.\s*(?:Tình\s+huống\s+án\s+lệ(?:\s+\d+)?|Giải\s+pháp\s+pháp\s+lý(?:\s+\d+)?)|"
    r"NHẬN\s+ĐỊNH\s+CỦA\s+TÒA\s+ÁN\s*:?|QUYẾT\s+ĐỊNH\s*:?|NỘI\s+DUNG\s+VỤ\s+ÁN\s*:?|NỘI\s+DUNG\s+ÁN\s+LỆ\s*:?|"
    r"Tình\s+huống\s+án\s+lệ(?:\s+\d+)?\s*:?|Giải\s+pháp\s+pháp\s+lý(?:\s+\d+)?\s*:?|Vì\s+các\s+lẽ\s+trên\s*[;:]?)$",
    re.I,
)

PARA_START_RE = re.compile(
    r"^(?:\[\d+\]|[-–•+*]\s|\d+[.)]\s|NHẬN\s+ĐỊNH\s+CỦA\s+TÒA\s+ÁN|QUYẾT\s+ĐỊNH\s*:?|"
    r"\d+\.\d+\.\s*(?:Tình\s+huống|Giải\s+pháp)|Tình\s+huống\s+án\s+lệ|Giải\s+pháp\s+pháp\s+lý|Vì\s+các\s+lẽ\s+trên)",
    re.I,
)


def join_wrapped_lines(lines: list) -> list:
    out = []
    cur = ""
    cur_is_heading = False
    for ln in lines:
        if not ln:
            continue
        ln_is_heading = bool(STANDALONE_HEADING_RE.match(ln))
        ln_starts_para = ln_is_heading or bool(PARA_START_RE.match(ln))
        if not cur:
            cur = ln
            cur_is_heading = ln_is_heading
        elif cur_is_heading or ln_starts_para:
            out.append(cur)
            cur = ln
            cur_is_heading = ln_is_heading
        elif cur.endswith((".", "?", "!", ":", ";", "”", '"')) and len(cur) > 25 and (
            ln[0].isupper() or ln[0] in '“"([-' or re.match(r"^\[\d+\]", ln)
        ):
            out.append(cur)
            cur = ln
            cur_is_heading = False
        else:
            if cur.endswith("-") and not cur.endswith(" -") and not re.search(r"(?:\d|QĐ|NQ|BLHS|NĐ|TT)-\s*$", cur, re.I):
                cur = cur + ln
            else:
                cur = cur + " " + ln
    if cur:
        out.append(cur)
    return out


def classify_field(title: str, provisions: list, case_src: str) -> str:
    txt = (title + " " + " ".join(provisions) + " " + case_src).lower()
    src_l = case_src.lower()
    if any(k in src_l for k in ("hs-gđt", "hspt", "hsst", "/hs-")) or any(
        k in txt for k in (
            "bộ luật hình sự", "tội “", 'tội "', "trách nhiệm hình sự",
            "giết người", "cướp ", "trộm cắp", "tham ô", "dâm ô",
            "bắt cóc", "mua bán người", "tố tụng hình sự",
        )
    ):
        return "Hình sự & Tố tụng hình sự"
    if any(k in src_l for k in ("/hc-gđt", "/hc-pt", "/hc-st", "gđt-hc")) or any(
        k in txt for k in ("tố tụng hành chính", "vụ án hành chính", "quyết định hành chính")
    ) or "hủy giấy chứng nhận" in title.lower():
        return "Hành chính"
    if any(k in src_l for k in ("/lđ-gđt", "/lđ-pt", "/lđ-st", "gđt-lđ")) or any(
        k in txt for k in ("bộ luật lao động", "hợp đồng lao động")
    ) or "thử việc" in title.lower() or "cán bộ công đoàn" in title.lower():
        return "Lao động"
    if any(k in src_l for k in ("/hngđ", "hôn nhân")) or any(
        k in title.lower() for k in ("ly hôn", "hôn nhân", "nuôi con", "cấp dưỡng", "cha cho con", "kết hôn", "vợ chồng", "vợ, chồng")
    ):
        return "Hôn nhân & Gia đình"
    if any(k in src_l for k in ("/kdtm-", "gđt-kdtm")) or any(
        k in txt for k in (
            "kinh doanh, thương mại", "trọng tài thương mại", "hợp đồng tín dụng",
            "bảo hiểm", "thư tín dụng", "góp vốn vào công ty", "cho thuê tài sản", "xổ số",
        )
    ):
        return "Kinh doanh - Thương mại"
    if any(
        k in title.lower() for k in (
            "quyền sử dụng đất", "nhà ở", "nhà đất", "chung cư", "mồ mả",
            "thu hồi đất", "đất nông nghiệp", "mua bán nhà", "thuê nhà", "đặt cọc",
        )
    ):
        return "Dân sự · Đất đai & Nhà ở"
    if any(k in title.lower() for k in ("thừa kế", "di chúc", "di sản")):
        return "Dân sự · Thừa kế"
    return "Dân sự & Tố tụng dân sự"


def clean_descriptive_title(num: int, full_toc: str) -> str:
    m_desc = re.sub(rf"^Án\s+lệ\s+số\s+0?{num}/\d{{4}}/AL\s*", "", full_toc, flags=re.I).strip()
    # Fix known minor OCR spacing artifacts in TOC
    m_desc = m_desc.replace("“G iết", "“Giết").replace("thờ i hiệu", "thời hiệu").replace("V ề ", "Về ")
    if m_desc:
        return m_desc[0].upper() + m_desc[1:]
    return full_toc


def extract_tapchi_article_lines(html_path: Path) -> list:
    raw = html_path.read_text("utf-8", errors="ignore")
    s_idx = raw.find('class="single-post"')
    e_idx = raw.find("<!-- End Single Post Content -->")
    sub = raw[s_idx:e_idx] if s_idx != -1 and e_idx != -1 else raw
    sub = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", sub, flags=re.I)
    sub = re.sub(r"</(p|div|li|tr|h[1-6]|br)\s*>", "\n", sub, flags=re.I)
    txt = html_lib.unescape(re.sub(r"<[^>]+>", " ", sub))
    lines = [clean_line(l) for l in txt.splitlines() if clean_line(l)]
    return lines


def parse_tapchi_clean_sections(lines: list) -> dict:
    """Extract clean decisionText, caseSource, keywords, case, holding from tapchitoaan.vn single-post lines."""
    block = "\n".join(lines)
    m_dec = re.search(
        r"(Được\s+Hội\s+đồng\s+Thẩm\s+phán[^\n]{15,350}?(?:Chánh\s+án\s+T[òo]a\s+án\s+nhân\s+dân\s+tối\s+cao|Chánh\s+án\s+TANDTC)[^\n]{0,30})",
        block, re.I,
    )
    m_src = re.search(r"Nguồn\s+án\s+lệ\s*:\s*\n?([^\n]{10,550})", block, re.I)
    m_kw = re.search(r"Từ\s+khóa\s+của\s+án\s+lệ\s*:\s*\n?([^\n]{5,260})", block, re.I)

    # Extract NỘI DUNG VỤ ÁN and NỘI DUNG ÁN LỆ strictly after "NỘI DUNG VỤ ÁN:"
    case_idx = next((i for i, l in enumerate(lines) if re.match(r"^NỘI\s+DUNG\s+VỤ\s+ÁN\s*:?$", l, re.I)), -1)
    hold_idx = next(
        (i for i, l in enumerate(lines) if i > max(case_idx, 0) and re.match(r"^NỘI\s+DUNG\s+ÁN\s+LỆ\s*:?$", l, re.I)),
        -1,
    )
    tc_case, tc_hold = [], []
    if case_idx != -1 and hold_idx != -1 and hold_idx > case_idx + 2:
        tc_case = lines[case_idx + 1 : hold_idx]
        # Stop tc_hold before trailing author/source notes ("HOÀI NGÂN", "Ảnh:", "Đoạn...")
        end_hold = len(lines)
        for j in range(hold_idx + 1, len(lines)):
            if re.match(r"^(?:Ảnh:|Tác giả:|Nguồn:|HOÀI NGÂN|[A-ZÀ-ỸĐ\s]{4,30}$)", lines[j]) and j > hold_idx + 1:
                if lines[j].startswith(("Ảnh:", "Nguồn:")) or (len(lines[j]) <= 24 and lines[j].isupper() and not re.match(r"^(?:QUYẾT ĐỊNH|NHẬN ĐỊNH)", lines[j])):
                    end_hold = j
                    break
        tc_hold = lines[hold_idx + 1 : end_hold]

    return {
        "decisionText": m_dec.group(1).strip() if m_dec else "",
        "caseSource": m_src.group(1).strip() if m_src else "",
        "keywords": m_kw.group(1).strip().rstrip(".") if m_kw else "",
        "case": tc_case,
        "holding": tc_hold,
    }


def extract_all_from_sources(scratch_dir: Path) -> list:
    import pdfplumber
    import pypdf

    # 1. TOC titles
    toc_raw = (scratch_dir / "toc_raw.txt").read_text("utf-8")
    lines_joined = re.sub(r"\s+", " ", toc_raw)
    chunk_re = re.compile(
        r"(?:^|\s)(\d{1,2})\s*[-–]\s*(Án\s+lệ\s+.*?)(\d{1,3}\s*-\s*\d{1,3})(?=\s+\d{1,2}\s*[-–]\s*Án\s+lệ|\s*$)",
        re.I,
    )
    toc_titles = {}
    for m in chunk_re.finditer(lines_joined):
        n = int(m.group(1))
        t = re.sub(r"\s+", " ", m.group(2)).strip().rstrip(";. ")
        t = t.replace("lỦ", "lý").replace("cố Ủ", "cố ý").replace("LỦ", "Lý").replace("kỦ", "ký").replace("Ủ ", "ý ").replace("202l", "2021")
        t = re.sub(r"Án\s+lệ\s+s\s*ố", "Án lệ số", t, flags=re.I)
        t = re.sub(r"^Án\s+lệ\s+76/", "Án lệ số 76/", t, flags=re.I)
        t = re.sub(r"/Al\b", "/AL", t)
        t = re.sub(r"\b68/2023\s+về", "68/2023/AL về", t)
        t = re.sub(r"\b27/AL/2019\b", "27/2019/AL", t)
        t = re.sub(r"\bs\s+ố\b", "số", t)
        t = re.sub(r"\bs\s+ự\b", "sự", t)
        t = re.sub(r"\bhi\s+ệu\b", "hiệu", t)
        t = re.sub(r"\bV\s+ề\b", "về", t)
        t = re.sub(r"\bdi\s+s\s+ản\b", "di sản", t)
        t = re.sub(r"\bquy\s+ền\b", "quyền", t)
        t = re.sub(r"\bnưóc\b", "nước", t)
        t = re.sub(r"\btrưóc\b", "trước", t)
        t = re.sub(r"\bVỌ’\b", "vợ", t)
        toc_titles[n] = clean_line(t)

    # 2. Tapchitoaan clean HTML data (35 AL)
    tapchi_data = {}
    tdir = scratch_dir / "tapchi_html"
    if tdir.exists():
        for p in sorted(tdir.glob("al_*.html")):
            n = int(p.stem.split("_")[1])
            tapchi_data[n] = parse_tapchi_clean_sections(extract_tapchi_article_lines(p))

    # 3. Official metadata from toan_van_90_an_le.pdf + qd162_2026_al.pdf
    tv_reader = pypdf.PdfReader(str(scratch_dir / "toan_van_90_an_le.pdf"))
    tv_pages = [fix_cyr(tv_reader.pages[i].extract_text() or "") for i in range(8, len(tv_reader.pages))]
    tv_full = "\n".join(tv_pages)

    qd162_text = ""
    qd162_p = scratch_dir / "qd162_2026_al.pdf"
    if qd162_p.exists():
        qd162_text = "\n".join((p.extract_text() or "") for p in pypdf.PdfReader(str(qd162_p)).pages)

    meta_by_n = {}
    for n in range(1, 91):
        tc = tapchi_data.get(n, {})
        cur = {
            "decisionText": tc.get("decisionText", ""),
            "caseSource": tc.get("caseSource", ""),
            "keywords": tc.get("keywords", ""),
        }
        if not (cur["decisionText"] and cur["caseSource"] and cur["keywords"]):
            m_al = re.search(
                rf"(?:Á\s*N\s+L\s*[ỆÊ]|Án\s+l\s*ệ)\s+s?\s*[ốó]?\s*0?{n}\s*/\s*(?:20\d{{2}}|AL)[\s\S]{{0,4200}}?(?=N[ỘO]I\s+DUNG\s+V[ỤU]\s+ÁN|N[ỘO]I\s+DUNG\s+ÁN\s+L[ỆÊ]|$)",
                tv_full, re.I,
            )
            if m_al:
                seg = re.sub(r"\s+", " ", m_al.group(0))
                if not cur["decisionText"]:
                    md = re.search(r"(Đư\s*ợ\s*c\s+H\s*ội\s+đ\s*[ồô]ng.{15,380}?Chánh\s+án\s+T[òo]a\s+án\s+nhân\s+dân\s+t[ốô]i\s+cao\.?)", seg, re.I)
                    if md:
                        cur["decisionText"] = clean_line(md.group(1))
                if not cur["caseSource"]:
                    ms = re.search(r"Ngu\s*[ồô]n\s+án\s+l\s*ệ\s*:\s*(.{10,800}?)(?=V\s*ị\s+trí|Khái\s+quát|Quy\s+định)", seg, re.I)
                    if ms:
                        cur["caseSource"] = clean_line(ms.group(1))
                if not cur["keywords"]:
                    mk = re.search(r"T\s*[ừù]\s+khóa\s+c\s*[ủu]a\s+án\s+l\s*ệ\s*:\s*(.{5,280}?)(?=N[ỘO]I\s+DUNG|$)", seg, re.I)
                    if mk:
                        cur["keywords"] = clean_line(mk.group(1)).rstrip(".")
        # Specific check for AL 5, 7, 11, 13, 26 where header had condensed text on outline page
        if not cur["caseSource"]:
            for page_idx_hint in (28, 42, 78, 95, 195):
                pass
            m_src_fb = re.search(
                rf"Án\s+lệ\s+s\s*ố\s+0?{n}/20\d{{2}}/AL[\s\S]{{0,1200}}?Nguồn\s+án\s+lệ\s*:\s*([\s\S]{{10,800}}?)(?=Vị\s+trí|Khái\s+quát|Quy\s+định)",
                tv_full, re.I,
            )
            if m_src_fb:
                cur["caseSource"] = clean_line(m_src_fb.group(1))

        if n >= 83 and qd162_text:
            m_seg = re.search(rf"ÁN\s*LỆ\s*S[ỐÓ]\s*{n}/2026[\s\S]{{0,2600}}?(?=NỘI\s*D[ƯU]NG\s*VỤ\s*ÁN)", qd162_text, re.I)
            if m_seg:
                seg = clean_line(m_seg.group(0))
                if not cur["caseSource"]:
                    ms = re.search(r"Nguồn\s+án\s+lệ\s*:\s*(.{10,550}?)(?=Vị\s+trí|Khái\s+quát|Quy\s+định)", seg, re.I)
                    if ms:
                        s_val = ms.group(1).strip()
                        for bad, good in (
                            ("tôi cao", "tối cao"), ("thâm phán", "thẩm phán"),
                            ("Thâm phán", "Thẩm phán"), ("Hội đông", "Hội đồng"), ("đông ", "đồng "),
                        ):
                            s_val = s_val.replace(bad, good)
                        cur["caseSource"] = s_val
                if not cur["keywords"]:
                    mk = re.search(r"T[ừù]\s+khóa\s+của\s+án\s+lệ\s*:\s*(.{5,280}?)$", seg, re.I)
                    if mk:
                        cur["keywords"] = mk.group(1).strip().rstrip(".")

        if not cur["caseSource"] and n in KNOWN_CASE_SOURCE_FALLBACK:
            cur["caseSource"] = KNOWN_CASE_SOURCE_FALLBACK[n]

        # Normalize batch decisionRef, dates, decisionText
        dec_txt = cur["decisionText"]
        dec_ref = ""
        dec_date = ""
        apply_date = ""
        for rng, (qd_num, qd_dt, eff_dt, tpl) in BATCH_DECISIONS.items():
            if n in rng:
                dec_ref = qd_num
                dec_date = qd_dt
                apply_date = eff_dt
                if not dec_txt or len(dec_txt) < 40 or "  " in dec_txt or "thô ng" in dec_txt or "đượ c" in dec_txt:
                    dec_txt = tpl
                break
        cur["decisionText"] = dec_txt
        cur["decisionRef"] = dec_ref
        cur["decisionDate"] = dec_date
        cur["applyDate"] = apply_date
        meta_by_n[n] = cur

    # 4. Full structured body from legalding_90.pdf + clean tapchi_html override where complete
    all_lines = []
    with pdfplumber.open(str(scratch_dir / "legalding_90.pdf")) as pdf:
        for pno in range(17, len(pdf.pages)):
            txt = pdf.pages[pno].extract_text(x_tolerance=2.5, y_tolerance=3) or ""
            all_lines.extend(strip_page_footer_lines(txt))

    blocks = {}
    cur_n = None
    cur_yr = None
    cur_lines = []
    hdr_re = re.compile(r"^ÁN\s+LỆ\s+SỐ\s+0?(\d{1,2})\s*/\s*(\d{4})\s*/\s*AL\b", re.I)
    for ln in all_lines:
        m = hdr_re.match(ln)
        if m:
            if cur_n is not None and cur_n not in blocks:
                blocks[cur_n] = (cur_yr, cur_lines)
            cur_n = int(m.group(1))
            cur_yr = m.group(2)
            cur_lines = [ln]
        elif cur_n is not None:
            cur_lines.append(ln)
    if cur_n is not None and cur_n not in blocks:
        blocks[cur_n] = (cur_yr, cur_lines)

    # AL 20 holding fallback from LegalDing post JSON
    al20_hold = []
    al20_post_path = scratch_dir / "legalding_posts" / "all_al_posts.json"
    if al20_post_path.exists():
        for p in json.loads(al20_post_path.read_text("utf-8")):
            if "20/2018/AL" in p["title"]["rendered"]:
                raw_h = p["content"]["rendered"]
                txt = re.sub(r"</(p|div|li|br|h[1-6])\s*>", "\n", raw_h, flags=re.I)
                txt = html_lib.unescape(re.sub(r"<[^>]+>", " ", txt))
                for ln in txt.splitlines():
                    cl = clean_line(ln)
                    if cl and not re.match(r"^Nội dung án lệ\s*:?$", cl, re.I):
                        al20_hold.append(cl)
                break

    sec1 = re.compile(r"^I+\.\s*Khái\s+quát\s+nội\s+dung", re.I)
    sec2 = re.compile(r"^II+\.\s*Quy\s+định\s+(?:của\s+)?pháp\s+luật", re.I)
    sec3 = re.compile(r"^III+\.\s*Nội\s+dung\s+vụ\s+án", re.I)
    sec4 = re.compile(r"^IV+\.\s*Nội\s+dung\s+án\s+lệ", re.I)

    records = []
    for n in range(1, 91):
        yr, raw_lines = blocks[n]
        sec = "overview"
        raw_secs = {"overview": [], "provisions": [], "case": [], "holding": []}
        for ln in raw_lines[1:]:
            if sec1.match(ln):
                sec = "overview"
                continue
            if sec2.match(ln):
                sec = "provisions"
                continue
            if sec3.match(ln):
                sec = "case"
                continue
            if sec4.match(ln):
                sec = "holding"
                continue
            raw_secs[sec].append(ln)

        secs = {k: join_wrapped_lines(v) for k, v in raw_secs.items()}
        if n == 20 and not secs["holding"] and al20_hold:
            secs["holding"] = al20_hold

        # Override case & holding from clean tapchitoaan.vn HTML when complete (eliminates minor OCR glitches e.g. AL 73..76)
        tc = tapchi_data.get(n)
        if tc and len(tc.get("case") or []) >= 6 and len(tc.get("holding") or []) >= 1:
            secs["case"] = tc["case"]
            secs["holding"] = tc["holding"]

        for k in secs:
            dedup = []
            for p in secs[k]:
                if dedup and dedup[-1] == p:
                    continue
                dedup.append(p)
            secs[k] = dedup

        full_toc = toc_titles.get(n, f"Án lệ số {n:02d}/{yr}/AL")
        desc_title = clean_descriptive_title(n, full_toc)
        meta = meta_by_n.get(n, {})
        field = classify_field(desc_title, secs["provisions"], meta.get("caseSource", ""))

        records.append({
            "num": n,
            "year": yr,
            "code": f"Án lệ {n:02d}/{yr}/AL",
            "officialCode": f"Án lệ số {n:02d}/{yr}/AL",
            "id": f"al-{n:02d}-{yr}",
            "title": desc_title,
            "field": field,
            "chapter": field,
            "decisionRef": meta.get("decisionRef", ""),
            "decisionDate": meta.get("decisionDate", ""),
            "applyDate": meta.get("applyDate", ""),
            "decisionText": meta.get("decisionText", ""),
            "caseSource": meta.get("caseSource", ""),
            "keywords": meta.get("keywords", ""),
            "overview": secs["overview"],
            "provisions": secs["provisions"],
            "case": secs["case"],
            "holding": secs["holding"],
        })
    return records


def load_law_dataset(path: Path) -> dict:
    arr = json.loads(path.read_text("utf-8").split("=", 1)[1].strip().rstrip(";"))
    return {a["id"]: a for a in arr}


def finalize_and_validate(records: list) -> list:
    blhs_map = load_law_dataset(BLHS_JS)
    bltths_map = load_law_dataset(BLTTHS_JS)
    law_maps = {"blhs": blhs_map, "bltths": bltths_map}

    enriched = []
    for rec in records:
        n = int(rec["num"])
        yr = str(rec["year"])
        item = dict(rec)
        item["num"] = str(n)
        item["docType"] = "an_le"
        item["docTypeLabel"] = "Án lệ TANDTC"
        item["issuingBody"] = "Hội đồng Thẩm phán TANDTC"
        item["badge"] = (
            f"QĐ {item['decisionRef']} · Áp dụng từ {item['applyDate']}"
            if item.get("decisionRef") and item.get("applyDate")
            else f"QĐ {item.get('decisionRef', 'TANDTC')}"
        )

        # Unified body array for SHA-256 verification (rehydrated lazily in app.js
        # from overview/provisions/case/holding to keep data/anle.js compact)
        body_paras = []
        body_paras.append("I. Khái quát nội dung của án lệ")
        body_paras.extend(item.get("overview") or [])
        body_paras.append("II. Quy định pháp luật liên quan đến án lệ")
        body_paras.extend(item.get("provisions") or [])
        body_paras.append("III. Nội dung vụ án")
        body_paras.extend(item.get("case") or [])
        body_paras.append("IV. Nội dung án lệ")
        body_paras.extend(item.get("holding") or [])
        item.pop("body", None)
        item.pop("bodySearch", None)

        # Build verified guidingLinks for Criminal/Procedural Án lệ
        glinks = []
        targets = set()
        raw_links = ANLE_CURATED_LINKS.get(n, [])
        if raw_links:
            hold_excerpt = " ".join((item.get("holding") or [])[:2])
            if len(hold_excerpt) > 620:
                hold_excerpt = hold_excerpt[:615].rsplit(" ", 1)[0] + "…"
            for tgt_code, art_id, cited_num, cited_ed, cited_cl, cl_2026, cl_nums, summary in raw_links:
                art_obj = law_maps[tgt_code].get(art_id)
                assert art_obj is not None, f"AL {n}: missing {tgt_code}:{art_id}"
                art_body_str = "\n".join(art_obj.get("body") or [])
                for cnum in cl_nums:
                    assert re.search(rf"(?:^|\n){re.escape(cnum)}\.\s", art_body_str), (
                        f"AL {n}: clause {cnum} not found in {tgt_code}:{art_id}"
                    )
                targets.add(tgt_code)
                glinks.append({
                    "targetCode": tgt_code,
                    "articleId": art_id,
                    "citedArticleNum": cited_num,
                    "citedEdition": cited_ed,
                    "citedClause": cited_cl,
                    "clause2026": cl_2026,
                    "clauseMatchNums": cl_nums,
                    "sourceRef": f"{item['officialCode']} — {item['title']}",
                    "sectionAnchor": "Mục IV",
                    "summary": summary,
                    "excerpt": hold_excerpt,
                })

        item["targetCodes"] = sorted(targets)
        item["guidingLinks"] = glinks
        item["contentSha256"] = hashlib.sha256(
            json.dumps(body_paras, ensure_ascii=False).encode("utf-8")
        ).hexdigest()

        # Precompute fast accent-stripped search string (bodySearch omitted on disk;
        # app.js rebuilds item.body & _extraSearch on load for fast full-text search)
        sk_parts = [
            f"an le {n}", f"an le so {n}", item["code"], item["officialCode"],
            item["title"], item["field"], item.get("decisionRef", ""),
            item.get("keywords", ""), item.get("caseSource", ""),
        ]
        item["searchKey"] = norm_viet(" ".join(sk_parts)).lower()
        enriched.append(item)

    return enriched


def write_data_anle_js(items: list) -> int:
    payload = "window.LUAT_DATA_ANLE = " + json.dumps(items, ensure_ascii=False, separators=(",", ":")) + ";\n"
    DATA_ANLE_JS.write_text(payload, encoding="utf-8")
    return DATA_ANLE_JS.stat().st_size


def main():
    ap = argparse.ArgumentParser(description="Integrate all 90 official Án lệ into data/anle.js")
    ap.add_argument("--relink-only", action="store_true", help="Recompute links & validation from existing data/anle.js")
    ap.add_argument("--scratch-dir", default=str(DEFAULT_SCRATCH))
    args = ap.parse_args()

    if args.relink_only and DATA_ANLE_JS.exists():
        raw_items = json.loads(DATA_ANLE_JS.read_text("utf-8").split("=", 1)[1].strip().rstrip(";"))
    else:
        raw_items = extract_all_from_sources(Path(args.scratch_dir))

    enriched = finalize_and_validate(raw_items)
    size_bytes = write_data_anle_js(enriched)

    # Validation report
    assert len(enriched) == 90, f"Expected 90 Án lệ, got {len(enriched)}"
    empty_secs = [
        r["num"] for r in enriched
        if not r["overview"] or not r["provisions"] or not r["case"] or not r["holding"]
    ]
    assert not empty_secs, f"Empty sections in AL: {empty_secs}"
    missing_meta = [
        r["num"] for r in enriched
        if not r["decisionRef"] or not r["decisionText"] or not r["caseSource"]
    ]
    print(f"Wrote {DATA_ANLE_JS} ({size_bytes:,} bytes, {len(enriched)} Án lệ)")
    print(f"Missing decisionRef/Text/caseSource: {missing_meta}")
    linked = [r for r in enriched if r["guidingLinks"]]
    tot_links = sum(len(r["guidingLinks"]) for r in enriched)
    blhs_arts = len({gl["articleId"] for r in enriched for gl in r["guidingLinks"] if gl["targetCode"] == "blhs"})
    bltths_arts = len({gl["articleId"] for r in enriched for gl in r["guidingLinks"] if gl["targetCode"] == "bltths"})
    print(f"Linked Án lệ: {len(linked)} | Total guidingLinks: {tot_links} (BLHS articles={blhs_arts}, BLTTHS articles={bltths_arts})")
    print("Fields:", dict(Counter(r["field"] for r in enriched)))


if __name__ == "__main__":
    main()


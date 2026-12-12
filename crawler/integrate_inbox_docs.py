"""Integrate the 28 new legal guidance documents extracted from crawler/inbox.

Outputs:
  - crawler/approved/<id>.json (one approved JSON per new document)
  - crawler/state_seen.json (SHA-256 hashes of all 25 inbox files recorded)
  - data/docs.js (merged cleanly from 27 -> 55 documents)
  - updates/delta-2026.12.6.json (signed OTA delta pack for the 28 new docs)
  - updates/manifest.json (updated pack entry + manifest metadata)
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CRAWLER_DIR = ROOT / "crawler"
INBOX_DIR = CRAWLER_DIR / "inbox"
APPROVED_DIR = CRAWLER_DIR / "approved"
STATE_SEEN_PATH = CRAWLER_DIR / "state_seen.json"
DOCS_JS_PATH = ROOT / "data" / "docs.js"
UPDATES_DIR = ROOT / "updates"
MANIFEST_PATH = UPDATES_DIR / "manifest.json"
CLEAN_DIR = Path(
    r"C:\Users\Admin\.gemini\antigravity\brain\cf255172-a355-45e7-902a-e939881e19e5\scratch\clean_texts"
)

sys.path.insert(0, str(CRAWLER_DIR))
from citation_extractor import CONFIG_PATH, LAW_EDITION_LABELS, parse_legal_document  # noqa: E402
from import_local import merge_into_docs_js  # noqa: E402

PACK_VERSION = "2026.12.6"

DOC_SPECS = [
    {
        "slug": "nq-01-2016",
        "id": "nq-01-2016-nq-hdtp",
        "code": "NQ 01/2016/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2016-06-30",
        "effectiveDate": "2016-08-01",
        "title": "Nghị quyết 01/2016/NQ-HĐTP hướng dẫn áp dụng một số quy định tại khoản 3 Điều 7 Bộ luật Hình sự số 100/2015/QH13",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-01-2016",
    },
    {
        "slug": "nq-01-2018",
        "id": "nq-01-2018-nq-hdtp",
        "code": "NQ 01/2018/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2018-04-24",
        "effectiveDate": "2018-06-09",
        "title": "Nghị quyết 01/2018/NQ-HĐTP hướng dẫn áp dụng Điều 66 và Điều 106 của Bộ luật Hình sự về tha tù trước thời hạn có điều kiện",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-01-2018",
    },
    {
        "slug": "nq-02-2018",
        "id": "nq-02-2018-nq-hdtp",
        "code": "NQ 02/2018/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2018-05-15",
        "effectiveDate": "2018-07-01",
        "title": "Nghị quyết 02/2018/NQ-HĐTP hướng dẫn áp dụng Điều 65 của Bộ luật Hình sự về án treo",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-02-2018",
    },
    {
        "slug": "nq-05-2018",
        "id": "nq-05-2018-nq-hdtp",
        "code": "NQ 05/2018/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2018-11-05",
        "effectiveDate": "2018-12-01",
        "title": "Nghị quyết 05/2018/NQ-HĐTP hướng dẫn áp dụng Điều 234 và Điều 244 của Bộ luật Hình sự (động vật hoang dã, nguy cấp, quý, hiếm)",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-05-2018",
    },
    {
        "slug": "nq-02-2019",
        "id": "nq-02-2019-nq-hdtp",
        "code": "NQ 02/2019/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2019-01-11",
        "effectiveDate": "2019-03-15",
        "title": "Nghị quyết 02/2019/NQ-HĐTP hướng dẫn áp dụng Điều 150 về tội mua bán người và Điều 151 về tội mua bán người dưới 16 tuổi của Bộ luật Hình sự",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-02-2019",
    },
    {
        "slug": "nq-03-2019",
        "id": "nq-03-2019-nq-hdtp",
        "code": "NQ 03/2019/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2019-05-24",
        "effectiveDate": "2019-07-07",
        "title": "Nghị quyết 03/2019/NQ-HĐTP hướng dẫn áp dụng Điều 324 của Bộ luật Hình sự về tội rửa tiền",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-03-2019",
    },
    {
        "slug": "nq-05-2019",
        "id": "nq-05-2019-nq-hdtp",
        "code": "NQ 05/2019/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2019-08-15",
        "effectiveDate": "2019-09-01",
        "title": "Nghị quyết 05/2019/NQ-HĐTP hướng dẫn áp dụng Điều 214 (gian lận BHXH, BHTN), Điều 215 (gian lận BHYT) và Điều 216 (trốn đóng BHXH, BHYT, BHTN) của Bộ luật Hình sự",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-05-2019",
    },
    {
        "slug": "nq-06-2019",
        "id": "nq-06-2019-nq-hdtp",
        "code": "NQ 06/2019/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2019-10-01",
        "effectiveDate": "2019-11-05",
        "title": "Nghị quyết 06/2019/NQ-HĐTP hướng dẫn áp dụng các điều 141, 142, 143, 144, 145, 146, 147 Bộ luật Hình sự và việc xét xử vụ án xâm hại tình dục người dưới 18 tuổi",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-06-2019",
    },
    {
        "slug": "nq-07-2019",
        "id": "nq-07-2019-nq-hdtp",
        "code": "NQ 07/2019/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2019-10-25",
        "effectiveDate": "2019-12-01",
        "title": "Nghị quyết 07/2019/NQ-HĐTP hướng dẫn áp dụng một số quy định tại Điều 299 về tội khủng bố và Điều 300 về tội tài trợ khủng bố của Bộ luật Hình sự",
        "sourceUrl": "local://Tổng hợp NQ HĐTP 1986-2019.pdf#nq-07-2019",
    },
    {
        "slug": "nq-03-2020",
        "id": "nq-03-2020-nq-hdtp",
        "code": "NQ 03/2020/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2020-12-30",
        "effectiveDate": "2021-02-15",
        "title": "Nghị quyết 03/2020/NQ-HĐTP hướng dẫn áp dụng một số quy định của Bộ luật Hình sự trong xét xử tội phạm tham nhũng và tội phạm khác về chức vụ",
        "sourceUrl": "local://NQ03_HDTP_1611052239261.pdf",
    },
    {
        "slug": "nq-03-2022",
        "id": "nq-03-2022-nq-hdtp",
        "code": "NQ 03/2022/NQ-HĐTP",
        "docType": "nq_hdtp",
        "docTypeLabel": "Nghị quyết HĐTP TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2022-09-09",
        "effectiveDate": "2022-11-01",
        "title": "Nghị quyết 03/2022/NQ-HĐTP hướng dẫn áp dụng một số quy định tại Điều 304, Điều 305, Điều 306, Điều 307 và Điều 308 của Bộ luật Hình sự",
        "sourceUrl": "local://Nghị quyết 03_2022_NQ-HĐTP về việc hướng dẫn áp dụng một số quy định tại Điều 304, Điều 305, Điều 306, Điều 307 và Điều 308 của Bộ luật Hình sự.pdf",
    },
    {
        "slug": "ttlt-01-2025",
        "id": "ttlt-01-2025-ttlt-bca-bqp-btp-bnn-ptnt-btc-vksndtc-tandtc",
        "code": "TTLT 01/2025/TTLT-BCA-BQP-BTP-BNN&PTNT-BTC-VKSNDTC-TANDTC",
        "docType": "thong_tu_lt",
        "docTypeLabel": "Thông tư liên tịch",
        "category": "nghi_quyet",
        "issuingBody": "Liên ngành BCA – BQP – BTP – BNN&PTNT – BTC – VKSNDTC – TANDTC",
        "issuedDate": "2025-01-15",
        "effectiveDate": "2025-03-01",
        "title": "Thông tư liên tịch 01/2025 quy định quan hệ phối hợp trong hoạt động giám định tư pháp trong tố tụng hình sự",
        "sourceUrl": "local://thong-tu-lien-tich-01-2025.pdf",
    },
    {
        "slug": "tt-22-2019",
        "id": "tt-22-2019-tt-byt",
        "code": "TT 22/2019/TT-BYT",
        "docType": "thong_tu",
        "docTypeLabel": "Thông tư Bộ Y tế",
        "category": "nghi_quyet",
        "issuingBody": "Bộ Y tế",
        "issuedDate": "2019-08-28",
        "effectiveDate": "2019-11-01",
        "title": "Thông tư 22/2019/TT-BYT quy định tỷ lệ phần trăm tổn thương cơ thể sử dụng trong giám định pháp y, giám định pháp y tâm thần (Điều 1–7)",
        "forcedTargets": ["blhs", "bltths"],
        "sourceUrl": "local://Thông tư 22 Giám định TT.pdf",
    },
    {
        "slug": "hd-2010-2021",
        "id": "hdln-2010-hdln",
        "code": "HDLN 2010/HDLN",
        "docType": "cong_van_hd",
        "docTypeLabel": "Hướng dẫn liên ngành",
        "category": "nghi_quyet",
        "issuingBody": "Cơ quan CSĐT Bộ Công an (C01) – Vụ 4 Viện kiểm sát nhân dân tối cao",
        "issuedDate": "2021-05-18",
        "effectiveDate": "2021-05-18",
        "title": "Hướng dẫn liên ngành 2010/HDLN V/v giải đáp vướng mắc trong quá trình giải quyết các vụ án, vụ việc tạm đình chỉ, vụ việc tạm dừng giải quyết",
        "sourceUrl": "local://Hướng dẫn 2010 về VAVV tạm đình chỉ.pdf",
    },
    {
        "slug": "hd-14-2022",
        "id": "hdln-14-hdln-bca-vksndtc",
        "code": "HDLN 14/HDLN-BCA-VKSNDTC",
        "docType": "cong_van_hd",
        "docTypeLabel": "Hướng dẫn liên ngành",
        "category": "nghi_quyet",
        "issuingBody": "Bộ Công an – Viện kiểm sát nhân dân tối cao",
        "issuedDate": "2022-07-20",
        "effectiveDate": "2022-07-20",
        "title": "Hướng dẫn liên ngành 14/HDLN-BCA-VKSNDTC công tác phối hợp tiếp nhận, giải quyết tố giác, tin báo về tội phạm sử dụng mạng máy tính, mạng viễn thông, phương tiện điện tử",
        "sourceUrl": "local://Huong dan so 14.pdf",
    },
    {
        "slug": "hd-218-2024",
        "id": "hdln-218-hdln-vkstc-bca",
        "code": "HDLN 218/HDLN-VKSTC-BCA",
        "docType": "cong_van_hd",
        "docTypeLabel": "Hướng dẫn liên ngành",
        "category": "nghi_quyet",
        "issuingBody": "Viện kiểm sát nhân dân tối cao – Bộ Công an",
        "issuedDate": "2024-04-24",
        "effectiveDate": "2024-04-24",
        "title": "Hướng dẫn liên ngành 218/HDLN-VKSTC-BCA áp dụng quy định BLTTHS, BLHS trong phối hợp tiếp nhận, thụ lý xác minh nguồn tin tội phạm, kiến nghị khởi tố và điều tra án TTXH",
        "sourceUrl": "local://huong-dan-218-lien-nganh.pdf",
    },
    {
        "slug": "gd-01-2016",
        "id": "cv-01-gd-tandtc",
        "code": "CV 01/GĐ-TANDTC",
        "docType": "cong_van_hd",
        "docTypeLabel": "Giải đáp nghiệp vụ TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Tòa án nhân dân tối cao",
        "issuedDate": "2016-07-25",
        "effectiveDate": "2016-07-25",
        "title": "Giải đáp 01/GĐ-TANDTC V/v giải đáp một số vấn đề về hình sự, tố tụng hình sự và dân sự",
        "sourceUrl": "local://TỔNG HỢP HƯỚNG DẪN NGHIỆP VỤ CỦA TANDTC_1999 ĐẾN 2020.pdf#gd-01-2016",
    },
    {
        "slug": "gd-01-2017",
        "id": "cv-01-2017-gd-tandtc",
        "code": "CV 01/2017/GĐ-TANDTC",
        "docType": "cong_van_hd",
        "docTypeLabel": "Giải đáp nghiệp vụ TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Tòa án nhân dân tối cao",
        "issuedDate": "2017-04-07",
        "effectiveDate": "2017-04-07",
        "title": "Giải đáp 01/2017/GĐ-TANDTC một số vấn đề nghiệp vụ (Hình sự, Tố tụng hình sự, Thi hành án hình sự)",
        "sourceUrl": "local://TỔNG HỢP HƯỚNG DẪN NGHIỆP VỤ CỦA TANDTC_1999 ĐẾN 2020.pdf#gd-01-2017",
    },
    {
        "slug": "cv-5024-2018",
        "id": "cv-5024-vkstc-v14",
        "code": "CV 5024/VKSTC-V14",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn giải đáp VKSNDTC",
        "category": "nghi_quyet",
        "issuingBody": "Viện kiểm sát nhân dân tối cao (Vụ 14)",
        "issuedDate": "2018-11-19",
        "effectiveDate": "2018-11-19",
        "title": "Công văn 5024/VKSTC-V14 V/v giải đáp vướng mắc liên quan đến quy định của BLTTHS và nghiệp vụ THQCT, kiểm sát việc giải quyết VAHS trong ngành KSND",
        "sourceUrl": "local://5024 VKSTC giải đáp pdf.pdf",
    },
    {
        "slug": "cv-5887-2019",
        "id": "cv-5887-vkstc-v14",
        "code": "CV 5887/VKSTC-V14",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn giải đáp VKSNDTC",
        "category": "nghi_quyet",
        "issuingBody": "Viện kiểm sát nhân dân tối cao (Vụ 14)",
        "issuedDate": "2019-12-05",
        "effectiveDate": "2019-12-05",
        "title": "Công văn 5887/VKSTC-V14 V/v giải đáp một số khó khăn, vướng mắc liên quan đến quy định của BLHS, BLTTHS năm 2015 và thi hành án hình sự",
        "sourceUrl": "local://CV 5887 VKSTC giải đáp pdf.pdf",
    },
    {
        "slug": "cv-5442-2020",
        "id": "cv-5442-vkstc-v14",
        "code": "CV 5442/VKSTC-V14",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn giải đáp VKSNDTC",
        "category": "nghi_quyet",
        "issuingBody": "Viện kiểm sát nhân dân tối cao (Vụ 14)",
        "issuedDate": "2020-11-30",
        "effectiveDate": "2020-11-30",
        "title": "Công văn 5442/VKSTC-V14 V/v giải đáp một số khó khăn, vướng mắc liên quan đến quy định của BLHS, BLTTHS năm 2015 và thi hành án hình sự",
        "sourceUrl": "local://CV 5442 ngày 30.11.2020 của Viện KSNDTC.pdf",
    },
    {
        "slug": "cv-2160-2023",
        "id": "cv-2160-vkstc-v14",
        "code": "CV 2160/VKSTC-V14",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn giải đáp VKSNDTC",
        "category": "nghi_quyet",
        "issuingBody": "Viện kiểm sát nhân dân tối cao (Vụ 14)",
        "issuedDate": "2023-06-05",
        "effectiveDate": "2023-06-05",
        "title": "Công văn 2160/VKSTC-V14 V/v giải đáp một số khó khăn, vướng mắc liên quan đến quy định của BLHS, BLTTHS, THTG và THAHS",
        "sourceUrl": "local://CV 2160 ngày 5.62.023 của VKSND tối cao hướng dẫn một số vướng mắc khi áp dụng BLHS.pdf",
    },
    {
        "slug": "cv-3671-2023",
        "id": "cv-3671-vkstc-v7",
        "code": "CV 3671/VKSTC-V7",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn giải đáp VKSNDTC",
        "category": "nghi_quyet",
        "issuingBody": "Viện kiểm sát nhân dân tối cao (Vụ 7)",
        "issuedDate": "2023-09-07",
        "effectiveDate": "2023-09-07",
        "title": "Công văn 3671/VKSTC-V7 V/v giải đáp, hướng dẫn một số khó khăn, vướng mắc gặp phải trong quá trình áp dụng pháp luật",
        "sourceUrl": "local://cv-3671-v7.pdf",
    },
    {
        "slug": "cv-4962-2023",
        "id": "cv-4962-vkstc-v14",
        "code": "CV 4962/VKSTC-V14",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn giải đáp VKSNDTC",
        "category": "nghi_quyet",
        "issuingBody": "Viện kiểm sát nhân dân tối cao (Vụ 14)",
        "issuedDate": "2023-11-15",
        "effectiveDate": "2023-11-15",
        "title": "Công văn 4962/VKSTC-V14 V/v giải đáp khó khăn, vướng mắc, kiến nghị, đề xuất của các đơn vị, VKS các cấp qua sơ kết 9 tháng năm 2023",
        "sourceUrl": "local://CV 4962 VKSTC pdf.pdf",
    },
    {
        "slug": "cv-163-2024",
        "id": "cv-163-tandtc-pc",
        "code": "CV 163/TANDTC-PC",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn hướng dẫn",
        "category": "nghi_quyet",
        "issuingBody": "Tòa án nhân dân tối cao",
        "issuedDate": "2024-09-10",
        "effectiveDate": "2024-09-10",
        "title": "Công văn 163/TANDTC-PC V/v giải đáp một số vướng mắc trong xét xử",
        "sourceUrl": "local://cv-163-tandtc-pc-2024-giai-dap-vuong-mac-xet-xu.pdf",
    },
    {
        "slug": "cv-01-2026",
        "id": "cv-01-tandtc-pc",
        "code": "CV 01/TANDTC-PC",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn hướng dẫn",
        "category": "nghi_quyet",
        "issuingBody": "Tòa án nhân dân tối cao",
        "issuedDate": "2026-01-05",
        "effectiveDate": "2026-01-05",
        "title": "Công văn 01/TANDTC-PC V/v hướng dẫn áp dụng một số quy định của Bộ luật Hình sự (Điều 51, 134, 190, 191, 304)",
        "sourceUrl": "local://CV số 01-TANDTC-PC ngày 05-01-2026.pdf",
    },
    {
        "slug": "cv-851-2026",
        "id": "cv-851-vkstc-v2",
        "code": "CV 851/VKSTC-V2",
        "docType": "cong_van_hd",
        "docTypeLabel": "Công văn giải đáp VKSNDTC",
        "category": "nghi_quyet",
        "issuingBody": "Viện kiểm sát nhân dân tối cao (Vụ 2)",
        "issuedDate": "2026-02-23",
        "effectiveDate": "2026-02-23",
        "title": "Công văn 851/VKSTC-V2 V/v giải đáp, hướng dẫn nghiệp vụ giải quyết các vụ án đánh bạc, tổ chức đánh bạc, gá bạc",
        "sourceUrl": "local://Cv 851 23-02-2026 hướng dẫn 321, 322.pdf",
    },
    {
        "slug": "gd-hdtp-01-04-2026",
        "id": "gd-hdtp-01-04-2026",
        "code": "Giải đáp HĐTP 01/04/2026",
        "docType": "cong_van_hd",
        "docTypeLabel": "Giải đáp nghiệp vụ TANDTC",
        "category": "nghi_quyet",
        "issuingBody": "Hội đồng Thẩm phán Tòa án nhân dân tối cao",
        "issuedDate": "2026-04-01",
        "effectiveDate": "2026-04-01",
        "title": "Giải đáp trực tuyến của Hội đồng Thẩm phán TANDTC tại Hội nghị ngày 01/4/2026 (Hình sự, Tố tụng hình sự, Thi hành án hình sự, Tư pháp người chưa thành niên)",
        "sourceUrl": "local://HĐ Thẩm phán giải đáp phần hình sự 30.03.2026.pdf",
    },
]

# Exact verified 2015 -> 2026 clause/point shifts checked against data/blhs.js, data/bltths.js & data/xlvphc.js
CLAUSE_2026_SHIFTS = {
    ("blhs", "55", "điểm g khoản 1"): ("điểm h khoản 1 (2015: điểm g khoản 1)", ["1"], ["h"]),
    ("blhs", "55", "điểm i khoản 1"): ("điểm k khoản 1 (2015: điểm i khoản 1)", ["1"], ["k"]),
    ("blhs", "68", "khoản 5"): ("khoản 4 (2015: khoản 5)", ["4"], []),
    ("blhs", "237", "khoản 5"): ("khoản 4 (2015: khoản 5)", ["4"], []),
    ("blhs", "295", "điểm đ khoản 3"): ("điểm d khoản 3 (2015: điểm đ khoản 3)", ["3"], ["d"]),
    ("blhs", "295", "điểm đ khoản 4"): ("điểm d khoản 4 (2015: điểm đ khoản 4)", ["4"], ["d"]),
    ("blhs", "132", "điểm b khoản 1"): ("khoản 1 (2015: điểm b khoản 1)", ["1"], []),
    ("blhs", "132", "điểm c khoản 2"): ("điểm h khoản 2 (2015: điểm e khoản 2 / NQ02 ghi nhầm điểm c)", ["2"], ["h"]),
    ("blhs", "132", "điểm e khoản 2"): ("điểm h khoản 2 (2015: điểm e khoản 2)", ["2"], ["h"]),
    ("blhs", "133", "điểm b khoản 1"): ("khoản 1 (2015: điểm b khoản 1)", ["1"], []),
    ("blhs", "133", "điểm g khoản 2"): ("điểm h khoản 2 (2015: điểm g khoản 2)", ["2"], ["h"]),
    ("blhs", "133", "điểm e khoản 2"): ("điểm g khoản 2 (2015: điểm e khoản 2)", ["2"], ["g"]),
    ("blhs", "298", "khoản 4"): ("Bãi bỏ khoản 4 cũ (đối chiếu Điều 298 BLHS 2026)", [], []),
    ("blhs", "14", "điểm C khoản 2"): ("khoản 3 (2015 gốc: điểm b, c khoản 2)", ["3"], []),
    ("blhs", "32", "khoản 3"): ("điểm d, đ khoản 2 (2015: khoản 3)", ["2"], ["d", "đ"]),
    ("bltths", "180", "điểm b khoản 5"): ("điểm a, c khoản 4 (2015: điểm b khoản 5)", ["4"], ["a", "c"]),
    ("bltths", "285", "điểm c khoản 2"): ("điểm b khoản 2 (2015: điểm c khoản 2)", ["2"], ["b"]),
    ("xlvphc", "12", "khoản 8a"): ("khoản 12 (Luật 2012 sđ 2020: khoản 8a)", ["12"], []),
}


def fold_vi(text: str) -> str:
    text = text.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn").lower()


def fmt_vn(iso: str) -> str:
    y, m, d = iso.split("-")
    return f"{d}/{m}/{y}"


def build_section_blocks(paragraphs: list) -> dict:
    """Group full paragraphs under each UI sectionAnchor using the exact app parser anchor rules."""
    blocks = {"Toàn văn": []}
    cur_roman = ""
    cur_anchor = "Toàn văn"
    in_statute = False
    expected_num = 1
    quote_depth = 0

    def rom_has_items(from_idx: int, exp_num: int) -> str:
        exp_rx = re.compile(rf"^{exp_num}\.\s+") if exp_num > 1 else None
        for k in range(from_idx + 1, len(paragraphs)):
            pr = paragraphs[k]
            if re.match(r"^([IVX]{1,4})\.\s+", pr) and len(pr) <= 130:
                return ""
            if re.match(r"^(?:1\.\s+|Câu(?:\s+hỏi)?\s+\d+\s*[.:])", pr, flags=re.I):
                return "one"
            if exp_rx and exp_rx.match(pr):
                return "cont"
        return ""

    for idx_p, p in enumerate(paragraphs):
        if re.match(r"^[AB]\.\s+[A-ZÀ-ỸĐ]", p) and p == p.upper() and len(p) <= 140:
            cur_roman = ""
            cur_anchor = "Toàn văn"
            expected_num = 1
            quote_depth = 0
        m_rom = re.match(r"^([IVX]{1,4})\.\s+(.+)$", p)
        rom_type = rom_has_items(idx_p, expected_num) if (m_rom and len(p) <= 140 and not re.match(r"^\d", m_rom.group(2))) else ""
        if m_rom and len(p) <= 140 and (not p.endswith(".") or rom_type) and not re.match(r"^\d", m_rom.group(2)):
            cur_roman = m_rom.group(1).upper()
            cur_anchor = f"Mục {cur_roman}"
            blocks.setdefault(cur_anchor, [])
            if rom_type == "one" or cur_roman == "I" or not rom_type:
                expected_num = 1
            quote_depth = 0
        m_cau = re.match(r"^(Câu(?:\s+hỏi)?\s+0*(\d+))\s*[.:]\s*(.*)$", p, flags=re.I)
        m_dec = re.match(r"^(\d+\.\d+)\.\s+(.*)$", p)
        m_sub = re.match(r"^(\d+)\.\s+(.*)$", p)
        m_head = re.match(r"^(Điều\s+\d+[a-z]?)\.\s*(.*)$", p)
        if m_head and (in_statute or re.match(r"^Điều\s+0?1\b", p)):
            in_statute = True
            cur_anchor = m_head.group(1)
            blocks.setdefault(cur_anchor, [])
            quote_depth = 0
        elif not in_statute and m_cau and quote_depth <= 0:
            cur_anchor = f"Câu {int(m_cau.group(2))}"
            blocks.setdefault(cur_anchor, [])
        elif not in_statute and m_dec and quote_depth <= 0 and int(m_dec.group(1).split(".")[0]) <= 120:
            cur_anchor = f"Mục {m_dec.group(1)}"
            blocks.setdefault(cur_anchor, [])
        elif not in_statute and m_sub and quote_depth <= 0 and 1 <= int(m_sub.group(1)) <= 120 and len(m_sub.group(2)) >= 4 and not p.startswith("“"):
            nv = int(m_sub.group(1))
            prev_line = blocks[cur_anchor][-1] if blocks.get(cur_anchor) else ""
            has_up = nv == 1 and expected_num > 2 and any(
                re.match(rf"^{expected_num}\.\s+", paragraphs[k])
                for k in range(idx_p + 1, min(len(paragraphs), idx_p + 20))
            )
            looks_ans = nv == 1 and expected_num > 2 and bool(re.match(r"^(?:trả\s+lời|giải\s+đáp)\s*:\s*$", prev_line, flags=re.I))
            if nv == expected_num or (nv == 1 and not has_up and not looks_ans):
                expected_num = nv + 1
                pref = f"{cur_roman}." if cur_roman else ""
                cur_anchor = f"Mục {pref}{m_sub.group(1)}"
                blocks.setdefault(cur_anchor, [])

        blocks.setdefault(cur_anchor, []).append(p)
        quote_depth = max(0, quote_depth + p.count("“") - p.count("”"))
        if p.endswith("?") or re.match(r"^Về nội dung này\b", p, flags=re.I):
            quote_depth = 0
    return blocks


def refine_links(slug: str, links: list, paras: list) -> list:
    blocks = build_section_blocks(paras)
    cleaned = []
    seen_keys = set()

    for gl in links:
        tc = gl["targetCode"]
        aid = str(gl["articleId"])
        anc = gl.get("sectionAnchor") or "Toàn văn"

        # Drop/remap stale BLHS-1999 Điều 48 quote in CV 5442 Mục 4.2 (old 48 was BLHS 2015 Đ.52 -> BLHS 2026 Đ.55)
        if slug == "cv-5442-2020" and tc == "blhs" and aid == "51" and str(gl.get("citedArticleNum")) == "48":
            continue
        # Drop TTLT 04/2018 Điều 31 misattributed to BLTTHS in CV 5442 Mục 16.2 / 7
        if slug == "cv-5442-2020" and tc == "bltths" and aid == "35" and str(gl.get("citedArticleNum")) == "31":
            continue
        # Drop BLTTHS 2003 Điều 176 misattributed to bltths:193 in NQ 01/2016
        if slug == "nq-01-2016" and tc == "bltths" and aid == "193" and str(gl.get("citedArticleNum")) == "176":
            continue
        # Drop stray "Điều 176" / "Điều 227" BLTTHS 2003 in gd-01-2017 if any remain
        if slug == "gd-01-2017" and tc == "blhs" and aid == "212" and str(gl.get("citedArticleNum")) == "227":
            continue

        # Fix C -> c capitalization in Điều 14
        if gl.get("clauseMatchPoints"):
            gl["clauseMatchPoints"] = [pt.lower() for pt in gl["clauseMatchPoints"]]

        # Apply verified 2015 -> 2026 clause shifts
        c_orig = gl.get("citedClause") or ""
        shift_key = (tc, aid, c_orig.strip())
        if shift_key not in CLAUSE_2026_SHIFTS:
            shift_key = (tc, aid, c_orig.strip().lower())
        if shift_key in CLAUSE_2026_SHIFTS:
            new_cl, new_nums, new_pts = CLAUSE_2026_SHIFTS[shift_key]
            gl["clause2026"] = new_cl
            gl["clauseMatchNums"] = list(new_nums)
            gl["clauseMatchPoints"] = list(new_pts)

        # Enrich excerpt with full section paragraphs (capped at 1600 chars)
        sec_paras = blocks.get(anc) or []
        if sec_paras:
            joined = "\n".join(sec_paras)
            gl["excerpt"] = (joined[:1597].rstrip() + "...") if len(joined) > 1600 else joined

        dedup_key = (
            tc,
            aid,
            anc,
            gl.get("citedEdition"),
            str(gl.get("citedArticleNum")),
            gl.get("citedClause") or "",
        )
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)
        cleaned.append(gl)

    # Curated domain links where statutory article numbers are implicit in prose
    if slug == "gd-hdtp-01-04-2026":
        sec_paras = blocks.get("Câu 2") or []
        excerpt = "\n".join(sec_paras)[:1600]
        key = ("blhs", "184", "Câu 2", "2015", "201", "")
        if key not in seen_keys:
            cleaned.insert(
                3,
                {
                    "targetCode": "blhs",
                    "articleId": "184",
                    "citedEdition": "2015",
                    "citedArticleNum": "201",
                    "mappedFromOld": True,
                    "sectionAnchor": "Câu 2",
                    "sourceRef": "Câu 2 — Xác định số tiền thu lợi bất chính trong tội Cho vay lãi nặng",
                    "relation": "huong_dan_luat_hien_hanh",
                    "summary": "Áp dụng cho Điều 201 BLHS 2015 (quy đổi tương ứng Điều 184 BLHS 2026) về xác định số tiền thu lợi bất chính khi cho vay lãi nặng.",
                    "excerpt": excerpt,
                },
            )
    elif slug == "tt-22-2019":
        tt_excerpt = "\n".join(blocks.get("Điều 1") or paras[6:10])[:1600]
        for tc, aid, old_num, anc, sref, summ in [
            ("blhs", "116", "134", "Điều 1", "Điều 1–4 — Căn cứ xác định tỷ lệ % TTCT đối với tội Cố ý gây thương tích",
             "Áp dụng bảng tỷ lệ % tổn thương cơ thể và phương pháp cộng tại TT 22/2019/TT-BYT để định tội, định khung Điều 134 BLHS 2015 (nay là Điều 116 BLHS 2026)."),
            ("blhs", "247", "260", "Điều 1", "Điều 1–4 — Giám định tỷ lệ % TTCT trong tai nạn giao thông đường bộ",
             "Áp dụng tỷ lệ % tổn thương cơ thể làm căn cứ xác định hậu quả Điều 260 BLHS 2015 (nay là Điều 247 BLHS 2026)."),
            ("bltths", "222", "205", "Điều 2", "Điều 2–3 — Nguyên tắc giám định tư pháp trên người hoặc hồ sơ",
             "Hướng dẫn chuyên môn phục vụ trưng cầu và thực hiện giám định tư pháp quy định tại Điều 205–206 BLTTHS 2015 (nay là Điều 222–223 BLTTHS 2026)."),
            ("bltths", "223", "206", "Điều 2", "Điều 2–3 — Giám định bắt buộc để xác định tỷ lệ tổn thương cơ thể",
             "Căn cứ nguyên tắc giám định tỷ lệ % TTCT phục vụ các trường hợp bắt buộc trưng cầu giám định tại Điều 206 BLTTHS 2015 (nay là Điều 223 BLTTHS 2026)."),
        ]:
            sec_txt = "\n".join(blocks.get(anc) or [])[:1600] or tt_excerpt
            cleaned.append({
                "targetCode": tc,
                "articleId": aid,
                "citedEdition": "2015",
                "citedArticleNum": old_num,
                "mappedFromOld": True,
                "sectionAnchor": anc,
                "sourceRef": sref,
                "relation": "huong_dan_luat_hien_hanh",
                "summary": summ,
                "excerpt": sec_txt,
            })

    return cleaned


def build_doc_object(spec: dict) -> dict:
    slug = spec["slug"]
    paras = json.loads((CLEAN_DIR / f"{slug}.json").read_text(encoding="utf-8"))["paragraphs"]
    forced = spec.get("forcedTargets")
    parsed = parse_legal_document(paras, filename=f"{slug}.json", forced_targets=forced)
    guiding_links = refine_links(slug, parsed["guidingLinks"], paras)

    target_codes = list(parsed["targetCodes"])
    if forced:
        for fc in forced:
            if fc not in target_codes:
                target_codes.append(fc)

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    target_editions = dict(parsed.get("targetLawEditions") or {})
    for tc in target_codes:
        target_editions.setdefault(tc, "2012_2025" if tc == "xlvphc" else "2015")

    ed_names = [LAW_EDITION_LABELS.get(c, {}).get(target_editions.get(c, "2015"), c.upper()) for c in target_codes]
    law_era = "current_2015"
    law_era_label = f"Áp dụng cho {', '.join(ed_names)} (đối chiếu Luật 2026)"

    linked_preview = []
    seen_lp = set()
    for gl in guiding_links[:16]:
        k = (gl["targetCode"], gl["articleId"])
        if k in seen_lp:
            continue
        seen_lp.add(k)
        cnum = gl.get("citedArticleNum")
        ced = gl.get("citedEdition") or "2015"
        aid = gl["articleId"]
        tc = gl["targetCode"]
        if str(aid).startswith("old_"):
            lbl = f"Đ.{cnum or aid.replace('old_','')} ({ced} · đã bãi bỏ)"
        elif cnum and str(cnum) != str(aid):
            lbl = f"Đ.{cnum} ({ced}) → Đ.{aid} ({tc.upper()} 2026)"
        elif cnum:
            lbl = f"Đ.{cnum} ({ced} · giữ số Đ.{aid})"
        else:
            lbl = f"Đ.{aid} ({tc.upper()})"
        linked_preview.append({
            "code": tc,
            "num": aid,
            "citedNum": cnum,
            "citedEdition": ced,
            "label": lbl,
        })

    eff_vn = fmt_vn(spec["effectiveDate"])
    uniq_arts = len({(g["targetCode"], g["articleId"]) for g in guiding_links})
    subtitle = (
        f"{spec['issuingBody']} · Hiệu lực từ {eff_vn} · {law_era_label} · "
        f"Liên kết {len(guiding_links)} nội dung hướng dẫn tới {uniq_arts} điều khoản"
    )
    meta_fold = fold_vi(f"{spec['code']} {spec['title']} {subtitle}")
    body_fold = fold_vi(" ".join(paras))
    link_fold = fold_vi(
        " ".join(f"{g.get('sourceRef','')} {g.get('summary','')} {g.get('citedClause','')}" for g in guiding_links)
    )

    return {
        "id": spec["id"],
        "code": spec["code"],
        "category": spec["category"],
        "docType": spec["docType"],
        "docTypeLabel": spec["docTypeLabel"],
        "issuingBody": spec["issuingBody"],
        "issuedDate": spec["issuedDate"],
        "effectiveDate": spec["effectiveDate"],
        "effectiveStatus": "active",
        "badge": f"Hiệu lực từ {eff_vn}",
        "title": spec["title"],
        "lawEra": law_era,
        "lawEraLabel": law_era_label,
        "targetLawEditions": target_editions,
        "subtitle": subtitle,
        "sourceUrl": spec["sourceUrl"],
        "targetCodes": target_codes,
        "guidingLinks": guiding_links,
        "linkedArticles": linked_preview,
        "tableRows": [],
        "body": paras,
        "searchKey": meta_fold,
        "bodySearch": f"{meta_fold} {link_fold} {body_fold}".strip(),
        "contentSha256": hashlib.sha256("\n".join(paras).encode("utf-8")).hexdigest(),
    }


def update_state_seen():
    state = json.loads(STATE_SEEN_PATH.read_text(encoding="utf-8"))
    hashes = state.setdefault("hashes", {})
    recorded = 0
    for f in sorted(INBOX_DIR.iterdir()):
        if not f.is_file() or f.name == ".gitkeep":
            continue
        h = hashlib.sha256(f.read_bytes()).hexdigest()
        hashes[f.name] = h
        recorded += 1
    state["lastRun"] = datetime.now(timezone.utc).isoformat()
    STATE_SEEN_PATH.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return recorded


def publish_ota(docs: list):
    delta_payload = {
        "packVersion": PACK_VERSION,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "documents": docs,
    }
    delta_path = UPDATES_DIR / f"delta-{PACK_VERSION}.json"
    delta_bytes = json.dumps(delta_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    delta_path.write_bytes(delta_bytes)
    delta_sha = hashlib.sha256(delta_bytes).hexdigest()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    packs = [p for p in manifest.get("packs", []) if p.get("version") != PACK_VERSION]
    packs.append({
        "version": PACK_VERSION,
        "url": f"./updates/delta-{PACK_VERSION}.json",
        "sha256": delta_sha,
        "sizeBytes": len(delta_bytes),
        "releasedAt": datetime.now(timezone.utc).isoformat(),
        "docCount": len(docs),
        "notes": (
            "Đợt cập nhật 28 văn bản hướng dẫn từ kho lưu trữ chuyên ngành: "
            "11 Nghị quyết HĐTP TANDTC (2016–2022), TTLT 01/2025 (Giám định tư pháp), "
            "TT 22/2019/TT-BYT (Tỷ lệ % TTCT), 03 Hướng dẫn liên ngành (2010/HDLN, 14/HDLN, 218/HDLN), "
            "03 Giải đáp TANDTC (01/GĐ-TANDTC, 01/2017/GĐ-TANDTC, Giải đáp HĐTP 01/4/2026) "
            "và 09 Công văn giải đáp VKSNDTC & TANDTC (5024, 5887, 5442, 2160, 3671, 4962, 163, 01/2026, 851)."
        ),
        "documents": [
            {
                "id": d["id"],
                "code": d["code"],
                "title": d["title"],
                "targetCodes": d["targetCodes"],
                "linkCount": len(d["guidingLinks"]),
            }
            for d in docs
        ],
    })
    manifest["version"] = PACK_VERSION
    manifest["generatedAt"] = datetime.now(timezone.utc).isoformat()
    manifest["packs"] = packs
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return delta_path, delta_sha, len(delta_bytes)


def main():
    APPROVED_DIR.mkdir(parents=True, exist_ok=True)
    new_docs = []
    for spec in DOC_SPECS:
        doc = build_doc_object(spec)
        (APPROVED_DIR / f"{doc['id']}.json").write_text(
            json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        new_docs.append(doc)
        print(
            f"[OK] {doc['id']:58s} | {len(doc['body']):3d}p | "
            f"links={len(doc['guidingLinks']):2d} | targets={doc['targetCodes']}"
        )

    total = merge_into_docs_js(new_docs, DOCS_JS_PATH)
    inbox_count = update_state_seen()
    delta_path, delta_sha, delta_size = publish_ota(new_docs)
    print(f"\nMerged {len(new_docs)} new docs into {DOCS_JS_PATH} (total = {total} docs).")
    print(f"Updated {STATE_SEEN_PATH} with {inbox_count} inbox SHA-256 hashes.")
    print(f"Published {delta_path} ({delta_size} bytes, sha256={delta_sha}).")


if __name__ == "__main__":
    main()

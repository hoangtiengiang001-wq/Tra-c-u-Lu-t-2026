(function () {
  'use strict';

  const CASE_STORAGE_KEY = 'tcl2026_case_folders';

  const SEVERITY_META = {
    it_nghiem_trong: {
      key: 'it_nghiem_trong',
      label: 'Ít nghiêm trọng',
      short: 'Ít NT',
      rule: 'Phạt tiền, CTKGG hoặc tù đến 03 năm',
      badgeClass: 'sev-low',
      investigateInit: '02 tháng',
      investigateExt: 'Gia hạn 1 lần ≤ 02 tháng (tối đa 04 tháng)',
      detainInit: '02 tháng',
      detainExt: 'Gia hạn 1 lần ≤ 01 tháng (tối đa 03 tháng)',
      invMonths: [2, 2],
      detMonths: [2, 1],
      prosecuteDays: [20, 10]
    },
    nghiem_trong: {
      key: 'nghiem_trong',
      label: 'Nghiêm trọng',
      short: 'Nghiêm trọng',
      rule: 'Tù trên 03 năm đến 07 năm',
      badgeClass: 'sev-med',
      investigateInit: '03 tháng',
      investigateExt: 'Gia hạn 2 lần: L1 ≤ 03 tháng, L2 ≤ 02 tháng (tối đa 08 tháng)',
      detainInit: '03 tháng',
      detainExt: 'Gia hạn 1 lần ≤ 02 tháng (tối đa 05 tháng)',
      invMonths: [3, 3, 2],
      detMonths: [3, 2],
      prosecuteDays: [20, 10]
    },
    rat_nghiem_trong: {
      key: 'rat_nghiem_trong',
      label: 'Rất nghiêm trọng',
      short: 'Rất NT',
      rule: 'Tù trên 07 năm đến 15 năm',
      badgeClass: 'sev-high',
      investigateInit: '04 tháng',
      investigateExt: 'Gia hạn 2 lần, mỗi lần ≤ 04 tháng (tối đa 12 tháng)',
      detainInit: '04 tháng',
      detainExt: 'Gia hạn 1 lần ≤ 03 tháng (tối đa 07 tháng)',
      invMonths: [4, 4, 4],
      detMonths: [4, 3],
      prosecuteDays: [30, 15]
    },
    dac_biet: {
      key: 'dac_biet',
      label: 'Đặc biệt nghiêm trọng',
      short: 'Đặc biệt NT',
      rule: 'Tù trên 15 năm đến 20 năm, chung thân hoặc tử hình',
      badgeClass: 'sev-crit',
      investigateInit: '04 tháng',
      investigateExt: 'Gia hạn 3 lần × 04 tháng (16 tháng); Viện trưởng VKSNDTC +04 tháng (tối đa 20 tháng)',
      detainInit: '04 tháng',
      detainExt: 'Gia hạn 2 lần × 04 tháng (12 tháng); Viện trưởng VKSNDTC +04 tháng (đặc biệt: đến hết ĐT)',
      invMonths: [4, 4, 4, 4, 4],
      detMonths: [4, 4, 4, 4],
      prosecuteDays: [30, 30]
    }
  };

  // Verbatim-verified procedural deadlines table (BLTTHS 50/2026/QH16 vs BLTTHS 101/2015/QH13)
  const PROCEDURAL_TIMELIMITS = [
    {
      stage: 'Giữ người trong trường hợp khẩn cấp',
      art2026: '121',
      art2015: '110',
      duration: '12 giờ (CQĐT lấy lời khai, ra QĐ tạm giữ/Lệnh bắt hoặc trả tự do) · 12 giờ (VKS xét phê chuẩn Lệnh bắt)',
      diff2026: 'Mới 2026: Điểm b K.1 bổ sung căn cứ xác định người phạm tội qua trích xuất dữ liệu điện tử; điểm a K.2 bổ sung ĐTV thuộc K.2 Đ.41 (Trưởng/Phó CA cấp xã).'
    },
    {
      stage: 'Tạm giữ & Gia hạn tạm giữ',
      art2026: '129',
      art2015: '118',
      duration: 'Ban đầu ≤ 03 ngày · Gia hạn L1 ≤ 03 ngày · L2 (đặc biệt) ≤ 03 ngày (Tổng tối đa 09 ngày). Gửi QĐ cho VKS trong 12 giờ (Đ.128); VKS phê chuẩn gia hạn trong 12 giờ.',
      diff2026: 'Giữ nguyên thời hạn tối đa 09 ngày. Trừ 1 ngày tạm giữ = 1 ngày tạm giam.'
    },
    {
      stage: 'Điều kiện áp dụng Tạm giam',
      art2026: '130',
      art2015: '119',
      duration: 'VKS phê chuẩn Lệnh tạm giam trong 03 ngày (K.5). ĐBNT & Rất NT: được tạm giam; Nghiêm trọng: thuộc 5 căn cứ điểm a–đ K.2; Ít NT: chỉ khi tiếp tục phạm tội hoặc bỏ trốn/truy nã.',
      diff2026: '⚡ Sửa quan trọng 2026: Bỏ mốc "phạt tù trên 02 năm" ở tội ít nghiêm trọng — mọi tội ít NT chỉ tạm giam khi tiếp tục phạm tội hoặc bỏ trốn bị bắt truy nã (K.3 Đ.130).'
    },
    {
      stage: 'Giải quyết tố giác, tin báo, kiến nghị khởi tố',
      art2026: '164',
      art2015: '147',
      duration: '20 ngày · Phức tạp kéo dài ≤ 02 tháng · Viện trưởng VKS gia hạn 1 lần ≤ 02 tháng (Tổng tối đa 04 tháng). Đề nghị gia hạn chậm nhất 05 ngày trước khi hết hạn.',
      diff2026: '⚡ Mới 2026: K.3 cho phép ra ngay QĐ khởi tố khi đã rõ dấu hiệu; điểm đ K.4 bổ sung hoạt động đối chất, nhận dạng, nhận biết giọng nói khi xác minh tin báo.'
    },
    {
      stage: 'Thời hạn điều tra vụ án hình sự',
      art2026: '189',
      art2015: '172',
      duration: 'Ít NT: 2+2=4 tháng · Nghiêm trọng: 3+3+2=8 tháng · Rất NT: 4+4+4=12 tháng · ĐBNT: 4+4+4+4=16 tháng (+Viện trưởng VKSNDTC 4 tháng = 20 tháng). Đề nghị gia hạn trước ≥ 10 ngày.',
      diff2026: 'Đổi thẩm quyền gia hạn sang VKSND khu vực (thay cấp huyện); bỏ CQĐT của VKSNDTC tại K.6 Đ.189.'
    },
    {
      stage: 'Thời hạn tạm giam để điều tra',
      art2026: '190',
      art2015: '173',
      duration: 'Ít NT: 2+1=3 tháng · Nghiêm trọng: 3+2=5 tháng · Rất NT: 4+3=7 tháng · ĐBNT: 4+4+4=12 tháng (+Viện trưởng VKSNDTC +4 tháng; đặc biệt: đến hết ĐT). Đề nghị gia hạn trước ≥ 10 ngày.',
      diff2026: 'Giữ nguyên khung thời hạn; thẩm quyền chuyển về VKSND khu vực / cấp tỉnh theo cơ cấu mới (K.3, K.4 Đ.190).'
    },
    {
      stage: 'Phục hồi điều tra · Điều tra bổ sung · Điều tra lại',
      art2026: '191',
      art2015: '174',
      duration: 'Phục hồi ĐT: Ít NT 2+1th; NT 2+2th; Rất NT 3+2th; ĐBNT 3+3th (đề nghị gia hạn trước 10 ngày). ĐTBS: VKS trả ≤ 02 tháng (tối đa 2 lần); Tòa trả ≤ 01 tháng (Thẩm phán 1 lần, HĐXX 1 lần). ĐT lại: như Đ.189.',
      diff2026: 'Giữ nguyên thời hạn (chuyển số điều 174 → 191).'
    },
    {
      stage: 'Thời hạn giám định bắt buộc',
      art2026: '225',
      art2015: '208',
      duration: '≤ 03 tháng: tâm thần (K.1 Đ.223) · ≤ 01 tháng: nguyên nhân chết người, ô nhiễm môi trường (K.3, K.6 Đ.223) · ≤ 09 ngày: tuổi, thương tích, ma túy, vũ khí, chất độc, tiền giả... (K.2, K.4, K.5 Đ.223).',
      diff2026: 'Giữ nguyên các mốc 03 tháng / 01 tháng / 09 ngày; áp dụng cả giám định bổ sung, giám định lại.'
    },
    {
      stage: 'Thời hạn quyết định việc truy tố (VKS)',
      art2026: '257',
      art2015: '240',
      duration: 'Ít NT & NT: 20 ngày (+ gia hạn ≤ 10 ngày) · Rất NT: 30 ngày (+15 ngày) · ĐBNT: 30 ngày (+30 ngày). Giao cáo trạng trong 03 ngày (phức tạp ≤ 10 ngày). Tạm giam không quá thời hạn truy tố (Đ.258).',
      diff2026: 'Bổ sung niêm yết bản cáo trạng theo K.3 Đ.260 tại K.2 Đ.257.'
    },
    {
      stage: 'Thời hạn chuẩn bị xét xử sơ thẩm',
      art2026: '294',
      art2015: '277',
      duration: 'Ít NT: 30 ngày (+15) · NT: 45 ngày (+15) · Rất NT: 02 tháng (+30 ngày) · ĐBNT: 03 tháng (+30 ngày). Mở phiên tòa trong 15 ngày (trở ngại khách quan ≤ 30 ngày).',
      diff2026: 'Bổ sung K.2: Trường hợp VKS ban hành cáo trạng mới thay thế thì thời hạn chuẩn bị XX tính lại từ ngày Tòa nhận hồ sơ kèm cáo trạng mới.'
    },
    {
      stage: 'Thủ tục rút gọn (Điều tra, Truy tố, Xét xử)',
      art2026: '467',
      art2015: '460',
      duration: 'Mục 1 (Rút gọn truyền thống, Đ.466–469): Tạm giữ ≤ 03 ngày · Điều tra & tạm giam ĐT ≤ 20 ngày · Truy tố & tạm giam TT ≤ 05 ngày · Chuẩn bị XXST ≤ 10 ngày (tạm giam ≤ 17 ngày).',
      diff2026: '⚡ Mới 2026 (Mục 2, Đ.473–478 — Tự nguyện nhận tội): Truy tố ≤ 10 ngày (Ít NT/NT) hoặc ≤ 15 ngày (Rất NT/ĐBNT); Chuẩn bị XXST ≤ 1/2 thời hạn K.1 Đ.294.'
    }
  ];

  let ctx = null;
  let crimeIndexCache = null;
  let penaltyState = {
    tab: 'crimes',
    query: '',
    severity: 'all',
    calcStage: 'investigate',
    calcSeverity: 'nghiem_trong',
    calcDate: ''
  };
  let caseFolders = [];
  let activeCaseId = null;
  let pendingAddArticle = null;

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function addDays(isoDate, days) {
    const parts = String(isoDate || todayIso()).split('-').map(Number);
    const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    dt.setDate(dt.getDate() + days);
    return dt;
  }

  function addMonths(isoDate, months) {
    const parts = String(isoDate || todayIso()).split('-').map(Number);
    const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    const origDay = dt.getDate();
    dt.setMonth(dt.getMonth() + months);
    if (dt.getDate() < origDay) {
      dt.setDate(0);
    }
    return dt;
  }

  function fmtDateVi(dt) {
    const d = String(dt.getDate()).padStart(2, '0');
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}/${dt.getFullYear()}`;
  }

  function dtToIso(dt) {
    const d = String(dt.getDate()).padStart(2, '0');
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    return `${dt.getFullYear()}-${m}-${d}`;
  }

  function parseBlhsClauses(lines) {
    if (!Array.isArray(lines) || !lines.length) return [];
    const clauses = [];
    let cur = null;
    lines.forEach((l) => {
      const m = String(l || '').match(/^(\d+)\.\s*(.*)/);
      if (m) {
        if (cur) clauses.push(cur);
        cur = { k: m[1], text: m[2] };
      } else if (cur) {
        cur.text += ' ' + l;
      } else {
        cur = { k: '1', text: String(l || '') };
      }
    });
    if (cur) clauses.push(cur);

    const out = [];
    clauses.forEach((cl) => {
      const low = cl.text.toLowerCase();
      if (/^(người phạm tội còn có thể|pháp nhân thương mại phạm tội|người chuẩn bị phạm tội|chuẩn bị phạm tội|trường hợp phạm tội chưa đạt)/.test(low)) {
        return;
      }
      const pm = low.match(/bị\s+phạt\s+(.+?)(?:\.(?:\s|$)|;|:|$)/);
      const seg = pm ? pm[1].trim() : '';
      if (!seg) return;

      let parsed = null;
      if (seg.includes('tử hình')) {
        parsed = { sev: 'dac_biet', score: 999, maxLabel: 'Tử hình', summary: seg };
      } else if (seg.includes('chung thân')) {
        parsed = { sev: 'dac_biet', score: 500, maxLabel: 'Tù chung thân', summary: seg };
      } else {
        let tuM = seg.match(/(?:phạt\s+)?tù\s+(?:từ\s+\d+\s+(?:tháng|năm)\s+đến\s+\d+\s+(?:tháng|năm)|đến\s+\d+\s+(?:tháng|năm))/);
        if (!tuM && seg.startsWith('tù ')) {
          tuM = seg.match(/tù\s+[^,;.]+/);
        }
        if (tuM) {
          const tuSeg = tuM[0];
          const yrs = [];
          let ym;
          const yRe = /(\d{1,2})\s+năm/g;
          while ((ym = yRe.exec(tuSeg)) !== null) yrs.push(parseInt(ym[1], 10));
          const mths = [];
          let mm;
          const mRe = /(\d{1,2})\s+tháng/g;
          while ((mm = mRe.exec(tuSeg)) !== null) mths.push(parseInt(mm[1], 10));
          if (yrs.length) {
            const mx = Math.max.apply(null, yrs);
            const sev = mx > 15 ? 'dac_biet' : mx > 7 ? 'rat_nghiem_trong' : mx > 3 ? 'nghiem_trong' : 'it_nghiem_trong';
            parsed = { sev, score: mx, maxLabel: `Tù đến ${mx} năm`, summary: seg };
          } else if (mths.length) {
            const mx = Math.max.apply(null, mths);
            parsed = { sev: 'it_nghiem_trong', score: Math.round((mx / 12) * 100) / 100, maxLabel: `Tù đến ${mx} tháng`, summary: seg };
          }
        } else if (seg.includes('cải tạo không giam giữ')) {
          parsed = { sev: 'it_nghiem_trong', score: 0.5, maxLabel: 'Cải tạo không giam giữ', summary: seg };
        } else if (seg.includes('phạt tiền') || seg.includes('tiền ') || seg.includes('cảnh cáo')) {
          parsed = { sev: 'it_nghiem_trong', score: 0.2, maxLabel: 'Phạt tiền / Cảnh cáo', summary: seg };
        }
      }
      if (parsed) {
        out.push({
          k: cl.k,
          sev: parsed.sev,
          score: parsed.score,
          maxLabel: parsed.maxLabel,
          summary: parsed.summary.length > 135 ? parsed.summary.slice(0, 132) + '…' : parsed.summary
        });
      }
    });
    return out;
  }

  function analyzeBlhsCrime(item) {
    if (!item) return null;
    if (item.status === 'abolished') {
      const oldClauses = parseBlhsClauses(item.oldBody || []);
      const oldMax = oldClauses.length ? oldClauses.reduce((a, b) => (b.score > a.score ? b : a)) : null;
      return {
        item,
        abolished: true,
        clauses2026: [],
        clauses2015: oldClauses,
        max2026: null,
        max2015: oldMax,
        changeDir: 'abolished',
        searchText: ctx.stripAccents(`${item.num || ''} ${item.oldNum || ''} ${item.title || ''} ${item.oldTitle || ''}`)
      };
    }
    const clauses2026 = parseBlhsClauses(item.body || []);
    const clauses2015 = item.status === 'added' ? [] : parseBlhsClauses(item.oldBody || item.body || []);
    if (!clauses2026.length) return null;

    const max2026 = clauses2026.reduce((a, b) => (b.score > a.score ? b : a));
    const max2015 = clauses2015.length ? clauses2015.reduce((a, b) => (b.score > a.score ? b : a)) : null;
    let changeDir = 'same';
    if (item.status === 'added') changeDir = 'added';
    else if (max2015 && max2026.score < max2015.score) changeDir = 'lighter';
    else if (max2015 && max2026.score > max2015.score) changeDir = 'heavier';

    return {
      item,
      abolished: false,
      clauses2026,
      clauses2015,
      max2026,
      max2015,
      changeDir,
      searchText: ctx.stripAccents(`${item.num || ''} ${item.oldNum || ''} ${item.title || ''} ${item.oldTitle || ''} ${item.chapter || ''}`)
    };
  }

  function buildCrimePenaltyIndex() {
    if (crimeIndexCache) return crimeIndexCache;
    const blhs = ctx.getDataset('blhs') || [];
    const list = [];
    blhs.forEach((a) => {
      if (a.status === 'abolished') return;
      const partLow = (a.part || '').toLowerCase();
      const titleLow = (a.title || '').toLowerCase();
      if (!partLow.includes('phần thứ hai') || !titleLow.startsWith('tội ')) return;
      const info = analyzeBlhsCrime(a);
      if (info) list.push(info);
    });
    crimeIndexCache = list;
    return list;
  }

  function getTransitionPenaltyInsight(item, actDate, stage) {
    if (!item) return '';
    const info = analyzeBlhsCrime(item);
    if (!info) return '';
    const esc = ctx.escapeHtml;
    const isBeforeEff = (actDate || '2026-12-10') < '2027-03-01';

    let verdictClass = 'trans-verdict-neutral';
    let verdictText = '';
    if (info.abolished) {
      verdictClass = 'trans-verdict-favorable';
      verdictText = '✅ BLHS 2026 BÃI BỎ TỘI DANH NÀY — Có lợi tuyệt đối, áp dụng ngay từ 03/12/2026 (không khởi tố / đình chỉ vụ án).';
    } else if (info.changeDir === 'added') {
      verdictClass = isBeforeEff ? 'trans-verdict-heavier' : 'trans-verdict-neutral';
      verdictText = isBeforeEff
        ? '⚠️ TỘI DANH BỔ SUNG MỚI NĂM 2026 — Không áp dụng hồi tố đối với hành vi thực hiện trước 00h00 ngày 01/3/2027 (trừ cấu thành tội danh khác theo BLHS 2015).'
        : '📌 Tội danh mới của BLHS 2026 — Áp dụng cho hành vi thực hiện từ 01/3/2027.';
    } else if (info.changeDir === 'lighter') {
      verdictClass = 'trans-verdict-favorable';
      const isDp = info.max2015 && info.max2015.score === 999 && info.max2026.score < 999;
      verdictText = isDp
        ? '⚡ BLHS 2026 BỎ HÌNH PHẠT TỬ HÌNH (chuyển thành Tù chung thân) — Có lợi rõ rệt, áp dụng NGAY từ 03/12/2026 theo khoản 11 Điều 1 NQ 54/2026/QH16.'
        : `✅ MỨC CAO NHẤT BLHS 2026 NHẸ HƠN (${info.max2015.maxLabel} → ${info.max2026.maxLabel}) — Cân nhắc áp dụng điều khoản có lợi của BLHS 2026 (lưu ý kiểm tra ngoại lệ khoản 8 Điều 1 NQ 54 nếu vụ án đang thụ lý).`;
    } else if (info.changeDir === 'heavier') {
      verdictClass = isBeforeEff ? 'trans-verdict-heavier' : 'trans-verdict-neutral';
      verdictText = isBeforeEff
        ? `⚠️ MỨC CAO NHẤT BLHS 2026 NẶNG HƠN (${info.max2015.maxLabel} → ${info.max2026.maxLabel}) — Hành vi trước 01/3/2027 KHÔNG áp dụng hồi tố khung nặng hơn; tiếp tục áp dụng BLHS 2015 (trừ khoản/tình tiết cụ thể nào của BLHS 2026 có lợi hơn).`
        : `📌 BLHS 2026 nâng mức hình phạt cao nhất (${info.max2015.maxLabel} → ${info.max2026.maxLabel}) — Áp dụng cho hành vi từ 01/3/2027.`;
    } else if (item.plRefs && item.plRefs.length) {
      verdictClass = 'trans-verdict-favorable';
      verdictText = `📎 Điều luật này có ${item.plRefs.length} mục tại Công văn 732/TANDTC-PC (Phụ lục I/II) hướng dẫn quy định có lợi — kiểm tra kỹ cấu thành/định lượng bên dưới.`;
    } else {
      verdictText = isBeforeEff
        ? 'ℹ️ Mức hình phạt cao nhất giữ nguyên giữa BLHS 2015 và BLHS 2026 — Đối chiếu từng khoản (định lượng, tình tiết tăng nặng/giảm nhẹ) để xác định điểm có lợi.'
        : '📌 Mức hình phạt cao nhất giữ nguyên — Áp dụng thống nhất BLHS 2026 cho hành vi từ 01/3/2027.';
    }

    const sevObj = info.max2026 ? SEVERITY_META[info.max2026.sev] : (info.max2015 ? SEVERITY_META[info.max2015.sev] : null);
    const plHtml = (item.plRefs && item.plRefs.length)
      ? `<div class="trans-pl-refs">${item.plRefs.map((p) => `<div class="trans-pl-chip"><strong>${esc(p.src)} (${esc(p.ref)}):</strong> ${esc((p.content || '').replace(/[*~]/g, '').slice(0, 190))}${(p.content || '').length > 190 ? '…' : ''}</div>`).join('')}</div>`
      : '';

    return `
      <div class="trans-compare-panel">
        <div class="trans-compare-grid">
          <div class="trans-compare-col">
            <span class="trans-compare-k">BLHS 2015 (135/VBHN)</span>
            <strong>${info.abolished ? `Điều ${esc(item.num)}` : (item.oldNum ? `Điều ${esc(item.oldNum)}` : 'Chưa quy định')}</strong>
            <span class="trans-compare-pen">${info.max2015 ? esc(info.max2015.maxLabel) : 'Không có'}</span>
          </div>
          <div class="trans-compare-arrow">→</div>
          <div class="trans-compare-col trans-compare-col-new">
            <span class="trans-compare-k">BLHS 2026 (36/2026/QH16)</span>
            <strong>${info.abolished ? 'Đã bãi bỏ' : esc(item.label || `Điều ${item.num}`)}</strong>
            <span class="trans-compare-pen">${info.max2026 ? esc(info.max2026.maxLabel) : 'Đã bãi bỏ'}${sevObj ? ` · ${esc(sevObj.short)}` : ''}</span>
          </div>
        </div>
        <div class="trans-verdict ${verdictClass}">${esc(verdictText)}</div>
        ${sevObj ? `<div class="trans-proc-hint">⏱ Thời hạn BLTTHS theo khung cao nhất (${esc(sevObj.label)}): Điều tra <strong>${esc(sevObj.investigateInit)}</strong> (${esc(sevObj.investigateExt)}) · Tạm giam <strong>${esc(sevObj.detainInit)}</strong>.</div>` : ''}
        ${plHtml}
      </div>
    `;
  }

  /* ==================== MODAL 1: PENALTY & PROCEDURAL TIME LIMITS ==================== */

  function openPenaltyLimitModal(initialTab) {
    if (initialTab) penaltyState.tab = initialTab;
    if (!penaltyState.calcDate) penaltyState.calcDate = todayIso();
    renderPenaltyModal();
    const modal = document.getElementById('penaltyLimitModal');
    if (modal) modal.hidden = false;
  }

  function renderPenaltyModal() {
    const body = document.getElementById('penaltyLimitModalBody');
    if (!body) return;
    const esc = ctx.escapeHtml;

    const tabsHtml = `
      <div class="inv-tabs" role="tablist">
        <button type="button" class="inv-tab${penaltyState.tab === 'crimes' ? ' is-active' : ''}" data-pen-tab="crimes">⚖️ Khung hình phạt BLHS (319 tội)</button>
        <button type="button" class="inv-tab${penaltyState.tab === 'limits' ? ' is-active' : ''}" data-pen-tab="limits">⏱ Thời hạn tố tụng &amp; Tính hạn</button>
      </div>
    `;

    if (penaltyState.tab === 'crimes') {
      const index = buildCrimePenaltyIndex();
      const qNorm = ctx.stripAccents((penaltyState.query || '').trim());
      const counts = {
        all: index.length,
        dac_biet: index.filter((x) => x.max2026.sev === 'dac_biet').length,
        rat_nghiem_trong: index.filter((x) => x.max2026.sev === 'rat_nghiem_trong').length,
        nghiem_trong: index.filter((x) => x.max2026.sev === 'nghiem_trong').length,
        it_nghiem_trong: index.filter((x) => x.max2026.sev === 'it_nghiem_trong').length,
        changed: index.filter((x) => x.changeDir === 'lighter' || x.changeDir === 'heavier').length
      };

      const filtered = index.filter((x) => {
        if (penaltyState.severity === 'changed') {
          if (x.changeDir !== 'lighter' && x.changeDir !== 'heavier') return false;
        } else if (penaltyState.severity !== 'all' && x.max2026.sev !== penaltyState.severity) {
          return false;
        }
        if (!qNorm) return true;
        const mNum = qNorm.match(/^(?:dieu\s*)?(\d+[a-z]?)$/);
        if (mNum) {
          const t = mNum[1];
          return String(x.item.num) === t || String(x.item.oldNum || '') === t || x.searchText.includes(qNorm);
        }
        return qNorm.split(/\s+/).every((tok) => x.searchText.includes(tok));
      });

      const shown = filtered.slice(0, 80);
      const cardsHtml = shown.length
        ? shown.map((x) => {
            const sev = SEVERITY_META[x.max2026.sev];
            const oldTag = x.item.oldNum ? `Cũ 2015: Đ.${x.item.oldNum}` : 'Mới 2026';
            let deltaHtml = '';
            if (x.changeDir === 'lighter') {
              deltaHtml = `<div class="pen-delta pen-delta-light">↓ Giảm mức cao nhất: ${esc(x.max2015.maxLabel)} (2015) → <strong>${esc(x.max2026.maxLabel)} (2026)</strong></div>`;
            } else if (x.changeDir === 'heavier') {
              deltaHtml = `<div class="pen-delta pen-delta-heavy">↑ Tăng mức cao nhất: ${esc(x.max2015.maxLabel)} (2015) → <strong>${esc(x.max2026.maxLabel)} (2026)</strong></div>`;
            }
            const clausesHtml = x.clauses2026.map((cl) => {
              const cs = SEVERITY_META[cl.sev];
              return `<span class="pen-clause-chip ${cs.badgeClass}" title="${esc(cl.summary)}">K.${esc(cl.k)}: ${esc(cl.maxLabel)}</span>`;
            }).join('');
            return `
              <div class="pen-crime-card">
                <div class="pen-crime-head">
                  <div>
                    <span class="pen-art-num">${esc(x.item.label)}</span>
                    <span class="pen-art-old">${esc(oldTag)}</span>
                    <span class="pen-sev-badge ${sev.badgeClass}">${esc(sev.label)}</span>
                  </div>
                  <span class="pen-max-lbl">${esc(x.max2026.maxLabel)}</span>
                </div>
                <div class="pen-crime-title">${esc(x.item.title)}</div>
                ${deltaHtml}
                <div class="pen-clauses-row">${clausesHtml}</div>
                <div class="pen-crime-foot">
                  <span class="pen-proc-mini">ĐT: ${esc(sev.investigateInit)} · TG: ${esc(sev.detainInit)}</span>
                  <div class="pen-crime-actions">
                    <button type="button" class="jump-art-btn" data-pen-open-art="${esc(x.item.id)}">Mở điều luật →</button>
                    <button type="button" class="tool-chip" data-pen-check-trans="${esc(x.item.num)}">⚖️ Hiệu lực</button>
                  </div>
                </div>
              </div>
            `;
          }).join('')
        : '<div class="empty-list-msg">Không tìm thấy tội danh nào phù hợp.</div>';

      const moreNotice = filtered.length > shown.length
        ? `<p class="pen-more-note">Đang hiển thị ${shown.length}/${filtered.length} tội danh — nhập tên tội hoặc số điều để thu hẹp nhanh.</p>`
        : '';

      body.innerHTML = `
        ${tabsHtml}
        <div class="pen-controls">
          <input type="search" id="penCrimeSearchInput" class="doc-table-filter" style="margin-bottom:8px;" value="${esc(penaltyState.query)}" placeholder="Tìm tội danh hoặc số điều 2026/2015 (VD: trộm cắp, ma túy, 173, 184)...">
          <div class="pen-filter-chips">
            <button type="button" class="scope-chip${penaltyState.severity === 'all' ? ' is-active' : ''}" data-pen-sev="all">Tất cả (${counts.all})</button>
            <button type="button" class="scope-chip${penaltyState.severity === 'dac_biet' ? ' is-active' : ''}" data-pen-sev="dac_biet">Đặc biệt NT (${counts.dac_biet})</button>
            <button type="button" class="scope-chip${penaltyState.severity === 'rat_nghiem_trong' ? ' is-active' : ''}" data-pen-sev="rat_nghiem_trong">Rất NT (${counts.rat_nghiem_trong})</button>
            <button type="button" class="scope-chip${penaltyState.severity === 'nghiem_trong' ? ' is-active' : ''}" data-pen-sev="nghiem_trong">Nghiêm trọng (${counts.nghiem_trong})</button>
            <button type="button" class="scope-chip${penaltyState.severity === 'it_nghiem_trong' ? ' is-active' : ''}" data-pen-sev="it_nghiem_trong">Ít NT (${counts.it_nghiem_trong})</button>
            <button type="button" class="scope-chip${penaltyState.severity === 'changed' ? ' is-active' : ''}" data-pen-sev="changed">⚡ Đổi khung 2015→2026 (${counts.changed})</button>
          </div>
        </div>
        <div class="pen-rule-bar">
          <strong>Điều 9 BLHS (Phân loại tội phạm):</strong> Ít NT (≤3 năm) · Nghiêm trọng (>3–7 năm) · Rất NT (>7–15 năm) · Đặc biệt NT (>15–20 năm, chung thân, tử hình).
        </div>
        <div class="pen-list-wrap" id="penCrimeListWrap">${cardsHtml}${moreNotice}</div>
      `;
    } else {
      body.innerHTML = `
        ${tabsHtml}
        <div class="note-card note-card-emerald" style="margin-bottom:14px;">
          <h4 style="margin-bottom:8px;">🧮 Máy tính mốc thời hạn tố tụng &amp; hạn đề nghị gia hạn</h4>
          <div class="trans-form-grid">
            <div class="trans-field">
              <label for="calcStageSelect">1. Giai đoạn tố tụng</label>
              <select id="calcStageSelect" class="chapter-select">
                <option value="investigate"${penaltyState.calcStage === 'investigate' ? ' selected' : ''}>Điều tra vụ án hình sự (Đ.189 / Đ.172)</option>
                <option value="detain"${penaltyState.calcStage === 'detain' ? ' selected' : ''}>Tạm giam để điều tra (Đ.190 / Đ.173)</option>
                <option value="source"${penaltyState.calcStage === 'source' ? ' selected' : ''}>Giải quyết nguồn tin tội phạm (Đ.164 / Đ.147)</option>
                <option value="custody"${penaltyState.calcStage === 'custody' ? ' selected' : ''}>Tạm giữ (Đ.129 / Đ.118)</option>
                <option value="simplified"${penaltyState.calcStage === 'simplified' ? ' selected' : ''}>Thủ tục rút gọn (Đ.466–469 / Đ.459–462)</option>
              </select>
            </div>
            <div class="trans-field" id="calcSevFieldWrap">
              <label for="calcSeveritySelect">2. Loại tội phạm (Điều 9 BLHS)</label>
              <select id="calcSeveritySelect" class="chapter-select">
                <option value="it_nghiem_trong"${penaltyState.calcSeverity === 'it_nghiem_trong' ? ' selected' : ''}>Ít nghiêm trọng (≤ 03 năm tù)</option>
                <option value="nghiem_trong"${penaltyState.calcSeverity === 'nghiem_trong' ? ' selected' : ''}>Nghiêm trọng (> 03 – 07 năm tù)</option>
                <option value="rat_nghiem_trong"${penaltyState.calcSeverity === 'rat_nghiem_trong' ? ' selected' : ''}>Rất nghiêm trọng (> 07 – 15 năm tù)</option>
                <option value="dac_biet"${penaltyState.calcSeverity === 'dac_biet' ? ' selected' : ''}>Đặc biệt nghiêm trọng (> 15 năm / CT / TH)</option>
              </select>
            </div>
            <div class="trans-field">
              <label for="calcStartDateInput">3. Ngày bắt đầu (Khởi tố / Tiếp nhận / Tạm giữ)</label>
              <input type="date" id="calcStartDateInput" class="chapter-select" value="${esc(penaltyState.calcDate || todayIso())}">
            </div>
          </div>
          <div id="calcResultBox" class="calc-result-box"></div>
        </div>

        <h4 style="margin:0 0 8px;font-size:14.5px;color:var(--ink);">📋 Bảng chuẩn thời hạn tố tụng (Đối chiếu BLTTHS 2026 ↔ BLTTHS 2015)</h4>
        <div class="timelimit-cards">
          ${PROCEDURAL_TIMELIMITS.map((r) => `
            <div class="timelimit-card">
              <div class="timelimit-head">
                <strong>${esc(r.stage)}</strong>
                <button type="button" class="jump-art-btn" data-tl-art="${esc(r.art2026)}">Đ.${esc(r.art2026)} (2026) · Đ.${esc(r.art2015)} (2015) →</button>
              </div>
              <div class="timelimit-dur">${esc(r.duration)}</div>
              <div class="timelimit-diff">${esc(r.diff2026)}</div>
            </div>
          `).join('')}
        </div>
      `;
      updateProceduralCalculator();
    }
  }

  function updateProceduralCalculator() {
    const box = document.getElementById('calcResultBox');
    if (!box) return;
    const sevWrap = document.getElementById('calcSevFieldWrap');
    const stage = penaltyState.calcStage;
    const sev = SEVERITY_META[penaltyState.calcSeverity] || SEVERITY_META.nghiem_trong;
    const startIso = penaltyState.calcDate || todayIso();

    if (sevWrap) {
      sevWrap.style.opacity = (stage === 'investigate' || stage === 'detain') ? '1' : '0.45';
    }

    const milestones = [];
    let note = '';

    if (stage === 'source') {
      const d20 = addDays(startIso, 20);
      const d2m = addMonths(startIso, 2);
      const reqExt = addDays(dtToIso(d2m), -5);
      const d4m = addMonths(startIso, 4);
      milestones.push({ lbl: 'Hạn thông thường (20 ngày)', dt: fmtDateVi(d20), sub: 'K.1 Đ.164 BLTTHS 2026 (Đ.147/2015)' });
      milestones.push({ lbl: 'Kéo dài vụ việc phức tạp (02 tháng)', dt: fmtDateVi(d2m), sub: 'Chậm nhất ' + fmtDateVi(reqExt) + ' đề nghị VKS gia hạn (trước 05 ngày)' });
      milestones.push({ lbl: 'Hạn tối đa sau VKS gia hạn (+02 tháng)', dt: fmtDateVi(d4m), sub: 'Tổng tối đa 04 tháng kể từ ngày tiếp nhận' });
    } else if (stage === 'custody') {
      const d3 = addDays(startIso, 3);
      const d6 = addDays(startIso, 6);
      const d9 = addDays(startIso, 9);
      milestones.push({ lbl: 'Hạn tạm giữ ban đầu (03 ngày)', dt: fmtDateVi(d3), sub: 'Gửi QĐ cho VKS trong 12 giờ (K.4 Đ.128)' });
      milestones.push({ lbl: 'Gia hạn lần 1 (+03 ngày)', dt: fmtDateVi(d6), sub: 'VKS phê chuẩn trong 12 giờ (K.2 Đ.129)' });
      milestones.push({ lbl: 'Gia hạn lần 2 - đặc biệt (+03 ngày)', dt: fmtDateVi(d9), sub: 'Tổng tối đa 09 ngày (1 ngày tạm giữ = 1 ngày tạm giam)' });
    } else if (stage === 'simplified') {
      const d3 = addDays(startIso, 3);
      const d20 = addDays(startIso, 20);
      const d25 = addDays(startIso, 25);
      const d35 = addDays(startIso, 35);
      milestones.push({ lbl: 'Tạm giữ tối đa (03 ngày)', dt: fmtDateVi(d3), sub: 'K.2 Đ.466 BLTTHS 2026 (Đ.459/2015)' });
      milestones.push({ lbl: 'Kết thúc điều tra rút gọn (20 ngày)', dt: fmtDateVi(d20), sub: 'Tạm giam ĐT ≤ 20 ngày (Đ.466, Đ.467)' });
      milestones.push({ lbl: 'VKS quyết định truy tố (+05 ngày)', dt: fmtDateVi(d25), sub: 'Đ.468 (tạm giam truy tố ≤ 05 ngày)' });
      milestones.push({ lbl: 'Tòa chuẩn bị XXST (+10 ngày)', dt: fmtDateVi(d35), sub: 'Đ.469 (tạm giam XXST ≤ 17 ngày)' });
    } else {
      const seq = stage === 'investigate' ? sev.invMonths : sev.detMonths;
      const isInv = stage === 'investigate';
      let acc = 0;
      seq.forEach((m, idx) => {
        acc += m;
        const endDt = addMonths(startIso, acc);
        const reqDt = addDays(dtToIso(endDt), -10);
        const lbl = idx === 0
          ? `${isInv ? 'Hạn điều tra' : 'Hạn tạm giam'} ban đầu (${m} tháng)`
          : (idx === seq.length - 1 && sev.key === 'dac_biet'
            ? `Gia hạn đặc biệt VKSNDTC (+${m} tháng)`
            : `Gia hạn lần ${idx} (+${m} tháng · tổng ${acc} tháng)`);
        const hasNext = idx < seq.length - 1;
        const sub = hasNext
          ? `Chậm nhất ${fmtDateVi(reqDt)} có văn bản đề nghị VKS gia hạn (trước 10 ngày)`
          : (isInv ? `Mốc tối đa theo Đ.189 (2026) / Đ.172 (2015)` : `Mốc tối đa theo Đ.190 (2026) / Đ.173 (2015)`);
        milestones.push({ lbl, dt: fmtDateVi(endDt), sub });
      });
      note = isInv
        ? `Áp dụng cho tội phạm ${sev.label} (${sev.rule}).`
        : `Áp dụng tạm giam bị can về tội phạm ${sev.label} (lưu ý kiểm tra điều kiện tạm giam tại Đ.130 BLTTHS 2026 / Đ.119 BLTTHS 2015).`;
    }

    box.innerHTML = `
      <div class="calc-milestones">
        ${milestones.map((m, i) => `
          <div class="calc-ms-item${i === 0 ? ' is-primary' : ''}">
            <div class="calc-ms-top">
              <span class="calc-ms-lbl">${ctx.escapeHtml(m.lbl)}</span>
              <strong class="calc-ms-dt">${ctx.escapeHtml(m.dt)}</strong>
            </div>
            <div class="calc-ms-sub">${ctx.escapeHtml(m.sub)}</div>
          </div>
        `).join('')}
      </div>
      ${note ? `<p class="calc-note">${ctx.escapeHtml(note)} <em>(Mốc ngày mang tính hỗ trợ tính nhanh theo tháng/ngày dương lịch — luôn đối chiếu Điều 146 BLTTHS 2026 / Điều 134 BLTTHS 2015 về cách tính thời hạn.)</em></p>` : ''}
    `;
  }

  /* ==================== MODAL 2: CASE FOLDERS (HỒ SƠ VỤ VIỆC CÁ NHÂN) ==================== */

  function loadCaseFolders() {
    try {
      const raw = localStorage.getItem(CASE_STORAGE_KEY);
      const parsed = JSON.parse(raw || '[]');
      if (Array.isArray(parsed)) caseFolders = parsed;
    } catch (e) {
      caseFolders = [];
    }
    if (caseFolders.length && !caseFolders.some((c) => c.id === activeCaseId)) {
      activeCaseId = caseFolders[0].id;
    }
    updateCaseCountBadge();
  }

  function saveCaseFolders() {
    try {
      localStorage.setItem(CASE_STORAGE_KEY, JSON.stringify(caseFolders));
    } catch (e) {}
    updateCaseCountBadge();
  }

  function updateCaseCountBadge() {
    const el = document.getElementById('caseFolderCount');
    if (el) el.textContent = String(caseFolders.length);
  }

  function getCasesContaining(code, id) {
    return caseFolders.filter((cf) => Array.isArray(cf.items) && cf.items.some((x) => x.code === code && x.id === id));
  }

  function createCaseFolder(name, actDate, summary) {
    const clean = (name || '').trim();
    if (!clean) return null;
    const cf = {
      id: 'case_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: clean,
      actDate: actDate || todayIso(),
      summary: (summary || '').trim(),
      createdAt: new Date().toISOString(),
      items: []
    };
    caseFolders.unshift(cf);
    activeCaseId = cf.id;
    saveCaseFolders();
    return cf;
  }

  function toggleItemInCase(caseId, code, id, label, title) {
    const cf = caseFolders.find((c) => c.id === caseId);
    if (!cf) return false;
    if (!Array.isArray(cf.items)) cf.items = [];
    const idx = cf.items.findIndex((x) => x.code === code && x.id === id);
    if (idx >= 0) {
      cf.items.splice(idx, 1);
      saveCaseFolders();
      return false;
    }
    cf.items.push({
      code,
      id,
      label: label || `Điều ${id}`,
      title: title || '',
      note: (ctx.getPersonalNote && ctx.getPersonalNote(code, id)) || '',
      addedAt: new Date().toISOString()
    });
    saveCaseFolders();
    return true;
  }

  function openCaseFoldersModal() {
    loadCaseFolders();
    renderCaseFoldersModal();
    const modal = document.getElementById('caseFoldersModal');
    if (modal) modal.hidden = false;
  }

  function renderCaseFoldersModal() {
    const body = document.getElementById('caseFoldersModalBody');
    if (!body) return;
    const esc = ctx.escapeHtml;
    const active = caseFolders.find((c) => c.id === activeCaseId) || caseFolders[0] || null;
    if (active) activeCaseId = active.id;

    const createBar = `
      <div class="case-create-box">
        <div class="case-create-row">
          <input type="text" id="newCaseNameInput" class="doc-table-filter" style="margin-bottom:0;flex:1;" placeholder="Tên hồ sơ vụ việc mới (VD: Vụ trộm cắp tài sản - xã A)...">
          <input type="date" id="newCaseDateInput" class="chapter-select" style="width:148px;flex:0 0 auto;" value="${esc(todayIso())}" title="Ngày xảy ra hành vi">
          <button type="button" class="search-submit-btn" id="createCaseBtn" style="padding:8px 14px;white-space:nowrap;">+ Tạo hồ sơ</button>
        </div>
        <div class="case-io-row">
          <span style="font-size:12px;color:var(--muted);">🔒 Lưu 100% cục bộ trên thiết bị, không đồng bộ lên mạng.</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="tool-chip" id="backupCasesBtn">💾 Sao lưu JSON</button>
            <label class="tool-chip" style="cursor:pointer;">
              📂 Khôi phục JSON
              <input type="file" id="restoreCasesInput" accept=".json,application/json" hidden>
            </label>
          </div>
        </div>
      </div>
    `;

    if (!caseFolders.length) {
      body.innerHTML = createBar + `
        <div class="empty-list-msg" style="padding:26px 16px;">
          Chưa có hồ sơ vụ việc nào. Tạo hồ sơ ở trên, sau đó bấm biểu tượng <strong>📁</strong> ở đầu mỗi điều luật hoặc văn bản để ghim vào hồ sơ và xuất trọn bộ ra tệp Word (.doc).
        </div>
      `;
      return;
    }

    const tabs = caseFolders.map((cf) => `
      <button type="button" class="case-folder-pill${cf.id === active.id ? ' is-active' : ''}" data-select-case="${esc(cf.id)}">
        <span>📁 ${esc(cf.name)}</span>
        <span class="case-pill-cnt">${(cf.items || []).length}</span>
      </button>
    `).join('');

    const itemsHtml = (active.items && active.items.length)
      ? active.items.map((it) => {
          const meta = ctx.CODE_META[it.code] || { pill: it.code.toUpperCase() };
          return `
            <div class="case-item-card">
              <div class="case-item-head">
                <div>
                  <span class="code-pill-green">${esc(meta.pill)}</span>
                  <strong>${esc(it.label)}</strong> — ${esc(it.title)}
                </div>
                <div style="display:flex;gap:6px;flex-shrink:0;">
                  <button type="button" class="jump-art-btn" data-case-open-code="${esc(it.code)}" data-case-open-id="${esc(it.id)}">Mở →</button>
                  <button type="button" class="doc-toolbar-btn" data-case-rm-code="${esc(it.code)}" data-case-rm-id="${esc(it.id)}" title="Gỡ khỏi hồ sơ">✕</button>
                </div>
              </div>
              <textarea class="personal-note-ta case-item-note" rows="2" data-case-note-code="${esc(it.code)}" data-case-note-id="${esc(it.id)}" placeholder="Ghi chú áp dụng điều này cho vụ việc...">${esc(it.note || '')}</textarea>
            </div>
          `;
        }).join('')
      : '<div class="empty-list-msg" style="padding:18px;">Chưa có điều luật nào trong hồ sơ này. Mở bất kỳ điều luật/văn bản nào và bấm nút <strong>📁</strong> để ghim vào đây.</div>';

    body.innerHTML = createBar + `
      <div class="case-folder-tabs">${tabs}</div>
      <div class="case-detail-panel">
        <div class="case-detail-head">
          <div>
            <h4 style="margin:0 0 4px;">${esc(active.name)}</h4>
            <div style="font-size:12.5px;color:var(--muted);">Ngày hành vi: <strong>${esc(active.actDate || 'Chưa ghi')}</strong> · ${(active.items || []).length} điều luật / văn bản đã ghim</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="search-submit-btn" id="exportCaseWordBtn" style="padding:7px 12px;font-size:12.5px;">📄 Xuất hồ sơ (.doc)</button>
            <button type="button" class="tool-chip" id="checkCaseTransitionBtn">⚖️ Kiểm tra hiệu lực</button>
            <button type="button" class="doc-toolbar-btn" id="deleteActiveCaseBtn" style="color:#B42318;">🗑️ Xóa hồ sơ</button>
          </div>
        </div>
        <textarea class="personal-note-ta" id="activeCaseSummaryTa" rows="2" placeholder="Tóm tắt tình tiết vụ việc, yêu cầu chứng minh, mốc cần lưu ý...">${esc(active.summary || '')}</textarea>
        <div class="case-items-list">${itemsHtml}</div>
      </div>
    `;
  }

  function openAddToCaseModal(code, id, label, title) {
    loadCaseFolders();
    pendingAddArticle = { code, id, label, title };
    renderAddToCaseModal();
    const modal = document.getElementById('addToCaseModal');
    if (modal) modal.hidden = false;
  }

  function renderAddToCaseModal() {
    const body = document.getElementById('addToCaseModalBody');
    if (!body || !pendingAddArticle) return;
    const esc = ctx.escapeHtml;
    const { code, id, label, title } = pendingAddArticle;
    const meta = ctx.CODE_META[code] || { pill: code };

    const listHtml = caseFolders.length
      ? caseFolders.map((cf) => {
          const checked = Array.isArray(cf.items) && cf.items.some((x) => x.code === code && x.id === id);
          return `
            <label class="case-pick-row${checked ? ' is-checked' : ''}">
              <input type="checkbox" data-pick-case-id="${esc(cf.id)}"${checked ? ' checked' : ''}>
              <span class="case-pick-name">📁 ${esc(cf.name)}</span>
              <span class="case-pill-cnt">${(cf.items || []).length} mục</span>
            </label>
          `;
        }).join('')
      : '<p style="font-size:13.5px;color:var(--muted);margin:0 0 10px;">Chưa có hồ sơ vụ việc nào — nhập tên để tạo mới và lưu ngay bên dưới:</p>';

    body.innerHTML = `
      <div class="note-card note-card-emerald" style="margin-bottom:12px;">
        <span class="code-pill-green">${esc(meta.pill)}</span>
        <strong style="margin-left:6px;">${esc(label)}</strong> — ${esc(title)}
      </div>
      <div class="case-pick-list">${listHtml}</div>
      <div class="case-create-row" style="margin-top:12px;">
        <input type="text" id="quickNewCaseName" class="doc-table-filter" style="margin-bottom:0;flex:1;" placeholder="Tạo nhanh hồ sơ mới và ghim luôn...">
        <button type="button" class="search-submit-btn" id="quickCreateAndAddBtn" style="padding:8px 13px;white-space:nowrap;">+ Tạo &amp; Lưu</button>
      </div>
    `;
  }

  async function exportActiveCaseWord() {
    const cf = caseFolders.find((c) => c.id === activeCaseId);
    if (!cf) return;
    await ctx.ensureAllCodesLoaded();
    const esc = ctx.escapeHtml;

    const sectionsHtml = (cf.items || []).map((it, idx) => {
      const ds = ctx.getDataset(it.code) || [];
      const full = ds.find((x) => x.id === it.id);
      const meta = ctx.CODE_META[it.code] || { pill: it.code, oldLabel: 'Bản cũ' };
      const isDocLike = it.code === 'docs' || it.code === 'anle';
      const titleStr = full ? (isDocLike ? full.title : `${full.label}. ${full.title}`) : `${it.label}. ${it.title}`;
      const bodyParas = full ? (full.body || []).map((p) => `<p style="margin:0 0 5pt;text-align:justify;">${esc(p)}</p>`).join('') : '';
      const oldParas = full && full.oldBody ? full.oldBody.map((p) => `<p style="margin:0 0 5pt;text-align:justify;">${esc(p)}</p>`).join('') : '';
      const compareHtml = (full && !isDocLike && full.oldBody && full.oldBody.length)
        ? `<table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;font-size:11.5pt;margin-bottom:8pt;">
            <tr style="background:#FDF2F2;color:#8C0D14;font-weight:bold;">
              <td style="width:50%;">${esc(meta.oldLabel)} (Điều ${esc(full.oldNum || full.num)})</td>
              <td style="width:50%;">${esc(meta.pill)} (${esc(full.label)})</td>
            </tr>
            <tr><td valign="top">${oldParas}</td><td valign="top">${bodyParas || '<em>(Đã bãi bỏ)</em>'}</td></tr>
          </table>`
        : bodyParas;
      const gEntries = (full && !isDocLike) ? ctx.getArticleGuidingEntries(it.code, full.id) : [];
      const gHtml = gEntries.length
        ? `<p style="margin:4pt 0 2pt;"><strong>Văn bản hướng dẫn liên quan:</strong></p><ul>${gEntries.map((ge) => `<li><strong>${esc(ge.doc.code)}</strong> (${esc(ge.link.sourceRef)}): ${esc(ge.link.summary)}</li>`).join('')}</ul>`
        : '';
      const noteHtml = it.note ? `<p style="background:#FFFBEB;padding:6pt;border-left:3pt solid #D97706;"><strong>Ghi chú Điều tra viên:</strong> ${esc(it.note)}</p>` : '';
      return `
        <h3 style="margin:14pt 0 4pt;color:#8C0D14;">${idx + 1}. [${esc(meta.pill)}] ${esc(titleStr)}</h3>
        ${noteHtml}
        ${compareHtml}
        ${gHtml}
      `;
    }).join('');

    if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
      const plain = [
        `HỒ SƠ TRA CỨU PHÁP LUẬT: ${cf.name}`,
        `Ngày xảy ra hành vi: ${cf.actDate || 'Chưa ghi'}`,
        cf.summary ? `Tóm tắt vụ việc: ${cf.summary}` : '',
        '',
        ...(cf.items || []).map((it, idx) => `${idx + 1}. [${(ctx.CODE_META[it.code] || {}).pill || it.code}] ${it.label} — ${it.title}${it.note ? `\n   Ghi chú: ${it.note}` : ''}`)
      ].filter(Boolean).join('\n');
      window.AndroidBridge.shareText(`Hồ sơ: ${cf.name}`, plain);
      ctx.showToast('Đã mở chia sẻ nội dung hồ sơ vụ việc');
      return;
    }

    const docHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${esc(cf.name)}</title></head>
      <body style="font-family:'Times New Roman',serif;font-size:13pt;line-height:1.45;">
        <p style="color:#555;font-size:11pt;margin:0;">HỒ SƠ TRA CỨU &amp; ĐỐI CHIẾU PHÁP LUẬT — TRA CỨU LUẬT 2026</p>
        <h2 style="margin:6pt 0 4pt;">${esc(cf.name)}</h2>
        <p style="margin:0 0 8pt;"><strong>Ngày hành vi:</strong> ${esc(cf.actDate || 'Chưa ghi')} · <strong>Số mục đính kèm:</strong> ${(cf.items || []).length}</p>
        ${cf.summary ? `<p style="background:#FDF2F2;padding:8pt;border-left:3pt solid #8C0D14;"><strong>Tóm tắt nghiệp vụ:</strong> ${esc(cf.summary)}</p>` : ''}
        ${sectionsHtml || '<p><em>Chưa có điều luật nào được ghim trong hồ sơ.</em></p>'}
      </body></html>`;

    const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = ctx.stripAccents(cf.name).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'vu_viec';
    a.download = `Ho_So_${slug}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    ctx.showToast('Đã xuất hồ sơ vụ việc ra tệp Word (.doc)');
  }

  function bindEvents() {
    const openPenBtn = document.getElementById('openPenaltyLimitBtn');
    if (openPenBtn) {
      openPenBtn.addEventListener('click', async () => {
        await ctx.ensureAllCodesLoaded();
        openPenaltyLimitModal('crimes');
      });
    }

    const penBody = document.getElementById('penaltyLimitModalBody');
    if (penBody) {
      penBody.addEventListener('click', async (e) => {
        const tabBtn = e.target.closest('[data-pen-tab]');
        if (tabBtn) {
          penaltyState.tab = tabBtn.dataset.penTab;
          renderPenaltyModal();
          return;
        }
        const sevBtn = e.target.closest('[data-pen-sev]');
        if (sevBtn) {
          penaltyState.severity = sevBtn.dataset.penSev;
          renderPenaltyModal();
          return;
        }
        const openArt = e.target.closest('[data-pen-open-art]');
        if (openArt) {
          document.getElementById('penaltyLimitModal').hidden = true;
          await ctx.openArticle('blhs', openArt.dataset.penOpenArt, 'content');
          return;
        }
        const checkTrans = e.target.closest('[data-pen-check-trans]');
        if (checkTrans) {
          document.getElementById('penaltyLimitModal').hidden = true;
          await ctx.openTransitionFor('blhs', checkTrans.dataset.penCheckTrans);
          return;
        }
        const tlArt = e.target.closest('[data-tl-art]');
        if (tlArt) {
          document.getElementById('penaltyLimitModal').hidden = true;
          await ctx.openArticle('bltths', tlArt.dataset.tlArt, 'content');
        }
      });
      penBody.addEventListener('input', (e) => {
        if (e.target.id === 'penCrimeSearchInput') {
          penaltyState.query = e.target.value;
          const pos = e.target.selectionStart;
          renderPenaltyModal();
          const inp = document.getElementById('penCrimeSearchInput');
          if (inp) {
            inp.focus();
            try { inp.setSelectionRange(pos, pos); } catch (_) {}
          }
          return;
        }
        if (e.target.id === 'calcStartDateInput') {
          penaltyState.calcDate = e.target.value;
          updateProceduralCalculator();
        }
      });
      penBody.addEventListener('change', (e) => {
        if (e.target.id === 'calcStageSelect') {
          penaltyState.calcStage = e.target.value;
          updateProceduralCalculator();
        } else if (e.target.id === 'calcSeveritySelect') {
          penaltyState.calcSeverity = e.target.value;
          updateProceduralCalculator();
        } else if (e.target.id === 'calcStartDateInput') {
          penaltyState.calcDate = e.target.value;
          updateProceduralCalculator();
        }
      });
    }

    // Case Folders Modal
    const openCaseBtn = document.getElementById('openCaseFoldersBtn');
    if (openCaseBtn) {
      openCaseBtn.addEventListener('click', openCaseFoldersModal);
    }

    const caseBody = document.getElementById('caseFoldersModalBody');
    if (caseBody) {
      caseBody.addEventListener('click', async (e) => {
        if (e.target.closest('#createCaseBtn')) {
          const name = (document.getElementById('newCaseNameInput') || {}).value || '';
          const dt = (document.getElementById('newCaseDateInput') || {}).value || todayIso();
          if (!name.trim()) {
            ctx.showToast('Vui lòng nhập tên hồ sơ vụ việc');
            return;
          }
          createCaseFolder(name, dt, '');
          renderCaseFoldersModal();
          ctx.showToast('Đã tạo hồ sơ vụ việc mới');
          return;
        }
        const selBtn = e.target.closest('[data-select-case]');
        if (selBtn) {
          activeCaseId = selBtn.dataset.selectCase;
          renderCaseFoldersModal();
          return;
        }
        const openBtn = e.target.closest('[data-case-open-code]');
        if (openBtn) {
          document.getElementById('caseFoldersModal').hidden = true;
          await ctx.openArticle(openBtn.dataset.caseOpenCode, openBtn.dataset.caseOpenId, 'content');
          return;
        }
        const rmBtn = e.target.closest('[data-case-rm-code]');
        if (rmBtn) {
          toggleItemInCase(activeCaseId, rmBtn.dataset.caseRmCode, rmBtn.dataset.caseRmId);
          renderCaseFoldersModal();
          if (typeof ctx.onCaseChanged === 'function') ctx.onCaseChanged();
          ctx.showToast('Đã gỡ khỏi hồ sơ vụ việc');
          return;
        }
        if (e.target.closest('#exportCaseWordBtn')) {
          await exportActiveCaseWord();
          return;
        }
        if (e.target.closest('#checkCaseTransitionBtn')) {
          const cf = caseFolders.find((c) => c.id === activeCaseId);
          document.getElementById('caseFoldersModal').hidden = true;
          const firstBlhs = cf && (cf.items || []).find((x) => x.code === 'blhs');
          await ctx.openTransitionFor('blhs', firstBlhs ? firstBlhs.id : '', cf ? cf.actDate : '');
          return;
        }
        if (e.target.closest('#deleteActiveCaseBtn')) {
          caseFolders = caseFolders.filter((c) => c.id !== activeCaseId);
          activeCaseId = caseFolders[0] ? caseFolders[0].id : null;
          saveCaseFolders();
          renderCaseFoldersModal();
          if (typeof ctx.onCaseChanged === 'function') ctx.onCaseChanged();
          ctx.showToast('Đã xóa hồ sơ vụ việc');
          return;
        }
        if (e.target.closest('#backupCasesBtn')) {
          const payload = JSON.stringify({ exportedAt: new Date().toISOString(), caseFolders }, null, 2);
          const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `Sao_Luu_Ho_So_TraCuuLuat2026_${todayIso()}.json`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          ctx.showToast('Đã xuất tệp sao lưu hồ sơ (.json)');
        }
      });

      caseBody.addEventListener('input', (e) => {
        const cf = caseFolders.find((c) => c.id === activeCaseId);
        if (!cf) return;
        if (e.target.id === 'activeCaseSummaryTa') {
          cf.summary = e.target.value;
          saveCaseFolders();
          return;
        }
        if (e.target.classList.contains('case-item-note')) {
          const code = e.target.dataset.caseNoteCode;
          const id = e.target.dataset.caseNoteId;
          const it = (cf.items || []).find((x) => x.code === code && x.id === id);
          if (it) {
            it.note = e.target.value;
            saveCaseFolders();
          }
        }
      });

      caseBody.addEventListener('change', (e) => {
        if (e.target.id === 'restoreCasesInput') {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result || '{}'));
              const incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.caseFolders) ? parsed.caseFolders : []);
              if (!incoming.length) throw new Error('Tệp không chứa hồ sơ hợp lệ');
              const existingIds = new Set(caseFolders.map((c) => c.id));
              let added = 0;
              incoming.forEach((cf) => {
                if (cf && cf.name && !existingIds.has(cf.id)) {
                  caseFolders.push(cf);
                  existingIds.add(cf.id);
                  added++;
                }
              });
              saveCaseFolders();
              renderCaseFoldersModal();
              ctx.showToast(`Đã khôi phục ${added} hồ sơ vụ việc`);
            } catch (err) {
              ctx.showToast('Không đọc được tệp sao lưu: ' + err.message);
            }
          };
          reader.readAsText(file, 'utf-8');
          e.target.value = '';
        }
      });
    }

    // Quick Add-To-Case Modal
    const addBody = document.getElementById('addToCaseModalBody');
    if (addBody) {
      addBody.addEventListener('change', (e) => {
        const cb = e.target.closest('[data-pick-case-id]');
        if (!cb || !pendingAddArticle) return;
        const added = toggleItemInCase(
          cb.dataset.pickCaseId,
          pendingAddArticle.code,
          pendingAddArticle.id,
          pendingAddArticle.label,
          pendingAddArticle.title
        );
        renderAddToCaseModal();
        if (typeof ctx.onCaseChanged === 'function') ctx.onCaseChanged();
        ctx.showToast(added ? 'Đã ghim vào hồ sơ vụ việc' : 'Đã bỏ khỏi hồ sơ vụ việc');
      });
      addBody.addEventListener('click', (e) => {
        if (e.target.closest('#quickCreateAndAddBtn') && pendingAddArticle) {
          const inp = document.getElementById('quickNewCaseName');
          const name = inp ? inp.value.trim() : '';
          if (!name) {
            ctx.showToast('Nhập tên hồ sơ vụ việc mới');
            return;
          }
          const cf = createCaseFolder(name, todayIso(), '');
          if (cf) {
            toggleItemInCase(cf.id, pendingAddArticle.code, pendingAddArticle.id, pendingAddArticle.label, pendingAddArticle.title);
            renderAddToCaseModal();
            if (typeof ctx.onCaseChanged === 'function') ctx.onCaseChanged();
            ctx.showToast(`Đã tạo hồ sơ "${cf.name}" và lưu điều luật`);
          }
        }
      });
    }
  }

  window.LuatInvestigatorTools = {
    init(context) {
      ctx = context;
      loadCaseFolders();
      bindEvents();
    },
    SEVERITY_META,
    PROCEDURAL_TIMELIMITS,
    parseBlhsClauses,
    analyzeBlhsCrime,
    buildCrimePenaltyIndex,
    getTransitionPenaltyInsight,
    openPenaltyLimitModal,
    openCaseFoldersModal,
    openAddToCaseModal,
    getCasesContaining
  };
})();


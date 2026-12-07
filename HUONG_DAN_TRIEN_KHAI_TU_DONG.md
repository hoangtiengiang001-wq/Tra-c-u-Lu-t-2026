# Hướng dẫn triển khai hạ tầng tự động cập nhật VBQPPL (0 đồng/tháng)

Ứng dụng **Tra cứu Luật 2026** đã được tích hợp sẵn toàn bộ đường ống tự động quét, bóc tách liên kết điều luật và phát hành gói cập nhật ngoại tuyến (**OTA**) trên hạ tầng miễn phí không máy chủ (**GitHub Actions + GitHub Pages / Cloudflare Pages**).

---

## 1. Cấu trúc các thành phần tự động hóa trong thư mục ứng dụng

- `.github/workflows/auto-crawl-vbqppl.yml`: Tác vụ chạy tự động định kỳ **6 giờ/lần** trên GitHub Actions, quét các cổng VBQPPL công khai (`vbpl.vn`, `vanban.chinhphu.vn`, `toaan.gov.vn`, `vksndtc.gov.vn`, `bocongan.gov.vn`), lọc bỏ văn bản nội bộ/mật, bóc tách liên kết tới từng điều của 4 Bộ luật và tự động tạo **Pull Request chờ duyệt 1 chạm**.
- `.github/workflows/publish-approved-ota.yml`: Tác vụ **Xuất bản 1 chạm** — đóng gói văn bản đã duyệt vào `updates/delta-<version>.json`, ký mã băm toàn vẹn `SHA-256` vào `updates/manifest.json` và đẩy thẳng lên GitHub Pages / Cloudflare Pages.
- `crawler/citation_extractor.py`: Bộ máy phân tích ngôn ngữ pháp lý tiếng Việt — tự động nhận diện văn bản hướng dẫn thuộc `BLHS 2026`, `BLTTHS 2026`, `Luật CQĐT 2026` hay `Luật XLVPHC 2026` và gắn liên kết chính xác đến từng `Điều / Khoản`.
- `admin-review.html`: Giao diện kiểm duyệt & đóng gói trực quan ngay trên trình duyệt.
- `js/ota-sync.js` & `updates/manifest.json`: Trình đồng bộ OTA trên thiết bị người dùng (Web/PWA & Android APK), lưu bền vững vào `IndexedDB` để dùng **100% không cần mạng**.

---

## 2. Các bước kích hoạt miễn phí trên GitHub Pages / Cloudflare Pages

1. Kho lưu trữ công khai hiện tại: `https://github.com/hoangtiengiang001-wq/Tra-c-u-Lu-t-2026` (nhánh `main`).
2. Địa chỉ ứng dụng Web/PWA trực tuyến (GitHub Pages): `https://hoangtiengiang001-wq.github.io/Tra-c-u-Lu-t-2026/`
3. Vào **Settings → Actions → General → Workflow permissions**, bật **Read and write permissions** và đánh dấu **Allow GitHub Actions to create and approve pull requests** (để 2 tệp trong `.github/workflows/` tự động quét 6 giờ/lần và tạo PR chờ duyệt).
4. Trên cả Web/PWA và bản Android `TraCuuLuat2026.apk` (`v2.0.1`), ứng dụng đã được cấu hình sẵn địa chỉ đồng bộ OTA: `https://hoangtiengiang001-wq.github.io/Tra-c-u-Lu-t-2026/updates/manifest.json`.

---

## 3. Thao tác thêm nhanh văn bản mới từ máy tính cá nhân (tùy chọn)

Ngoài việc để GitHub Actions tự quét 6 giờ/lần, khi có tệp `.docx` hoặc `.pdf` của Nghị định / Thông tư / Nghị quyết HĐTP mới ban hành:

```powershell
# Bước 1: Chép tệp .docx / .pdf vào thư mục crawler/inbox/ rồi chạy:
python crawler/crawl_and_stage.py --inbox-only

# Bước 2: Kiểm tra tệp đã bóc tách tại crawler/staging/ và duyệt xuất bản 1 lệnh:
python crawler/publish_ota.py --approve-all
```


---

## 4. Nạp ngay văn bản `.pdf` hoặc `.docx` có sẵn vào ứng dụng

Ứng dụng hỗ trợ 2 cách nạp trực tiếp văn bản pháp luật bạn đang có sẵn trên máy:

### Cách A: Công cụ 1 chạm trên máy tính (hỗ trợ cả `.pdf` có lớp chữ & `.docx`)
1. **Kéo thả trực tiếp** một hoặc nhiều tệp `.pdf`, `.docx` lên biểu tượng `Cap_Nhat_Van_Ban.bat`, **HOẶC** chép tệp vào thư mục `crawler\inbox\` rồi nhấn đúp `Cap_Nhat_Van_Ban.bat`.
2. Công cụ tự động kiểm tra an toàn (loại trừ văn bản mật/lưu hành nội bộ), bóc tách nội dung cả bảng biểu Word, nối dòng PDF bị ngắt, gắn kết tự động với `BLHS`, `BLTTHS`, `Luật CQĐT`, `Luật XLVPHC`, rồi đóng gói đồng bộ cả:
   - `data\docs.js` (xem ngay khi mở `index.html` trên máy), và
   - `updates\manifest.json` + `updates\delta-*.json` (để nạp qua mục **Cập nhật dữ liệu (OTA)** hoặc đẩy lên GitHub cho mọi thiết bị).

> **Lưu ý với PDF dạng ảnh scan:** Nếu tệp `.pdf` được quét từ giấy (không bôi đen copy chữ được), máy hiện chưa cài phần mềm OCR (`tesseract.exe`) nên công cụ sẽ thông báo rõ thay vì tạo dữ liệu rỗng; hãy chuyển tệp đó sang `.docx` hoặc PDF có lớp chữ trước khi nạp.

### Cách B: Nạp trực tiếp tệp `.docx` ngay trên trình duyệt
1. Mở trang [`admin-review.html`](./admin-review.html).
2. Tại mục **Chọn tệp văn bản có sẵn**, chọn tệp `.docx` (hoặc `.txt`, `.html`) — trình duyệt tự đọc nội dung Word ngoại tuyến, điền sẵn Số hiệu, Trích yếu, Ngày hiệu lực và trích xuất liên kết điều luật.
3. Nhấn **Tích hợp thử ngay vào trình duyệt này** để xem tức thì hoặc **Tải gói OTA (.json)** để chia sẻ/nạp cho máy khác.


## Bước 5: Phát hành APK qua GitHub Releases & tự động thông báo cập nhật trong ứng dụng

Từ phiên bản **2.3.0**, ứng dụng Android tích hợp sẵn cơ chế tự kiểm tra **GitHub Releases** (kèm dự phòng qua `updates/manifest.json` để tránh giới hạn rate-limit khi nhiều máy dùng chung Wi-Fi đơn vị) và hiển thị thanh thông báo **"Đã có bản nâng cấp"** ngay đầu màn hình để người dùng bấm tải & cài đè trực tiếp trên điện thoại mà không cần chép tệp qua máy tính.

### Cách phát hành bản APK mới (chỉ 3 bước trên web GitHub)
1. Mở trang tạo bản phát hành: `https://github.com/hoangtiengiang001-wq/Tra-c-u-Lu-t-2026/releases/new`
2. Tại **Choose a tag**, gõ phiên bản mới theo định dạng `vX.Y.Z` (VD: `v2.3.0`) → chọn **Create new tag** → nhập tiêu đề & ghi chú thay đổi.
3. Kéo–thả tệp `TraCuuLuat2026.apk` vào ô **Attach binaries by dropping them here** → bấm nút xanh **Publish release**.

Ngay khi bấm **Publish release**, workflow `.github/workflows/publish-apk-release.yml` tự động cập nhật mục `appRelease` trong `updates/manifest.json`, và tất cả điện thoại đang dùng phiên bản cũ hơn sẽ nhận thông báo nâng cấp ở lần mở ứng dụng tiếp theo.

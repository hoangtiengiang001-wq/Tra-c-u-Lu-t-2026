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

1. Tạo một kho lưu trữ (Repository) mới trên GitHub (ví dụ: `tra-cuu-luat-2026`) và đẩy toàn bộ nội dung thư mục `App_LuatMoi2026` lên nhánh `main`.
2. Vào **Settings → Pages** trên GitHub, chọn **Source: Deploy from a branch (`main` / `/root`)** (hoặc kết nối kho này vào **Cloudflare Pages** hoàn toàn miễn phí).
3. Vào **Settings → Actions → General → Workflow permissions**, bật **Read and write permissions** và đánh dấu **Allow GitHub Actions to create and approve pull requests**.
4. Mở ứng dụng trên điện thoại/máy tính → vào **🔄 Cập nhật VB** → nhập địa chỉ `https://<tài-khoản>.github.io/tra-cuu-luat-2026/updates/manifest.json` (nếu mở trực tiếp từ tên miền GitHub Pages/Cloudflare Pages, ứng dụng đã tự nhận diện mặc định `./updates/manifest.json`).

---

## 3. Thao tác thêm nhanh văn bản mới từ máy tính cá nhân (tùy chọn)

Ngoài việc để GitHub Actions tự quét 6 giờ/lần, khi có tệp `.docx` hoặc `.pdf` của Nghị định / Thông tư / Nghị quyết HĐTP mới ban hành:

```powershell
# Bước 1: Chép tệp .docx / .pdf vào thư mục crawler/inbox/ rồi chạy:
python crawler/crawl_and_stage.py --inbox-only

# Bước 2: Kiểm tra tệp đã bóc tách tại crawler/staging/ và duyệt xuất bản 1 lệnh:
python crawler/publish_ota.py --approve-all
```


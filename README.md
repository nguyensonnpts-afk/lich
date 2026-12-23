# Tìm thời gian rảnh

Web vote lịch rảnh cho nhóm. Tạo sự kiện, gửi link, mỗi người tô khung giờ rảnh (bước 30 phút, bao nhiêu tuần cũng được, từ tháng 12/2026). Lịch chung cập nhật ngay trên mọi máy đang mở; giờ nào nhiều người rảnh nhất thì đậm nhất.

HTML, CSS và JavaScript thuần, không có bước build. Chạy trên GitHub Pages, dữ liệu nằm trong Firebase (Cloud Firestore, đăng nhập ẩn danh).

## Nối Firebase

1. Vào https://console.firebase.google.com, tạo một project (gói Spark miễn phí).
2. **Authentication > Sign-in method**: bật **Anonymous**.
3. **Firestore Database > Create database**: chọn vùng `asia-southeast1` (Singapore), chế độ production.
4. Tab **Rules** của Firestore: dán toàn bộ `firestore.rules` rồi bấm **Publish**.
5. **Project settings > Your apps**: thêm app **Web**, chép `firebaseConfig` vào `config.js`.

Khi `config.js` còn trống, web chạy thử và chỉ lưu trên máy đang mở.

## Bật GitHub Pages

**Settings > Pages > Deploy from a branch**, chọn `main` và `/ (root)`.

## Ai được làm gì

- Ai có link cũng xem và vote được, không cần tài khoản.
- Mỗi người chỉ sửa được vote của mình, trên đúng trình duyệt đã vote.
- Người tạo sự kiện sửa được thông tin sự kiện và xóa được vote thừa.

## Chạy trên máy

```
python3 -m http.server 8000
```

Font Cormorant và Be Vietnam Pro dùng giấy phép SIL Open Font License 1.1.

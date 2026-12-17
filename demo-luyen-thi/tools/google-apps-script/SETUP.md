# Hướng dẫn cài đặt đồng bộ tự động Google Sheets → WeWIN Exam

Tài liệu này hướng dẫn cài đặt Google Apps Script chạy dưới tài khoản nội bộ `@wewin.edu.vn` để tự động đồng bộ danh sách lớp & học viên từ 2 chi nhánh **XVNT** và **NTL** lên `https://exam.wewin.edu.vn` lúc **05:00 sáng mỗi ngày**.

Không cần mở public Google Sheets và không xung đột với các menu sẵn có (`Profiles V3`, `Nhắc học phí`, `WeWIN Check`).

---

## Bước 1 — Tạo secret và cấu hình trên Vercel

1. Tạo một chuỗi bí mật ngẫu nhiên dài ít nhất 32 ký tự (ví dụ bằng PowerShell: `[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')`).
2. Vào Vercel project **`wewin-luyen-thi` → Settings → Environment Variables** (môi trường Production), thêm:
   - `ROSTER_SYNC_SECRET` = `<chuỗi bí mật vừa tạo>`
   - *(Tùy chọn)* `ROSTER_SYNC_PROTECTED_USERNAMES` = danh sách username học viên test cần miễn trừ khóa (phân tách bằng dấu phẩy, để trống nếu không có).
3. Deploy lại `wewin-luyen-thi` để biến môi trường mới có hiệu lực.

---

## Bước 2 — Cài Apps Script vào file Google Sheet XVNT

1. Đăng nhập bằng tài khoản `@wewin.edu.vn` **có quyền đọc cả 2 file**:
   - `Danh sách lớp và học phí XVNT - 2026` (`1_JMaj3V7b6et2AeNKKhffC6Fy-rqcIT88BbIfpbsyB4`)
   - `Danh sách lớp và học phí - 2026` (lấy ID nằm giữa `/d/` và `/edit` trên thanh địa chỉ của file NTL)
2. Mở file XVNT → chọn **Tiện ích mở rộng (Extensions) → Apps Script**.
3. Bấm dấu **`+` (Tệp / Files) → Tập lệnh (Script)**, đặt tên tệp là `ExamRosterSync`.
4. Dán toàn bộ nội dung tệp `exam-roster-sync.gs` vào và bấm **Lưu (Ctrl+S)**.
5. Kiểm tra múi giờ dự án: vào **Cài đặt dự án (Project Settings)** → đảm bảo múi giờ là **`(GMT+07:00) Ho Chi Minh`**.

---

## Bước 3 — Khai báo Script Properties (không hardcode secret trong code)

Vẫn ở **Cài đặt dự án (Project Settings)** → cuộn xuống **Thuộc tính tập lệnh (Script Properties)** → bấm **Thêm thuộc tính** cho từng dòng:

| Thuộc tính | Giá trị |
| --- | --- |
| `EXAM_SYNC_URL` | `https://exam.wewin.edu.vn/api/hub/roster-sync` |
| `EXAM_SYNC_SECRET` | `<giống hệt ROSTER_SYNC_SECRET trên Vercel>` |
| `SHEET_XVNT_ID` | `1_JMaj3V7b6et2AeNKKhffC6Fy-rqcIT88BbIfpbsyB4` |
| `SHEET_NTL_ID` | `<ID file Danh sách lớp và học phí - 2026>` |
| `SHEET_TAB_NAME` | `Tài khoản EXAM` |
| `STAFF_TAB_NAME` | `CL` *(mặc định `CL`, tự đọc phân công Giáo viên 1/2 & TA 1/2 từ file XVNT)* |
| `ALERT_EMAIL` | `it@wewin.edu.vn` |
| `NOTIFY_ON_NO_CHANGES` | `false` |

Bấm **Lưu thuộc tính tập lệnh**.

---

## Bước 4 — Cấp quyền & bật lịch 05:00 sáng

1. Quay lại trình soạn thảo (`ExamRosterSync.gs`), chọn hàm **`installExamSyncTriggers`** trên thanh công cụ và bấm **Chạy (Run)**.
2. Google sẽ yêu cầu cấp quyền cho tài khoản `@wewin.edu.vn` (đọc Google Sheets, gọi HTTPS ra `exam.wewin.edu.vn`, gửi email cảnh báo qua Gmail). Bấm **Cho phép (Allow)**.
3. Tải lại (F5) trang Google Sheet XVNT → menu mới **`EXAM Sync`** sẽ xuất hiện cạnh `WeWIN Check`.

---

## Bước 5 — Chạy kiểm tra lần đầu (Bắt buộc Dry-run trước!)

1. Trên Google Sheet XVNT, bấm **`EXAM Sync → Xem trước thay đổi (Dry-run)`**.
2. Kiểm tra kỹ popup kết quả và tab **`_ExamSyncLog`** vừa được tạo:
   - Mục **Lớp cũ được gắn mã lớp**: các lớp đã có trên web trùng tên với Sheet sẽ tự động được gắn `class_code` mà vẫn giữ nguyên giáo viên & bài giao cũ.
   - Mục **Lớp trên web chưa có mã lớp**: nếu có lớp nào trên web viết khác tên so với Sheet (ví dụ `Starters 1` vs `STARTERS 01`), hãy vào trang Quản lý trên `exam.wewin.edu.vn` → **Phân công giáo viên** của lớp đó và điền đúng `Mã lớp` (`WW00xxx`), sau đó chạy Dry-run lại để tránh tạo lớp trùng.
   - Mục **Học viên bị khóa**: kiểm tra xác nhận danh sách học viên không còn trong 2 Sheet.
3. Khi bản xem trước đã hoàn toàn chính xác, bấm **`EXAM Sync → Đồng bộ lên EXAM ngay`**.
   - Nếu lần đồng bộ đầu tiên có nhiều học viên cũ nghỉ học (>30% số học viên đang active trên web), hệ thống sẽ chặn bởi ngưỡng an toàn — khi đã kiểm tra chắc chắn qua Dry-run, dùng **`EXAM Sync → Đồng bộ bắt buộc (vượt ngưỡng an toàn)`**.
4. Từ ngày hôm sau, lịch tự động lúc **05:00 sáng** sẽ tự chạy mỗi ngày và chỉ gửi email về **`it@wewin.edu.vn`** khi có thay đổi danh sách, có dòng lỗi trên Sheet, hoặc bị chặn/lỗi hệ thống. Admin cũng có thể xem lại lịch sử đồng bộ ngay trong mục **Quản lý học tập → Lớp học & giao bài** trên `exam.wewin.edu.vn`.

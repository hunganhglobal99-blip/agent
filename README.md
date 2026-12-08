# Screenshot Exact Match

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/8a98d07b-86fd-465b-9054-c378221909a5).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

This project uses Bun and the committed `bun.lock` lockfile. Install Bun and Google Chrome, then run:

```sh
git clone <this-repository-url>
cd <repository-name>
bun install --frozen-lockfile
bun run dev
```

### Nhập Excel và chạy AppSheet

1. Chạy ứng dụng trên macOS hoặc Windows bằng lệnh phát triển ở trên và mở địa chỉ localhost mà Vite hiển thị.
2. Vào **Cài đặt** và dán link AppSheet vào **Website mục tiêu**.
3. Chọn **Đăng nhập bằng Chrome** trong Cài đặt. Đăng nhập AppSheet trong cửa sổ vừa mở, rồi thoát cửa sổ đó để Chrome lưu phiên.
4. Nhập Excel và bấm **Chạy** trên Dashboard. AUTO APPSHEET mở lại profile riêng, kiểm tra form và bắt đầu nhập khi AppSheet sẵn sàng. Khi phiên hết hạn, lặp lại bước đăng nhập.

Chủ ứng dụng có thể xem xét [AppSheet REST API](https://support.google.com/appsheet/answer/10105398) cho gói Enterprise để nhập dữ liệu từ máy chủ.

Có thể tiếp tục đọc, kiểm tra và xuất báo cáo Excel trong ứng dụng.

### Tính năng nâng cao trên máy cá nhân

Đặt biến môi trường `CUSTOMER_BACKUP_PASSWORD` trong phiên terminal trước khi chạy
`bun run dev`. Ví dụ với zsh:

```sh
read -rs 'CUSTOMER_BACKUP_PASSWORD?Mật khẩu tính năng nâng cao: '
export CUSTOMER_BACKUP_PASSWORD
bun run dev
```

Mở **Cập nhật khách hàng → Tính năng nâng cao** trên localhost và nhập mật khẩu
để mở khóa **Thu thập** và **Xuất Excel**. Tải lại trang sẽ khóa mục này.

### Tự lưu Excel sau khi cập nhật vào Google Drive

Sau khi đăng nhập Google Drive cho máy tính, tạo một thư mục riêng trong My Drive.
Đặt `CUSTOMER_BACKUP_DRIVE_FOLDER` thành đường dẫn tuyệt đối của thư mục đó trước khi
chạy `bun run dev`. Trên macOS có thể kéo thư mục từ Finder vào Terminal để lấy đường dẫn.

```sh
export CUSTOMER_BACKUP_DRIVE_FOLDER="/đường/dẫn/tới/thư/mục/đồng/bộ"
bun run dev
```

Mỗi lần **Cập nhật khách hàng** chạy đến hết danh sách, ứng dụng ghi một bản Excel
vào thư mục đã khai báo. Google Drive cho máy tính đồng bộ tệp lên Drive. Bảng trạng
thái cho biết đã lưu được tệp vào thư mục hay chưa.

### Tự gửi Excel sau khi cập nhật qua Gmail

Bật xác minh hai bước cho tài khoản Gmail và tạo mật khẩu ứng dụng. Nhập mật khẩu
trong Terminal trên máy chạy localhost. Ví dụ với zsh:

```sh
read -rs 'CUSTOMER_BACKUP_GMAIL_APP_PASSWORD?Mật khẩu ứng dụng Gmail: '
export CUSTOMER_BACKUP_GMAIL_APP_PASSWORD
bun run dev
```

Ứng dụng dùng `curl` có hỗ trợ SMTPS để gửi từ và đến `hunganhlux@gmail.com`.
Khi có cấu hình Gmail, file Excel được gửi qua Gmail sau khi cập nhật hết danh sách.

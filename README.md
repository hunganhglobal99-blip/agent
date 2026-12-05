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

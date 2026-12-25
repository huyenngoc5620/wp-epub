# WordPress → EPUB 3
Web app local (Node.js, Express, cheerio, HTML/JS thuần) tải truyện từ link mục lục WordPress và xuất EPUB 3.
Yêu cầu: Node.js 18+ (`npm install` để cài phụ thuộc).
Chạy: `npm start` rồi mở `http://localhost:3000` (có thể đổi cổng bằng biến `PORT`).
Hỗ trợ gộp chương nhiều trang, cập nhật tiến độ bằng polling, tạm dừng nhập mật khẩu WordPress (`postpass`) khi gặp chương khóa.

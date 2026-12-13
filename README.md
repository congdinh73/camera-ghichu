📸 CAMERA BẢO DƯỠNG ETC
Ứng dụng chụp ảnh, ghi nhận và giám sát tiến độ công tác bảo trì, bảo dưỡng hệ thống thiết bị tại các trạm thu phí ETC.

<p align="center"> <img src="https://img.shields.io/badge/Platform-Web%20App-blue?style=for-the-badge" /> <img src="https://img.shields.io/badge/JavaScript-ES6%2B-yellow?style=for-the-badge&logo=javascript" /> <img src="https://img.shields.io/badge/Firebase-Realtime-orange?style=for-the-badge&logo=firebase" /> <img src="https://img.shields.io/badge/PWA-Supported-purple?style=for-the-badge" /> </p>

🌟 Giới thiệu

Camera Bảo Dưỡng ETC là ứng dụng web hỗ trợ công tác kiểm tra, chụp ảnh và lưu trữ hồ sơ bảo dưỡng thiết bị tại các trạm thu phí.

Ứng dụng giúp nhân viên kỹ thuật ghi nhận hình ảnh thực tế theo từng hạng mục công việc, phân chia theo giai đoạn trước – trong – sau bảo dưỡng, đồng thời đồng bộ dữ liệu lên hệ thống Cloud để phục vụ công tác quản lý và giám sát.

Đặc biệt, ứng dụng hỗ trợ nhiều thiết bị cùng tham gia cập nhật dữ liệu tại một trạm, giúp người quản lý theo dõi tiến độ thực hiện từ xa.

✨ Tính năng nổi bật

1. Quản lý trạm và kỳ bảo dưỡng

Lựa chọn trạm thu phí cần thực hiện bảo dưỡng.
Hỗ trợ nhiều trạm trên hệ thống.
Phân loại kỳ bảo dưỡng theo tháng, quý và kỳ khác.
Quản lý dữ liệu độc lập theo từng trạm và kỳ bảo dưỡng.
2. Chụp ảnh bảo dưỡng

Sử dụng camera trực tiếp trên điện thoại, máy tính bảng hoặc thiết bị có camera.
Ghi nhận hình ảnh theo 3 giai đoạn:
Trước khi thực hiện.
Trong khi thực hiện.
Sau khi hoàn thành.
Hỗ trợ chụp nhiều ảnh cho cùng một giai đoạn.
Hỗ trợ chuyển đổi camera trước/sau.
Hiển thị thông tin đóng dấu trên ảnh phục vụ báo cáo.
Hỗ trợ các tùy chọn GPS và căn chỉnh dấu đóng trên ảnh.
3. Quản lý hạng mục thiết bị

Phân loại các hạng mục bảo dưỡng theo nhóm:

Giá long môn.
Đảo thu phí.
Cabin thu phí.
Nhà điều hành.
Cáp và chống sét.
Các hạng mục dự phòng.
Ngoài danh mục mặc định, người dùng có thể bổ sung hạng mục mới, thiết lập mã hạng mục và kỳ bảo dưỡng tương ứng.

4. Theo dõi tiến độ thực hiện

Hiển thị trạng thái hoàn thành của từng hạng mục.
Theo dõi số lượng ảnh đã ghi nhận.
Phân loại hạng mục đã hoàn thành, đang thực hiện và chưa hoàn thành.
Xem chi tiết tiến độ theo từng nhóm thiết bị.
Hỗ trợ lọc và tìm kiếm thông tin phục vụ kiểm tra.
5. Đồng bộ dữ liệu Cloud

Đồng bộ trạng thái và tiến độ theo thời gian thực thông qua Firebase Realtime Database.
Xác thực người dùng bằng Firebase Authentication (Anonymous Authentication).
Đồng bộ dữ liệu giữa nhiều thiết bị.
Tự động xử lý các dữ liệu đang chờ đồng bộ khi có kết nối Internet.
Hỗ trợ kiểm tra trạng thái kết nối và đồng bộ Cloud.
6. Lưu trữ hình ảnh Google Drive

Tự động tải ảnh gốc lên Google Drive.
Phân loại thư mục theo năm/tháng, trạm, nhóm thiết bị, hạng mục và giai đoạn bảo dưỡng.
Hỗ trợ tải lại dữ liệu ảnh từ Google Drive.
Hỗ trợ đồng bộ lại những ảnh chưa tải lên thành công.
Quản lý mã định danh ảnh để liên kết dữ liệu giữa Firebase và Google Drive.
7. Xuất báo cáo

Xuất toàn bộ hình ảnh của đợt bảo dưỡng thành một file ZIP.
Tổ chức ảnh thành các thư mục theo từng hạng mục.
Hỗ trợ tải riêng từng ảnh.
Cho phép xem lại, duyệt ảnh và xóa ảnh không cần thiết.
8. Chế độ giám sát

Cung cấp chế độ dành cho Chỉ huy/Giám sát.
Theo dõi tiến độ bảo dưỡng tại từng trạm.
Lựa chọn kỳ bảo dưỡng cần giám sát.
Theo dõi dữ liệu cập nhật từ các thiết bị hiện trường.
Chế độ giám sát chỉ xem, không trực tiếp thay đổi dữ liệu công việc.
9. Bảo mật và quản lý dữ liệu

Mỗi trạm có mã PIN riêng.
Yêu cầu xác nhận PIN khi thực hiện reset dữ liệu đợt bảo dưỡng.
Hỗ trợ thay đổi mã PIN trạm.
Phân tách dữ liệu theo từng trạm và kỳ bảo dưỡng.
🖥️ Công nghệ sử dụng


Công nghệ	Vai trò
HTML5	Xây dựng giao diện
CSS3	Thiết kế giao diện responsive
JavaScript ES Modules	Xử lý nghiệp vụ
Browser MediaDevices API	Truy cập camera
Canvas API	Xử lý và đóng dấu ảnh
IndexedDB	Lưu trữ dữ liệu hình ảnh trên thiết bị
LocalStorage	Lưu trạng thái và cấu hình cục bộ
Firebase Authentication	Xác thực người dùng
Firebase Realtime Database	Đồng bộ dữ liệu thời gian thực
Google Drive API / Apps Script Endpoint	Lưu trữ và truy xuất hình ảnh
Service Worker	Hỗ trợ PWA và quản lý tài nguyên
📁 Cấu trúc dự án


text
camera-ghichu/
│
├── index.html
│
├── css/
│   └── styles.css
│
├── js/
│   ├── main.js
│   ├── config.js
│   ├── state.js
│   ├── ui.js
│   ├── camera.js
│   ├── sync.js
│   ├── db.js
│   ├── zip.js
│   └── utils.js
│
├── sw.js
│
└── README.md
Chức năng các module chính:

main.js: Khởi tạo ứng dụng, đăng ký sự kiện và kết nối các module.
config.js: Quản lý cấu hình, danh sách trạm và các tham số hệ thống.
state.js: Quản lý trạng thái, dữ liệu và thông tin bảo dưỡng.
ui.js: Xử lý giao diện, danh sách hạng mục và tiến độ.
camera.js: Điều khiển camera, chụp ảnh và xử lý hình ảnh.
sync.js: Xử lý xác thực Firebase, đồng bộ Cloud và Google Drive.
db.js: Quản lý lưu trữ hình ảnh trên thiết bị.
zip.js: Đóng gói và xuất dữ liệu hình ảnh.
utils.js: Các hàm tiện ích dùng chung.
sw.js: Đăng ký và quản lý Service Worker.
🚀 Cài đặt và triển khai

1. Clone repository


bash
git clone https://github.com/congdinh73/camera-ghichu.git

cd camera-ghichu
2. Chạy ứng dụng

Đây là ứng dụng web sử dụng HTML, CSS và JavaScript ES Modules, không yêu cầu bước build bằng framework.

Có thể chạy bằng một web server tĩnh, ví dụ:


bash
npx serve .
Hoặc sử dụng Live Server trong Visual Studio Code.

Sau đó truy cập địa chỉ localhost mà web server cung cấp.

3. Cấu hình Firebase

Ứng dụng sử dụng Firebase để xác thực và đồng bộ dữ liệu.

Cần cấu hình Firebase trong file:


text
js/config.js
Các thành phần cần thiết:

Firebase Project.
Firebase Web App Configuration.
Firebase Authentication.
Bật Anonymous Authentication.
Firebase Realtime Database.
Thiết lập Realtime Database Security Rules phù hợp.
Lưu ý: Không sử dụng Database Rules cho phép đọc/ghi công khai trong môi trường triển khai thực tế.

4. Cấu hình Google Drive

Ứng dụng hỗ trợ đồng bộ ảnh lên Google Drive thông qua endpoint được khai báo trong js/config.js.

Cần cấu hình:

Google Apps Script Web App hoặc dịch vụ endpoint tương thích.
URL endpoint đồng bộ Google Drive.
Cơ chế xác thực và kiểm tra quyền truy cập.
Các chức năng tải lên, lấy ảnh và xóa ảnh.
5. Triển khai lên Internet

Có thể triển khai ứng dụng trên các nền tảng hosting website tĩnh như:

Vercel.
Netlify.
GitHub Pages.
Yêu cầu triển khai:

Hỗ trợ HTTPS.
Đảm bảo các đường dẫn tài nguyên tương đối hoạt động chính xác.
Cấu hình Firebase và Google Drive trước khi sử dụng chính thức.
📱 Hướng dẫn sử dụng

Bước 1: Chọn trạm và kỳ bảo dưỡng

Truy cập ứng dụng.
Chọn trạm thu phí.
Chọn kỳ bảo dưỡng tương ứng.
Nhấn Bắt đầu làm việc.
Bước 2: Thực hiện chụp ảnh

Chọn nhóm thiết bị.
Chọn hạng mục cần bảo dưỡng.
Chọn làn hoặc phân khu nếu hạng mục có hỗ trợ.
Chụp ảnh theo thứ tự Trước – Trong – Sau.
Kiểm tra lại hình ảnh sau khi chụp.
Bước 3: Kiểm tra tiến độ

Theo dõi trạng thái từng hạng mục.
Kiểm tra các hạng mục đã hoàn thành.
Kiểm tra ảnh còn thiếu.
Đảm bảo dữ liệu đã đồng bộ lên Cloud.
Bước 4: Xuất dữ liệu

Mở phần tiến độ chi tiết.
Chọn xuất toàn bộ ảnh.
Tải file ZIP về thiết bị.
Sử dụng dữ liệu để tổng hợp hồ sơ và báo cáo bảo dưỡng.
Bước 5: Giám sát từ xa

Mở chế độ Giám sát.
Chọn trạm cần theo dõi.
Chọn kỳ bảo dưỡng.
Theo dõi tiến độ cập nhật từ các thiết bị hiện trường.
🌐 Demo

Ứng dụng đang được triển khai tại:

https://etc-maintenance.vercel.app/

⚠️ Lưu ý khi sử dụng

Nên sử dụng trình duyệt Chrome hoặc trình duyệt hiện đại có hỗ trợ camera.
Quyền truy cập camera cần được cấp phép.
Camera trên môi trường Internet cần sử dụng HTTPS.
Nên đảm bảo thiết bị có đủ dung lượng lưu trữ khi chụp nhiều ảnh.
Khi mất kết nối Internet, dữ liệu được xử lý theo cơ chế lưu cục bộ và đồng bộ lại khi có mạng.
Cần kiểm tra trạng thái Cloud trước khi kết thúc đợt bảo dưỡng.
Cần cấu hình Firebase Security Rules và kiểm soát quyền truy cập Google Drive phù hợp trước khi đưa vào sử dụng chính thức.
👨‍💻 Tác giả

Cong Dinh

GitHub: @congdinh73

Repository: camera-ghichu

📄 License

Chưa khai báo giấy phép sử dụng trong repository. Vui lòng liên hệ tác giả nếu muốn sử dụng, chỉnh sửa hoặc phân phối lại dự án.

<p align="center"> <b>CAMERA BẢO DƯỠNG ETC</b><br/> <i>Số hóa công tác bảo trì – Minh bạch hình ảnh – Giám sát tiến độ – Đồng bộ dữ liệu.</i> </p>

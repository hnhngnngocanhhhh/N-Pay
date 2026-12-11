# Nhận hoàn tiền qua SePay

## Góp trước cho chuyến đi

Trong **Góp trước**, người tạo chuyến đặt mức góp ban đầu và chọn người thu. Người thu lưu ngân hàng cùng số tài khoản. Người góp hoặc người thu có thể tạo VietQR theo thành viên và số tiền. Mã cá nhân hiển thị cho hai bên và có thể tải thành ảnh. QR tài khoản chung để người quét tự nhập số tiền.

Với tài khoản đã kết nối SePay, mã riêng có tiền tố NPAY. Tiền vào được cộng theo số tiền ngân hàng báo, kể cả góp nhiều đợt hoặc dư so với mức dự kiến. Giao dịch đến sau khi đóng mã cần người nhận đối chiếu. Khi dùng VietQR thủ công, người góp báo đã chuyển đúng số tiền, người thu kiểm tra sao kê rồi xác nhận trong **Công nợ**. Việc quét mã không ghi tiền vào sổ.

**Thiếu mức góp ban đầu** so sánh tiền góp thực nhận với mức người tạo chuyến đặt. **Còn phải trả** và **Cần nhận lại** là số dư ròng từ các hóa đơn đã chốt, tiền ứng và các lần góp, hoàn hoặc trả đã xác nhận. Khi có nhiều người ứng, mở **Công nợ** để xem từng cặp và QR hoàn tương ứng. Người thu giữ tiền trực tiếp tại ngân hàng.

Trong **Công nợ**, người trả chọn **Trả qua SePay hoặc tiền mặt**, nhập số tiền thực tế rồi bấm **Tạo QR cho lần trả này**. Khi nhận được giao dịch đúng tài khoản và nội dung chuyển khoản, N-Pay cập nhật số nợ theo số tiền ngân hàng báo có.

## Kết nối tài khoản nhận

1. Người nhận lưu ngân hàng và số tài khoản ở **Công nợ → Tài khoản nhận hoàn tiền của tôi**. Người nhận liên kết chính tài khoản này với SePay. Một tài khoản nhận đã kết nối có thể dùng cho nhiều chuyến. Mỗi tài khoản nhận khác cần một cấu hình riêng. [Liên kết ngân hàng được hỗ trợ](https://developer.sepay.vn/vi/sepay-webhooks/tai-khoan-ngan-hang)
2. Trên SePay, tạo webhook dành cho **giao dịch tiền vào** của đúng tài khoản. Chọn **HMAC-SHA256**, nhập URL API dạng `https://<ten-mien-api>/api/webhooks/sepay/<id>` và lưu khóa ký được cấu hình cho webhook. Gửi dữ liệu mặc định dạng JSON. N-Pay đối chiếu tài khoản chính qua `accountNumber`; chỉ triển khai cấu hình này với tài khoản ngân hàng chính của người nhận. [Tạo webhook](https://developer.sepay.vn/vi/sepay-webhooks/tao-webhook) · [Xác thực HMAC](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc)
3. Người vận hành xác minh tài khoản nhận và tài khoản N-Pay của người nhận. Lấy UUID của người nhận trong **Supabase → Authentication → Users**. Điền biến bí mật **SEPAY_RECEIVERS_JSON** ở backend. Dùng thông tin thực của ngân hàng và khóa ký riêng của từng webhook. Không gửi khóa qua chat hoặc đặt trong frontend.
4. Chạy `npm run migrate` và khởi động lại API với cấu hình mới. Đăng nhập bằng tài khoản người nhận và mở thông tin tài khoản nhận. Dòng **SePay đang tự đối soát** xuất hiện khi UUID, BIN và số tài khoản khớp cấu hình trên máy chủ.

Giá trị cấu hình là một mảng JSON. Mỗi tài khoản dùng một phần tử gồm mã webhook `id`, UUID người nhận `owner`, mã BIN `bin`, số tài khoản dạng chuỗi `account`, tên ngân hàng do SePay gửi `gateway` và khóa ký `secret`.

Trong ví dụ trên, đường dẫn nhận là `/api/webhooks/sepay/an`. Giá trị `gateway` lấy theo tên ngân hàng SePay gửi trong payload. Mã chuyển tiền có tiền tố `NPAY` và 16 ký tự chữ hoặc số. Có thể nhận mọi giao dịch vào của tài khoản đã chọn rồi để N-Pay lọc nội dung. Nếu bật lọc mã ở SePay, cấu hình tiền tố `NPAY`, độ dài phần sau từ 16 đến 16, loại **số và chữ**. [Cấu hình mã thanh toán](https://developer.sepay.vn/vi/sepay-webhooks/cau-hinh-ma-thanh-toan)

## Kiểm tra trước khi dùng với tiền thật

- Dùng database, tài khoản nhận và khóa webhook riêng cho môi trường thử. Trong **Test mode** của SePay, tạo giao dịch tiền vào với nội dung đúng mã QR. Kiểm tra công nợ sau hai đợt trả và dùng chức năng gửi lại một giao dịch để kiểm tra chống ghi trùng. [Hướng dẫn SePay Test mode](https://developer.sepay.vn/vi/sepay-webhooks/test-mode/bat-dau-nhanh)
- Chạy `npm test` và `npm run test:browser` để kiểm tra webhook ký bằng khóa kiểm thử, giao dịch đồng thời, gửi lại và QR theo từng đợt trên PostgreSQL và trình duyệt. Đây là các bài kiểm thử cục bộ.
- API kiểm tra chữ ký trên nội dung gốc và dấu thời gian trong vòng 5 phút. Giữ đồng hồ máy chủ đồng bộ. Webhook trả HTTP 200 với `{"success":true}` khi đã xử lý hoặc bỏ qua một thông báo không dành cho khoản nợ. Lỗi hệ thống trả mã lỗi để SePay gửi lại. [Cấu trúc thông báo](https://developer.sepay.vn/vi/sepay-webhooks/tich-hop-webhook)

## Khi số tiền hoặc nội dung khác dự kiến

- **Đúng mã và đúng tài khoản.** Hệ thống dùng số tiền thực nhận. Mỗi ID giao dịch SePay chỉ được ghi một lần. Việc nhận sự kiện, cập nhật yêu cầu và cập nhật công nợ diễn ra trong một giao dịch PostgreSQL.
- **Trả dư hoặc tiền đến sau khi mã đóng.** Người nhận thấy khoản **Cần đối chiếu**. Sau khi xem sao kê và lịch sử, người nhận chọn ghi toàn bộ số thực nhận hoặc đánh dấu đã xử lý riêng. Khoản trả dư có thể tạo nghĩa vụ hoàn lại cho người trả.
- **Thiếu mã, hai mã khác nhau hoặc sai tài khoản.** Hệ thống bỏ qua giao dịch. Người nhận tra lịch sử webhook và sao kê để đối chiếu riêng. Mã chuyển khoản xác định khoản nợ. Người khác có thể chuyển thay nếu dùng đúng mã.
- **Tiền mặt.** Chọn phương thức tiền mặt, ghi số đã trả rồi để người nhận xác nhận. Nếu đang có mã chuyển khoản mở cho cùng hai người, đóng mã và kiểm tra tiền đã tới trước khi ghi tay.

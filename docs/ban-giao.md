# Bàn giao N-Pay — phiên bản quỹ trả trước

Tài liệu này ghi nhận hành vi của sổ quỹ cũ. Luồng chính hiện tại là [hóa đơn và công nợ chuyến đi](cai-dat.md#4-hóa-đơn-và-công-nợ-chuyến-đi).

Sau khi đăng nhập, tổng quan cá nhân hiển thị số dư, khoản giữ, các quỹ và yêu cầu cần tài khoản đó duyệt. Tài khoản mới có thể tạo quỹ hoặc nhập mã 9 chữ số do điều phối viên chia sẻ. PostgreSQL lưu mã quỹ và tư cách thành viên. Migration 006 cũng cấp mã cho các quỹ đã có.

## Bổ sung ngày 07/12/2026

- Thêm quên/đổi mật khẩu qua Supabase Auth, kiểm tra liên kết hết hạn và giữ đường dẫn chuyến đi sau đăng nhập. URL quay lại chỉ được trỏ tới đường dẫn nội bộ.
- Chia sẻ liên kết tham gia, đổi tên chuyến đi, tìm tên không dấu và lọc trạng thái chuyến đi/hóa đơn.
- Người đăng/người ứng tiền được sửa hóa đơn chưa chốt. Mọi lựa chọn phải xác nhận lại; sửa đồng thời kiểm tra phiên bản; ảnh và nội dung cùng commit hoặc cùng rollback; lịch sử API lưu nội dung hóa đơn trước/sau.
- Xử lý lỗi kết nối và lỗi hiển thị; không báo thất bại cho lệnh đã lưu chỉ vì lần tải lại sau đó lỗi. Bổ sung nhãn truy cập cho trường nhập/chọn và tách bundle thư viện khỏi mã ứng dụng.
- `npm run doctor` kiểm tra cấu hình; `npm run dev:full` chạy web/API trong một cửa sổ. Kiểm thử khởi động thật xác nhận `/healthz`, frontend và việc dừng cả hai tiến trình.


Các kiểm thử dùng PostgreSQL tạm và phản hồi xác thực/email kiểm soát được. Máy hiện chưa có các tệp cấu hình thật của Supabase/Resend, nên chưa xác nhận gửi thư và đăng nhập trên dịch vụ thật. Làm theo [hướng dẫn cấu hình](cai-dat.md), gồm SMTP và Redirect URLs cho khôi phục mật khẩu. Không có thao tác push, publish hoặc deploy trong lần bổ sung này.

## Màn hình và luồng sử dụng

| Màn hình đã duyệt | Nghiệp vụ trong ứng dụng |
| --- | --- |
| M01–M04 | Đăng nhập, tùy chọn ghi nhớ phiên, đăng ký, gửi lại và xác minh OTP, đặt mật khẩu. Supabase Auth quản lý mật khẩu và phiên. |
| M05–M09 | Tạo nhóm, nhận lời mời theo email, chỉnh hồ sơ, xem tổng quan thu chi, xem từng chủ quỹ, mời thành viên và chuyển quyền điều phối. |
| M10–M13 | Xem số dư, tiền giữ và khả dụng. Nhập khoản nạp, xem phân bổ trả nợ, tạo lệnh, theo dõi chờ đối soát, hoàn tất hoặc hoàn về nguồn. |
| M14–M18 | Danh sách hoạt động, thông tin chi chung, chọn người, xem phần chia, gửi đề xuất, phản hồi theo đúng phiên bản và xin vay khi thiếu. |
| M19–M22 | Chốt và giữ tiền, lập lệnh chi, tra kết quả, hủy trước chốt, xin đồng thuận sau chốt, rời hoạt động, hạn chế 168 giờ và tất toán khi rời nhóm. |
| M23–M26 | Danh sách và bộ lọc khoản vay, gửi yêu cầu, duyệt, từ chối hoặc rút yêu cầu, theo dõi dư nợ và các lần trả nối với chứng từ nạp. |
| Lịch sử và biên nhận | Lọc giao dịch theo nhóm, thành viên hoặc loại sự kiện. Mở biên nhận để đối chiếu chứng từ. |

Từ tổng quan cá nhân, chọn một quỹ để mở nghiệp vụ của quỹ đó. Thanh điều hướng trong quỹ dẫn tới số dư, khoản vay và lịch sử của quỹ đang mở. Trở về **Tổng quan cá nhân** để đổi quỹ. Lời mời theo email cũng xuất hiện tại đây.

## Nguồn dữ liệu

PostgreSQL lưu thành viên, hóa đơn, khoản vay, lệnh và biên nhận của từng nhóm. Các khoản chuyển ngân hàng được ghi có sau khi đối chiếu chứng từ.

## Đã kiểm tra

| Kiểm tra | Kết quả quan sát |
| --- | --- |
| Migration và khởi động | Tạo schema trên PostgreSQL thật trong thư mục tạm, chạy lại migration và khởi động lại DB. Số dư và biên nhận đọc lại khớp trước và sau khi khởi động. |
| Phiên và OTP | Chặn gửi mã quá sớm, khóa mã sau 5 lần sai, từ chối mã hết hạn, yêu cầu mật khẩu đủ dài. Lỗi gửi thư báo đăng nhập vẫn cho vào ứng dụng. Phiên bị thu hồi mất quyền ghi. |
| Quyền và cam kết | Người ngoài không đọc được nhóm, người vay không duyệt thay người cho vay, người ngoài danh sách không chịu chi phí. Sửa đề xuất làm mất hiệu lực đồng ý cũ. |
| Lời mời | Kiểm tra liên kết từ một phiên trình duyệt riêng, đăng nhập hoặc đăng ký bằng OTP rồi từ chối, nhận lời mời mới và tham gia. Khi thu hồi đồng thời với chấp nhận, chỉ một quyết định có hiệu lực. Lời mời đang chờ đóng khi điều phối viên cuối cùng rời nhóm. |
| Lệnh nạp đang xử lý | Mở lại trang nạp dẫn về đúng lệnh. Hai yêu cầu đồng thời cùng số tiền và cùng phân bổ trả về một mã lệnh, sổ ghi một lần lập lệnh. |
| Đối chiếu sổ | Khoản vay giữa thành viên giữ nguyên tổng quỹ. Đối chiếu lệnh nạp trước khi phân bổ trả nợ và ghi số dư. |
| Tranh chấp số dư | Hai lệnh chốt đồng thời chỉ giữ thành công một lần khi tiền khả dụng đủ cho một hoạt động. Gửi lại cùng lệnh không cộng/trừ thêm. |
| Hủy, rời và trả nợ | Hủy sau chốt cần đủ đồng thuận. Kiểm tra biên 168 giờ, trả hai chủ nợ theo thứ tự, trần của chủ nợ, hoàn tiền về nguồn, hoàn vốn sau tất toán và khóa quyền nhóm khi đã rời. |
| Trình duyệt | Kiểm tra luồng sử dụng trên màn hình máy tính và điện thoại. |
| Đóng gói | Cài từ lockfile trong thư mục sạch với từng lệnh cài của Vercel và Render. Web build thành công. API khởi động bằng bộ phụ thuộc production, `/healthz` trả 200 và `/api/me` trả 401 khi chưa đăng nhập. |

Lệnh chạy lại từ thư mục gốc là `npm test`, `npm run test:browser` và `npm run build`. Kiểm thử trình duyệt dùng Chrome đã cài hoặc đường dẫn `CHROME_PATH`. Các bài kiểm tra tạo cụm PostgreSQL riêng trên loopback, với mật khẩu ngẫu nhiên và dữ liệu riêng cho từng lần chạy. Chúng không kết nối `DATABASE_URL` thật của bạn.

## Vận hành

Chỉ cấp quyền đối soát cho người kiểm tra được sao kê của quỹ. Với công nợ chuyến đi, người nhận xác nhận khoản đã trả. Để tự động ghi nhận tiền vào, liên kết đúng tài khoản ngân hàng và cấu hình [webhook SePay](sepay.md).

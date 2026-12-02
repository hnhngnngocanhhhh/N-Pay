<h1 align="center">
  <img src="apps/web/public/n-pay-logo.svg" alt="N-Pay" width="176">
</h1>

<p align="center">
  <strong>Quỹ chung cho nhóm bạn</strong><br>
  Cùng góp tiền cho bữa ăn và chuyến đi. Mỗi người duyệt phần mình trả, cả nhóm xem được biên nhận.
</p>

<p align="center">
  <a href="docs/cai-dat.md"><strong>Hướng dẫn cài đặt</strong></a> &nbsp;·&nbsp;
  <a href="N-Pay_Dac-ta-nghiep-vu.docx">Đặc tả nghiệp vụ</a> &nbsp;·&nbsp;
  <a href="LICENSE">Giấy phép MIT</a>
</p>

[![Trang chủ N-Pay với logo Hũ quỹ, nút tạo nhóm và năm người bạn đang góp tiền](docs/images/landing-cover.png)](docs/images/landing-desktop.png)

<p align="center">
  <a href="docs/images/landing-desktop.png">Xem toàn bộ trang trên máy tính</a> &nbsp;·&nbsp;
  <a href="docs/images/landing-mobile.png">Xem trên điện thoại</a>
</p>

## Một bữa ăn được chia như thế nào?

Nhóm có **5 người**, nhưng chỉ **4 người** đi ăn. Với hóa đơn **200.000 ₫**, bốn người tham gia nhận đề xuất **50.000 ₫ mỗi người**. Số dư của người ở nhà giữ nguyên.

| Trong quỹ | Điều thành viên nhìn thấy |
| --- | --- |
| **Khi góp tiền** | Mỗi người có một số dư riêng. Tổng quan cho biết bao nhiêu tiền còn dùng được và bao nhiêu đang giữ cho hoạt động đã chốt. |
| **Khi duyệt chi** | Người tham gia thấy số tiền mình cần trả. Nếu Bình chỉ còn 20.000 ₫, khoản chi chờ để Bình nạp thêm hoặc hỏi vay 30.000 ₫ từ một người trong nhóm. |
| **Sau thanh toán** | Cả nhóm có thể mở biên nhận và xem lịch sử. Nếu Bình đã vay, lần nạp tiếp theo ưu tiên hoàn tiền cho người cho vay. |

Với quỹ **VNĐ**, tiền nằm ở tài khoản ngân hàng nhóm đã chọn. Thành viên có quyền đối soát kiểm tra sao kê để ghi nhận giao dịch. Với quỹ **Solana Devnet**, thành viên ký bằng Phantom và API kiểm tra giao dịch trên mạng thử trước khi ghi sổ.

## Chạy trên máy

Cần **Node.js 22.12 trở lên**, Git và npm. Chạy bốn lệnh sau trong terminal.

```sh
git clone https://github.com/hnhngnngocanhhhh/N-Pay.git
cd N-Pay
npm ci
npm run dev
```

Mở [trang chủ local](http://127.0.0.1:5173/welcome). Để mời bạn bè dùng thử, hãy cấu hình **Supabase** cho tài khoản và cơ sở dữ liệu, **Resend** cho email OTP, rồi chạy migration và API. Sau khi đăng nhập, một người tạo quỹ và chia sẻ **mã 9 chữ số** để những người còn lại tham gia. [Hướng dẫn từng bước, tệp môi trường và cách xử lý lỗi](docs/cai-dat.md)

## Bên trong dự án

| Thành phần | Vai trò |
| --- | --- |
| [Web · React và Vite](apps/web) | Trang chủ, tổng quan cá nhân, quản lý quỹ và biên nhận. Giao diện Việt/Anh cho máy tính và điện thoại. |
| [API · Node.js và Express](apps/api) | Kiểm tra phiên Supabase Auth, quyền thành viên, lệnh nạp, chi, vay và đối soát. |
| [Dữ liệu · PostgreSQL](supabase/migrations) | Lưu số dư, khoản giữ, nhật ký và chứng từ. Các migration được đánh phiên bản. |

**Kiểm thử.** Chạy `npm test` cho nghiệp vụ và API. Dùng `npm run test:browser` để kiểm tra luồng 30 màn hình trên Chrome ở desktop và mobile. Bộ test tự khởi tạo PostgreSQL tạm. [Mã kiểm thử](apps/api/tests) · [Phạm vi đã kiểm chứng](docs/ban-giao.md)

**Triển khai.** Frontend có cấu hình Vercel, API có Blueprint cho Render. Hướng dẫn vận hành bao gồm cấu hình domain, email, quyền đối soát và kiểm tra `/healthz`. [Hướng dẫn triển khai](docs/cai-dat.md#6-đưa-lên-môi-trường-công-khai)

## Giấy phép

Mã nguồn N-Pay được phát hành theo [giấy phép MIT](LICENSE). Các font đi kèm được phân phối theo SIL Open Font License. [Be Vietnam Pro](apps/web/public/fonts/be-vietnam-pro-OFL.txt) · [DM Sans](apps/web/public/fonts/LICENSE.txt)

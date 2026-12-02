# N-Pay

<img src="apps/web/public/n-pay-logo.svg" alt="N-Pay" width="160">

**Quỹ chung cho nhóm bạn.** Mỗi người góp tiền vào số dư riêng. Khi có một bữa ăn hay chuyến đi, chỉ những người tham gia mới duyệt phần của mình. Cả nhóm có thể đối chiếu số dư, khoản vay và biên nhận trong cùng một sổ quỹ. Giao diện hỗ trợ tiếng Việt và tiếng Anh, đổi ngôn ngữ ngay trên thanh điều hướng.

Ví dụ, một nhóm có 5 thành viên nhưng chỉ 4 người đi ăn. Với hóa đơn 200.000 ₫, mỗi người đi duyệt 50.000 ₫. Nếu một người mới có 20.000 ₫ khả dụng, khoản chi chờ cho đến khi người đó nạp thêm hoặc được một thành viên khác đồng ý cho vay phần thiếu.

## Bạn cần chuẩn bị gì?

| Mục tiêu | Cần chuẩn bị |
| --- | --- |
| Xem trang chủ trên máy | Git, Node.js từ **22.12** và npm. |
| Đăng ký, đăng nhập, tạo và tham gia quỹ | Một dự án **Supabase** cho PostgreSQL và Auth, một tài khoản **Resend** có domain gửi thư đã xác minh, cùng một hộp thư nhận được OTP. |
| Chạy bộ kiểm thử | Node.js, npm và Google Chrome cho kiểm thử trình duyệt. Bộ test tự tạo PostgreSQL tạm và dùng dịch vụ email thử. |
| Vận hành quỹ VNĐ | Tài khoản ngân hàng giữ quỹ và người được cấp quyền đối soát sao kê của tài khoản đó. |
| Thử luồng Web3 | Ví Phantom trên **Solana Devnet** và SOL thử cho khoản chuyển cùng phí mạng. |
| Cho người khác truy cập website | Frontend trên **Vercel**, API trên **Render**, cùng hai dịch vụ Supabase và Resend đã cấu hình. |

## 1. Xem trang chủ trong vài phút

Từ PowerShell, chạy các lệnh sau. Nếu đã có repo trên máy, bắt đầu ở thư mục chứa `package.json` gốc và chạy từ `npm ci`. Trường hợp PowerShell chặn `npm.ps1`, dùng `npm.cmd` thay cho `npm`.

```powershell
git clone https://github.com/hnhngnngocanhhhh/N-Pay.git
cd N-Pay
npm ci
npm run dev
```

Mở [trang chủ N-Pay trên máy](http://127.0.0.1:5173/welcome). Trang giới thiệu dùng được ngay. Để đăng ký tài khoản và lưu dữ liệu quỹ, tiếp tục phần 2.

## 2. Cấu hình tài khoản và email

**Supabase.** Tạo một dự án, bật đăng nhập bằng email và mật khẩu, đặt độ dài mật khẩu tối thiểu là 12 ký tự và tắt **Allow new users to sign up**. N-Pay tự xác minh email rồi dùng Admin API để tạo người dùng. Lấy Project URL, publishable key, secret key và chuỗi kết nối PostgreSQL của cùng dự án. Backend cần quyền tạo schema `npay`, đọc `auth.sessions` và các cột `id`, `email`, `raw_app_meta_data` của `auth.users`. Giữ schema `npay` ngoài danh sách exposed schemas. [Cấu hình Auth](https://supabase.com/docs/guides/auth/general-configuration) · [Kết nối PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Admin API](https://supabase.com/docs/reference/javascript/auth-admin-createuser)

**Resend.** Thêm domain bạn quản lý, cấu hình DNS theo hướng dẫn của Resend và chờ trạng thái **Verified**. Tạo API key có quyền gửi thư. Giá trị `MAIL_FROM` phải là địa chỉ gửi thuộc domain này. [Xác minh domain gửi thư](https://resend.com/docs/dashboard/domains/introduction)

**Tạo hai tệp cấu hình.** Chạy tại thư mục gốc. Các lệnh chỉ tạo tệp còn thiếu.

```powershell
if (!(Test-Path apps/api/.env)) { Copy-Item apps/api/.env.example apps/api/.env }
if (!(Test-Path apps/web/.env.local)) { Copy-Item apps/web/.env.example apps/web/.env.local }
```

### Máy chủ · `apps/api/.env`

| Biến | Điền gì khi chạy local |
| --- | --- |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL của Supabase, gồm mật khẩu DB. Dùng **Session pooler** nếu máy cần IPv4. Mã hóa URL các ký tự đặc biệt trong mật khẩu. |
| `SUPABASE_URL` | Project URL dạng `https://<project-ref>.supabase.co`. |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key của dự án. |
| `SUPABASE_SECRET_KEY` | Secret key hoặc khóa `service_role` dành riêng cho API. |
| `RESEND_API_KEY`, `MAIL_FROM` | Khóa gửi thư và địa chỉ gửi đã cấu hình ở Resend. |
| `OTP_SECRET` | Chuỗi ngẫu nhiên riêng ít nhất 32 ký tự dùng để xác minh OTP. |
| `PORT`, `WEB_ORIGIN` | Giữ giá trị trong tệp mẫu cho local. API dùng cổng `3001` và cho phép web ở cổng `5173`. |
| `DATABASE_CA` | Tùy chọn. Điền CA dạng PEM nếu endpoint DB cần chứng chỉ riêng. |
| `SOLANA_RPC_URL`, `BANK_OPERATOR` | RPC Devnet có mặc định. Chỉ cần đặt `BANK_OPERATOR` trên máy vận hành khi dùng lệnh đối soát hoặc cấp quyền. |

Để tạo `OTP_SECRET` trên Windows, chạy lệnh dưới rồi dán kết quả từ clipboard vào `apps/api/.env`. Hai tệp cấu hình thật đã được Git bỏ qua.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

### Trình duyệt · `apps/web/.env.local`

| Biến | Giá trị |
| --- | --- |
| `VITE_API_URL` | `http://localhost:3001`. Ứng dụng tự nối đường dẫn `/api`. |
| `VITE_SUPABASE_URL` | Cùng giá trị với `SUPABASE_URL`. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Cùng publishable key với API. |

Các biến có tiền tố `VITE_` xuất hiện trong mã gửi tới trình duyệt. Mật khẩu DB, secret key Supabase, khóa Resend và bí mật OTP chỉ đặt phía máy chủ.

## 3. Chạy ứng dụng đầy đủ

**Cửa sổ PowerShell thứ nhất** chạy migration và khởi động API.

```powershell
npm run migrate
npm run api
```

**Cửa sổ thứ hai** chạy frontend từ thư mục gốc. Nếu Vite đang chạy từ bước 1, khởi động lại sau khi sửa tệp môi trường.

```powershell
npm run dev
```

Mở [API health check](http://localhost:3001/healthz). Kết quả `{"status":"ok"}` xác nhận API truy cập được bảng quỹ sau migration. Sau đó mở [đăng ký N-Pay](http://127.0.0.1:5173/signup), nhận OTP 6 chữ số qua email và đặt mật khẩu. Mã có hiệu lực 10 phút, được gửi lại sau 60 giây và khóa sau 5 lần nhập sai.

**Kiểm tra luồng nhiều người dùng.** Đăng nhập bằng tài khoản A, vào **Tổng quan cá nhân → Tạo quỹ**. Sao chép mã quỹ 9 chữ số. Trong một cửa sổ riêng tư, đăng nhập tài khoản B bằng email khác, nhập mã, kiểm tra tên quỹ và bấm **Xác nhận tham gia**. Quỹ mới bắt đầu với số dư bằng 0. Điều phối viên có thể đổi mã hoặc mời đích danh theo email trong ứng dụng.

## 4. Dòng tiền và đối soát

- **Quỹ VNĐ.** Tiền thật nằm trong tài khoản ngân hàng mà nhóm chọn. N-Pay ghi sổ số dư riêng theo thành viên. Thành viên nạp đủ 300.000 ₫ để kích hoạt lần đầu. Số khả dụng bằng số đã ghi sổ trừ phần đang giữ.
- **Hoạt động chung.** Người tạo chọn ít nhất hai thành viên đã kích hoạt. Mỗi người duyệt phần của mình. Đổi số tiền, người nhận, mục đích hoặc danh sách tham gia sẽ tạo phiên bản cần duyệt lại. Khi chốt, API kiểm tra tất cả phần khả dụng trong cùng một giao dịch DB.
- **Khoản vay.** Người thiếu gửi yêu cầu cho một thành viên cụ thể. Khi được duyệt, tiền vay được giữ cho hoạt động đó. Các lần nạp tiếp theo ưu tiên trả nợ theo thứ tự giải ngân. Biên nhận cho biết ai đã được hoàn trả và bao nhiêu được cộng vào số dư.
- **Hủy hoặc rời quỹ.** Người tạo có thể hủy trước khi chốt. Sau khi chốt, việc hủy cần đồng thuận của những người đã cam kết. Rời hoạt động sau chốt giữ nghĩa vụ thanh toán và bị hạn chế tham gia mới trong 168 giờ. Khi rời nhóm, hệ thống kiểm tra nợ, khoản phải thu và phần vốn cần hoàn.

<details>
<summary><strong>VNĐ · Cách ghi nhận một khoản chuyển ngân hàng</strong></summary>

1. Thành viên vào **Quỹ của tôi → Nạp quỹ**, xem phân bổ và lập lệnh. Với ngân hàng và số tài khoản phù hợp, web tạo VietQR ngay trên thiết bị. Người nạp mở ứng dụng ngân hàng, kiểm tra người nhận, số tiền và nội dung chuyển khoản.
2. Trên máy vận hành đã đặt `DATABASE_URL` và `BANK_OPERATOR`, cấp quyền cho đúng thành viên của đúng quỹ. Dùng UUID trong đường dẫn chi tiết nhóm và thành viên. Khi cần thu hồi, thay `grant` bằng `revoke`.
3. Người có quyền mở **Đối soát sao kê**, kiểm tra chiều tiền, tài khoản, số tiền, mã N-Pay và mã giao dịch đã hạch toán. Sau khi xác nhận, hệ thống cập nhật số dư và lưu chứng từ. Việc chuyển tiền ra được thực hiện tại ngân hàng của nhóm.

```text
npm run bank-access -- grant <UUID-nhóm> <UUID-thành-viên>
npm run reconcile -- <UUID-lệnh> inspect
npm run reconcile -- <UUID-lệnh> confirmed <số-đồng> <mã-giao-dịch-ngân-hàng>
```

Hai lệnh cuối dành cho đối soát bằng CLI. Chỉ ghi `confirmed` sau khi có chứng từ khớp, hoặc `failed` sau khi đã xác định thất bại dứt điểm. Nếu ngân hàng chưa có kết quả, giữ lệnh chờ và tra cứu lại cùng mã. Cùng một mã sao kê chỉ được hạch toán một lần. Khi phân bổ thay đổi sau lúc chuyển tiền, người nạp có thể duyệt lại hoặc yêu cầu hoàn về nguồn.

</details>

<details>
<summary><strong>Solana Devnet · Cách xác minh giao dịch thử</strong></summary>

Nhóm có thể chọn lamport trên Devnet khi tạo quỹ. Trần là 300.000 lamport mỗi người, tương ứng 0,0003 SOL. Thành viên liên kết Phantom bằng chữ ký trên thông điệp có thời hạn 5 phút. Khi chuyển, người giữ ví kiểm tra người nhận, số lamport, memo và phí trước khi ký. API lưu giao dịch đã ký trước khi phát và kiểm tra bằng chứng ở mức `finalized` trước khi ghi sổ. Ví nguồn cần đủ SOL thử cho cả số chuyển lẫn phí.

Sổ số dư nằm ở PostgreSQL. Phần Web3 của dự án gồm xác thực quyền kiểm soát ví và xác minh giao dịch Devnet. [Chi tiết luồng ví](docs/ban-giao.md)

</details>

## 5. Chạy kiểm thử

Chạy các lệnh tại thư mục gốc sau `npm ci`.

| Lệnh | Kết quả cần thấy |
| --- | --- |
| `npm test` | Các bài kiểm tra API và nghiệp vụ chạy trên cụm PostgreSQL tạm với dữ liệu riêng. |
| `npm run test:browser` | Chrome chạy luồng đăng ký, tham gia quỹ, giao dịch, biên nhận và đổi ngôn ngữ trên 30 màn hình ở desktop và mobile. Có thể đặt `CHROME_PATH` tới tệp thực thi Chrome. |
| `npm run build` | Vite xuất bản build tĩnh ở `apps/web/dist`. |

Email và phiên đăng nhập trong kiểm thử trình duyệt dùng dịch vụ thay thế. Để nghiệm thu cấu hình thật, dùng hai hộp thư của bạn để xác minh email gửi tới, đăng nhập được và tham gia đúng quỹ trên môi trường đã triển khai.

## 6. Đưa lên môi trường công khai

| Dịch vụ | Cấu hình triển khai |
| --- | --- |
| Supabase | Dùng DB và Auth của môi trường đích, đặt **Site URL** theo domain frontend. |
| Render | Tạo Blueprint từ [render.yaml](render.yaml), điền biến API như ở phần 2. Blueprint tạo `OTP_SECRET`, chạy migration trước khi mở API và kiểm tra `/healthz`. [Tài liệu Render](https://render.com/docs/blueprint-spec) |
| Vercel | Import repo với root là thư mục gốc. [vercel.json](vercel.json) cấu hình build `npm run build:public --workspace @npay/web` và output `apps/web/dist`. Điền đủ 3 biến `VITE_*` trước khi build. [Tài liệu Vercel cho Vite](https://vercel.com/docs/frameworks/frontend/vite) |

Đặt `VITE_API_URL` thành origin HTTPS của API Render, ví dụ `https://<ten-api>.onrender.com`. Điền origin HTTPS của frontend vào `WEB_ORIGIN` trên Render. Danh sách nhiều origin được phân cách bằng dấu phẩy. Khi đổi biến `VITE_*`, build lại frontend.

### Nếu setup bị kẹt

| Hiện tượng | Kiểm tra đầu tiên |
| --- | --- |
| Đăng ký báo thiếu cấu hình | Kiểm tra 3 biến của web, khởi động lại Vite và mở `/healthz` của API. |
| Trình duyệt báo lỗi CORS | So khớp cả giao thức, hostname và cổng trên thanh địa chỉ với `WEB_ORIGIN`. `localhost` và `127.0.0.1` là hai origin khác nhau. |
| `/healthz` lỗi hoặc migration thất bại | Kiểm tra `DATABASE_URL`, quyền tạo schema và CA của kết nối. Chạy lại `npm run migrate` sau khi sửa. |
| Không nhận được OTP | Kiểm tra domain đã xác minh, `MAIL_FROM`, quyền của khóa Resend và nhật ký gửi thư. Kiểm tra thư rác trước khi gửi lại mã. |
| Nạp VNĐ rồi mà lệnh vẫn chờ | Đối chiếu mã chuyển khoản với giao dịch đã hạch toán. Người được cấp quyền cần xác nhận sao kê để sổ quỹ cập nhật. |

## Mã nguồn và tài liệu

| Đường dẫn | Nội dung |
| --- | --- |
| [apps/web](apps/web) | React, Vite, giao diện Việt/Anh, font Be Vietnam Pro và logo Hũ quỹ. |
| [apps/api](apps/api) | Express, xác thực phiên, lệnh tài chính, phân quyền và đối soát. |
| [supabase/migrations](supabase/migrations) | Các migration có phiên bản cho schema `npay`. |
| [apps/api/tests](apps/api/tests) | Kiểm thử nghiệp vụ, API và trình duyệt. |
| [Đặc tả nghiệp vụ](N-Pay_Dac-ta-nghiep-vu.docx) · [Bàn giao](docs/ban-giao.md) · [Ảnh giao diện tham chiếu](design-preview/full/exports) | Quy tắc nghiệp vụ, kịch bản sử dụng và phạm vi đã kiểm chứng. |

Bản Java/H2 trước đây có thể tra trong lịch sử Git. Bản ứng dụng hiện tại khởi tạo tài khoản, ví và số dư mới.

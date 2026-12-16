# Cài đặt và vận hành N-Pay

[Tổng quan dự án](../README.md) · [Đặc tả quỹ trả trước (phiên bản cũ)](../N-Pay_Dac-ta-nghiep-vu.docx)

## Bạn cần chuẩn bị gì?

| Mục tiêu | Cần chuẩn bị |
| --- | --- |
| Xem trang chủ trên máy | Git, Node.js từ **22.12** và npm. |
| Đăng ký, đăng nhập, tạo và tham gia chuyến đi | Một dự án **Supabase** cho PostgreSQL và Auth, một hộp thư Gmail có mật khẩu ứng dụng hoặc tài khoản Resend có tên miền gửi thư đã xác minh, cùng một hộp thư nhận được OTP. |
| Chạy bộ kiểm thử | Node.js, npm và Google Chrome cho kiểm thử trình duyệt. Bộ test tự tạo PostgreSQL tạm và dùng dịch vụ email thử. |
| Đối soát sổ quỹ VNĐ cũ | Tài khoản ngân hàng giữ quỹ và người được cấp quyền đối soát sao kê của tài khoản đó. |
| Cho người khác truy cập website | Frontend trên **Vercel**, API trên **Render**, cùng Supabase và dịch vụ gửi thư đã cấu hình. |

## 1. Xem trang chủ trong vài phút

Từ PowerShell, chạy các lệnh sau. Nếu đã có repo trên máy, bắt đầu ở thư mục chứa `package.json` gốc và chạy từ `npm ci`. Trường hợp PowerShell chặn `npm.ps1`, dùng `npm.cmd` thay cho `npm`.

```powershell
git clone https://github.com/hnhngnngocanhhhh/N-Pay.git
cd N-Pay
npm ci
npm run dev
```

Mở [trang chủ N-Pay trên máy](http://127.0.0.1:5173/welcome). Trang giới thiệu dùng được ngay. Để đăng ký tài khoản và lưu hóa đơn, công nợ, tiếp tục phần 2.

## 2. Cấu hình tài khoản và email

**Supabase.** Tạo một dự án, bật đăng nhập bằng email và mật khẩu, đặt độ dài mật khẩu tối thiểu là 12 ký tự và tắt **Allow new users to sign up**. N-Pay tự xác minh email rồi dùng Admin API để tạo người dùng. Lấy Project URL, publishable key, secret key và chuỗi kết nối PostgreSQL của cùng dự án. Backend cần quyền tạo schema `npay`, đọc `auth.sessions` và các cột `id`, `email`, `raw_app_meta_data` của `auth.users`. Giữ schema `npay` ngoài danh sách exposed schemas. [Cấu hình Auth](https://supabase.com/docs/guides/auth/general-configuration) · [Kết nối PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Admin API](https://supabase.com/docs/reference/javascript/auth-admin-createuser)

**Gmail.** Bật xác minh 2 bước trong tài khoản Google và tạo mật khẩu ứng dụng có tên N-Pay. Trong `apps/api/.env`, đặt `MAIL_PROVIDER=gmail`, `GMAIL_USER` là địa chỉ Gmail và `GMAIL_APP_PASSWORD` là mật khẩu ứng dụng 16 ký tự. API kết nối đến `smtp.gmail.com` qua TLS trên cổng 465. [Mật khẩu ứng dụng Google](https://support.google.com/accounts/answer/185833?hl=vi)

**Resend.** Thêm domain bạn quản lý, cấu hình DNS theo hướng dẫn của Resend và chờ trạng thái **Verified**. Tạo API key có quyền gửi thư. Giá trị `MAIL_FROM` phải là địa chỉ gửi thuộc domain này. [Xác minh domain gửi thư](https://resend.com/docs/dashboard/domains/introduction)

**Tạo hai tệp cấu hình.** Chạy tại thư mục gốc. Các lệnh chỉ tạo tệp còn thiếu.

```powershell
if (!(Test-Path apps/api/.env)) { Copy-Item apps/api/.env.example apps/api/.env }
if (!(Test-Path apps/web/.env.local)) { Copy-Item apps/web/.env.example apps/web/.env.local }
```

Trên Windows, chạy `./scripts/connect-gmail.ps1` trong PowerShell để nhập địa chỉ Gmail và mật khẩu ứng dụng vào hộp thoại trên máy. N-Pay xác thực với Google trước khi lưu vào `apps/api/.env`.

### Máy chủ · `apps/api/.env`

| Biến | Điền gì khi chạy local |
| --- | --- |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL của Supabase, gồm mật khẩu DB. Dùng **Session pooler** nếu máy cần IPv4. Mã hóa URL các ký tự đặc biệt trong mật khẩu. |
| `SUPABASE_URL` | Project URL dạng `https://<project-ref>.supabase.co`. |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key của dự án. |
| `SUPABASE_SECRET_KEY` | Secret key hoặc khóa `service_role` dành riêng cho API. |
| `MAIL_PROVIDER` | Chọn `gmail` hoặc `resend`. Cấu hình cũ mặc định dùng Resend. |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Địa chỉ gửi và mật khẩu ứng dụng khi chọn Gmail. |
| `RESEND_API_KEY`, `MAIL_FROM` | Khóa gửi thư và địa chỉ gửi đã cấu hình ở Resend. |
| `OTP_SECRET` | Chuỗi ngẫu nhiên riêng ít nhất 32 ký tự dùng để xác minh OTP. |
| `PORT`, `WEB_ORIGIN` | Giữ giá trị trong tệp mẫu cho local. API dùng cổng `3001` và cho phép web ở cổng `5173`. |
| `DATABASE_CA` | Tùy chọn. Điền CA dạng PEM nếu endpoint DB cần chứng chỉ riêng. |
| `BANK_OPERATOR` | Tên người vận hành trên máy dùng để đối soát sao kê hoặc cấp quyền đối soát. |

Để tạo `OTP_SECRET` trên Windows, chạy lệnh dưới rồi dán kết quả từ clipboard vào `apps/api/.env`. Hai tệp cấu hình thật đã được Git bỏ qua.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

### Groq AI

1. Tạo khóa ở [Groq Console](https://console.groq.com/keys). Thêm `GROQ_API_KEY` vào `apps/api/.env` hoặc biến môi trường của máy chủ API. Khóa chỉ dùng phía máy chủ. Cả ba tính năng văn bản, ảnh và chép lời dùng chung khóa này.
2. Từ thư mục gốc, chạy `npm run doctor -- --groq` để kiểm tra khóa và danh sách mô hình được cấp. Lệnh này chỉ đọc danh sách mô hình.
3. Chạy `npm run migrate` trên cơ sở dữ liệu cần dùng để tạo bảng đếm lượt `011_ai_usage.sql`, rồi khởi động lại bằng `npm run dev:full`.

| Biến tùy chọn | Mặc định | Công dụng |
| --- | --- | --- |
| `GROQ_TEXT_MODEL` | `openai/gpt-oss-120b` | Hỏi sổ, phân loại, nhập hóa đơn, khớp món và soạn lời nhắc. [JSON có cấu trúc](https://console.groq.com/docs/structured-outputs) |
| `GROQ_VISION_MODEL` | `qwen/qwen3.8-27b` | Đọc ảnh JPEG. Mô hình đang ở giai đoạn preview. [Groq Vision](https://console.groq.com/docs/vision) |
| `GROQ_AUDIO_MODEL` | `whisper-large-v3-turbo` | Chép lời theo ngôn ngữ giao diện. [Groq Speech to Text](https://console.groq.com/docs/speech-to-text) |

- Mở **Trợ lý AI** trong chuyến đi hoặc quỹ nhóm. Khi gửi câu hỏi, Groq nhận câu hỏi, tối đa ba câu hỏi trước và tối đa 80 dòng dữ liệu gồm tên hiển thị, nhãn và số liệu trong sổ. API chỉ dùng ngân sách của người hỏi. Mở từng nguồn để đối chiếu. Chat chỉ tồn tại trong trang hiện tại.
- Chọn **Phân loại với Groq** để nhóm tối đa 100 hóa đơn đã chốt gần nhất theo tiêu đề và tên món. Chuyển giữa **Cả nhóm** và **Của tôi** để xem tổng tính từ sổ. Trong phần ngân sách, nhập số ngày còn lại để chia đều khoản còn dư.
- Trong **Thêm hóa đơn**, nhập “Hai tô phở 45k mỗi tô, trà đá 5k, giảm 10k” hoặc chọn **Đọc ảnh bằng Groq** để gửi ảnh đã nén. Xem lại từng dòng rồi chọn **Áp dụng vào hóa đơn**. Các nút chụp và chọn ảnh trong **Ảnh hóa đơn** dùng OCR tại máy. Trong hóa đơn đang chia, chọn **Chọn món bằng lời với Groq** để khớp mô tả với tên món và suất khả dụng.
- **Ghi âm** cần trình duyệt hỗ trợ MediaRecorder, quyền micrô và HTTPS hoặc localhost. Nghe lại trước khi bấm **Gửi Groq chép lời**. Mỗi đoạn tối đa 60 giây và 2 MB. Có thể sửa bản chép trước khi gửi.
- Trong **Công nợ**, người cần nhận tiền có thể soạn và sao chép lời nhắc khi khoản nợ chưa có giao dịch đang chờ. Groq nhận ngôn ngữ và giọng văn. N-Pay điền số tiền từ sổ và đường dẫn nội bộ.

API kiểm tra thành viên đang hoạt động và giới hạn mỗi tài khoản 12 lượt/phút, 120 lượt/24 giờ. Bảng đếm chỉ lưu mã tài khoản, thời gian và số lượt. Mỗi lần chép lời và mỗi yêu cầu phân tích tính một lượt riêng. Hạn mức tổ chức Groq cũng áp dụng. [Mô hình hiện có](https://console.groq.com/docs/models) · [Hạn mức](https://console.groq.com/docs/rate-limits)

### Trình duyệt · `apps/web/.env.local`

| Biến | Giá trị |
| --- | --- |
| `VITE_API_URL` | `http://localhost:3001`. Ứng dụng tự nối đường dẫn `/api`. |
| `VITE_SUPABASE_URL` | Cùng giá trị với `SUPABASE_URL`. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Cùng publishable key với API. |

Các biến có tiền tố `VITE_` xuất hiện trong mã gửi tới trình duyệt. Mật khẩu DB, secret key Supabase, mật khẩu ứng dụng Gmail, khóa Resend và bí mật OTP chỉ đặt phía máy chủ.

### Khôi phục mật khẩu

Trang **Quên mật khẩu?** dùng dịch vụ Auth của Supabase để gửi liên kết; email OTP đăng ký và thông báo đăng nhập do API N-Pay gửi qua Gmail hoặc Resend. Cấu hình riêng SMTP trong Supabase Auth để gửi thư khôi phục.

Trong Supabase Auth → URL Configuration, đặt Site URL là origin frontend và thêm các Redirect URLs chính xác:

- `http://127.0.0.1:5173/reset-password` cho local (thêm `http://localhost:5173/reset-password` nếu dùng localhost).
- `https://<domain-frontend>/reset-password` cho môi trường thật.

Giữ liên kết xác nhận của Supabase trong mẫu thư **Reset Password**. Sau khi người dùng mở liên kết, N-Pay kiểm tra phiên và cho đặt mật khẩu mới từ 12–128 ký tự. Liên kết hết hạn có nút yêu cầu gửi lại. Màn hình hồ sơ cũng có **Đổi mật khẩu**.

## 3. Chạy ứng dụng đầy đủ

Cách chạy bằng một cửa sổ PowerShell, sau khi điền hai tệp môi trường:

```powershell
npm run doctor
npm run migrate
npm run dev:full
```

`doctor` chỉ kiểm tra cấu hình và không in giá trị bí mật; kết nối thật được kiểm tra khi chạy API và `/healthz`. `dev:full` khởi động frontend có hot reload và API cùng lúc, dừng cả hai bằng Ctrl+C. Khi sửa code API, khởi động lại lệnh này hoặc dùng cách hai cửa sổ bên dưới để bật API watch mode.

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

**Thử với hai tài khoản.** Tài khoản A tạo chuyến đi và chia sẻ mã 9 chữ số. B đăng nhập trong cửa sổ riêng tư, chọn **Tham gia chuyến đi** và nhập mã. A hoặc B có thể thêm hóa đơn, chọn người ứng tiền và những người có mặt.

## 4. Hóa đơn và công nợ chuyến đi

- **Chia sẻ và quản lý chuyến đi:** sao chép liên kết tham gia ngay trong chuyến. Liên kết vẫn giữ mã sau đăng nhập/đăng ký và yêu cầu người nhận xác nhận. Người tạo có thể đổi tên. Trang danh sách tìm được tên không dấu và lọc chuyến đang đi/đã kết thúc.
- **Tìm hóa đơn:** tìm theo tên quán, món hoặc người ứng tiền; lọc hóa đơn đang chọn món, đã tính nợ, đã hủy hoặc có phần của mình. Bộ lọc hóa đơn được giữ trong URL khi tải lại.
- **Sửa hóa đơn:** người đăng hoặc người ứng tiền được sửa khi hóa đơn còn đang chọn món. Mọi lựa chọn cũ bị xóa và các thành viên phải chọn lại; chưa phát sinh công nợ cho đến khi hoàn tất. Ảnh gốc được giữ nếu không thay ảnh mới. Hai lần sửa đồng thời không ghi đè nhau, bản cũ/mới được lưu trong lịch sử API. Không sửa được hóa đơn đã chốt, đã hủy hoặc thuộc chuyến đã kết thúc.

- Nếu bill có ba ly cà phê, đặt **Số suất** là 3 và nhập thành tiền của cả ba ly. Mỗi người chọn đúng số ly mình dùng. Với một nồi lẩu dùng chung, để trống số suất và mỗi người cùng ăn tự đánh dấu món. Mục **Việc chờ bạn** trên tổng quan dẫn tới đúng bill còn thiếu lựa chọn hoặc khoản trả chờ xác nhận.
- Trong **Công nợ → Tài khoản nhận hoàn tiền của tôi**, người nhận có thể thêm, sửa hoặc gỡ tài khoản cho chuyến đi. Tài khoản đã kết nối SePay nhận tự động theo từng lần chuyển có đúng mã. Tài khoản dùng VietQR thông thường vẫn xác nhận thủ công. [Thiết lập SePay và kiểm tra trả từng đợt](sepay.md)

- Chụp hoặc chọn ảnh. OCR tiếng Việt chạy trên thiết bị. Kiểm tra thành tiền từng dòng, phụ thu hoặc giảm giá và tổng in trên bill. Có thể nhập tay nếu ảnh mờ. Web tải worker, WebAssembly và mô hình từ `/assets/ocr/` ở lần sử dụng đầu.
- Mỗi người chọn các món mình dùng. Món dùng chung chia đều cho người chọn. Dòng có số suất được chia theo số suất từng người nhận. Người không dùng món nào có thể xác nhận lựa chọn trống. Khi mọi người đã phản hồi mà vẫn còn món hoặc suất chưa có người nhận, có thể cập nhật lựa chọn để chốt bill.
- Trang **Công nợ** cộng các hóa đơn đã chốt và bù trừ giữa từng cặp. Giao dịch đúng mã trên tài khoản đã bật SePay được ghi theo số thực nhận. Các khoản tiền mặt và khoản trả thủ công chờ người nhận xác nhận.
- Sau khi chốt hoặc hủy các bill mở, người tạo có thể **Kết thúc chuyến đi**. Thành viên vẫn có thể trả phần còn lại, kể cả ghi nhiều khoản trong một lần và theo dõi riêng từng người nhận.
- Mỗi thành viên có thể tự đặt, sửa hoặc bỏ ngân sách riêng. Ảnh được nén thành JPEG, lưu ở PostgreSQL và tải qua API có kiểm tra thành viên. Khi triển khai, áp dụng đủ các migration và cho phép request ảnh tại API tới 1.700 KB.

### Sổ quỹ trả trước đã có từ phiên bản cũ

Mở **Sổ quỹ nhóm và lời mời** để tạo quỹ VNĐ hoặc xem số dư và các khoản cần đối soát của quỹ đã tham gia.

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

## 5. Chạy kiểm thử

Chạy các lệnh tại thư mục gốc sau `npm ci`.

| Lệnh | Kết quả cần thấy |
| --- | --- |
| `npm test` | Các bài kiểm tra API và nghiệp vụ chạy trên cụm PostgreSQL tạm với dữ liệu riêng. |
| `npm run test:browser` | Chrome kiểm tra đọc ảnh OCR, chọn món bằng hai tài khoản, xác nhận trả nợ, cùng các màn hình sổ quỹ trước đây ở desktop và mobile. Có thể đặt `CHROME_PATH` tới tệp thực thi Chrome. |
| `npm run build` | Vite xuất bản build tĩnh ở `apps/web/dist`. |

Email và phiên đăng nhập trong kiểm thử trình duyệt dùng dịch vụ thay thế. Để nghiệm thu cấu hình thật, dùng hai hộp thư của bạn để xác minh email gửi tới, đăng nhập được và tham gia đúng chuyến đi trên môi trường đã triển khai.

## 6. Đưa lên môi trường công khai

**Chạy cả web và API trên Vercel.** Đặt `VITE_API_URL=/`, hai biến Supabase công khai của web và các biến máy chủ ở phần 2 trong môi trường Production của dự án. Đặt `WEB_ORIGIN` thành origin HTTPS chính thức. Hàm `api/router.js` phục vụ `/api/*` và `/healthz`. Chạy migration cho DB đích trước khi phát hành. Kiểm tra `/healthz`, trang đăng ký và luồng gửi OTP trên domain công khai.

**Chạy API riêng trên Render.** Khi tách API ra khỏi Vercel, dùng các thiết lập dưới đây.

Gmail SMTP cần máy chủ cho phép kết nối ra cổng 465. Gói Free trong `render.yaml` chặn cổng này. [Giới hạn mạng của Render Free](https://render.com/docs/free)

| Dịch vụ | Cấu hình triển khai |
| --- | --- |
| Supabase | Dùng DB và Auth của môi trường đích, đặt **Site URL** theo domain frontend. |
| Render | Tạo Blueprint từ [render.yaml](../render.yaml), điền biến API như ở phần 2. Blueprint tạo `OTP_SECRET`, chạy migration trước khi mở API và kiểm tra `/healthz`. [Tài liệu Render](https://render.com/docs/blueprint-spec) |
| Vercel | Import repo với root là thư mục gốc. [vercel.json](../vercel.json) cấu hình build `npm run build:public --workspace @npay/web` và output `apps/web/dist`. Điền đủ 3 biến `VITE_*` trước khi build. [Tài liệu Vercel cho Vite](https://vercel.com/docs/frameworks/frontend/vite) |

Đặt `VITE_API_URL` thành origin HTTPS của API Render, ví dụ `https://<ten-api>.onrender.com`. Điền origin HTTPS của frontend vào `WEB_ORIGIN` trên Render. Danh sách nhiều origin được phân cách bằng dấu phẩy. Khi đổi biến `VITE_*`, build lại frontend.

### Xác thực biên nhận trên Solana

Sau khi hóa đơn được chốt, API lưu mã băm và giá trị ngẫu nhiên riêng của biên nhận trong PostgreSQL. Ví phí của N-Pay ký một giao dịch Memo trên Solana Devnet bằng SOL thử nghiệm. Thành viên mở hóa đơn và chọn **Kiểm tra biên nhận** để đối chiếu nội dung, phần chia và ảnh gốc với giao dịch đã đạt `finalized`. Với hóa đơn đã chốt trước khi có tính năng, lần kiểm tra đầu tiên ghi bằng chứng cho nội dung còn lưu tại thời điểm đó. Người nhận hoặc SePay xác nhận việc thanh toán.

- Chạy migration 009 trước khi triển khai API. Cấu hình secret **RECEIPT_SOLANA_SEED** ở backend bằng seed Ed25519 32 byte mã hóa base64 của ví phí riêng. Địa chỉ công khai của ví nằm tại [điểm tra cứu ví ký](https://nnn-pay.cv/api/receipt-issuer). Khi thay khóa, giữ địa chỉ công khai của các ví ký cũ trong **RECEIPT_PREVIOUS_ISSUERS**, phân cách bằng dấu phẩy.
- Người vận hành lấy SOL thử nghiệm cho ví phí từ [Solana Devnet Faucet](https://faucet.solana.com/). API kiểm tra mã định danh của Devnet trước khi xử lý giao dịch, cho phép tối đa 100 lần cấp chữ ký trong 24 giờ và tối đa 5.000 lamport thử nghiệm cho một chữ ký. Thành viên tiếp tục dùng VNĐ. **RECEIPT_SOLANA_RPC** có thể trỏ đến một RPC HTTPS khác của Devnet.
- API xử lý hàng đợi ngay sau khi chốt. Nút kiểm tra có thể tiếp tục giao dịch đang chờ. Vercel Cron yêu cầu **CRON_SECRET** và thử lại các biên nhận đến hạn hằng ngày. Mã ngẫu nhiên, ảnh và dữ liệu chi tiết chỉ được đọc trên máy chủ.
- Kiểm thử tích hợp dùng PostgreSQL tạm và Solana validator cục bộ. Với Solana CLI, Python và `solders` đã cài, chạy `python -B apps/api/tests/receipt-proof/run_integrated.py` từ thư mục gốc.

### Kết nối xác minh CCCD

Chạy migration 010 và cấu hình **DIDIT_API_KEY**, **DIDIT_WORKFLOW_ID** trên máy chủ. Dùng ứng dụng Didit live, cấp quyền tạo, đọc quyết định và xóa phiên. Cấu hình workflow cho căn cước Việt Nam, kiểm tra người thật và đối chiếu khuôn mặt. Cho phép URL trả về `/identity` trên origin đầu tiên trong **WEB_ORIGIN**. Cấu hình thời hạn lưu tối thiểu bên Didit và tắt lưu mẫu sinh trắc. [Tạo phiên](https://docs.didit.me/sessions-api/create-session) · [Thời hạn lưu](https://docs.didit.me/console/data-retention)

Thành viên chọn **Tài khoản của tôi → Xác minh CCCD** và đồng ý trước khi sang Didit. N-Pay đọc quyết định bằng API máy chủ, đối chiếu mã phiên, workflow, tham chiếu người dùng và các kiểm tra bắt buộc. N-Pay chỉ lưu trạng thái cùng siêu dữ liệu vận hành của phiên. Ảnh, số căn cước và kết quả thô không ghi vào cơ sở dữ liệu, nhật ký hay Solana. Người cùng chuyến chỉ thấy nhãn **Đã xác minh**. Sau khi lưu kết quả, API yêu cầu Didit xóa phiên và mẫu sinh trắc bằng `privacy_erasure`. Tác vụ định kỳ thử lại khi nhà cung cấp gián đoạn và đóng các phiên dở quá 7 ngày. [Quyết định](https://docs.didit.me/sessions-api/retrieve-session) · [Xóa phiên](https://docs.didit.me/sessions-api/delete-session)

### Nếu setup bị kẹt

| Hiện tượng | Kiểm tra đầu tiên |
| --- | --- |
| Đăng ký báo thiếu cấu hình | Kiểm tra 3 biến của web, khởi động lại Vite và mở `/healthz` của API. |
| Trình duyệt báo lỗi CORS | So khớp cả giao thức, hostname và cổng trên thanh địa chỉ với `WEB_ORIGIN`. `localhost` và `127.0.0.1` là hai origin khác nhau. |
| `/healthz` lỗi hoặc migration thất bại | Kiểm tra `DATABASE_URL`, quyền tạo schema và CA của kết nối. Chạy lại `npm run migrate` sau khi sửa. |
| Không nhận được OTP | Với Gmail, kiểm tra mật khẩu ứng dụng và kết nối SMTP cổng 465 từ máy chủ. Với Resend, kiểm tra tên miền, địa chỉ gửi và quyền của khóa. Kiểm tra thư rác trước khi gửi lại mã. |
| Nạp VNĐ rồi mà lệnh vẫn chờ | Đối chiếu mã chuyển khoản với giao dịch đã hạch toán. Người được cấp quyền cần xác nhận sao kê để sổ quỹ cập nhật. |

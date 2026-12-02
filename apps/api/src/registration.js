import {
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { check, label, transaction } from "./db.js";

export async function sendEmail({ to, subject, text }) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM,
      to: [to],
      subject,
      text,
    }),
    signal: AbortSignal.timeout(9000),
  });
  check(response.ok, "Dịch vụ email chưa gửi được thư.", 503);
}
async function provision(email, password, attempt, displayName) {
  const key = process.env.SUPABASE_SECRET_KEY;
  const r = await fetch(
    new URL("/auth/v1/admin/users", process.env.SUPABASE_URL),
    {
      method: "POST",
      headers: {
        apikey: key,
        ...(key.startsWith("eyJ") ? { Authorization: "Bearer " + key } : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: displayName },
        app_metadata: { npay_registration: attempt },
      }),
      signal: AbortSignal.timeout(10000),
    },
  );
  check(
    r.ok,
    "Chưa thể tạo tài khoản. Kiểm tra cấu hình hoặc đăng nhập nếu email đã đăng ký.",
    r.status >= 500 ? 503 : 409,
  );
}
export function registrationRoutes(
  app,
  pool,
  {
    mail = sendEmail,
    createUser = provision,
    secret = process.env.OTP_SECRET,
  } = {},
) {
  const digest = (...v) =>
    createHmac("sha256", secret).update(v.join("\0")).digest("hex");
  const valid = (value, hash) =>
    typeof hash === "string" &&
    timingSafeEqual(Buffer.from(value), Buffer.from(hash));
  app.post("/api/registration/:step", async (req, res) => {
    res.set("Cache-Control", "no-store");
    check(secret?.length >= 32, "Chưa cấu hình dịch vụ xác thực.", 503);
    const email = label(req.body.email, "email", 254).toLowerCase();
    check(
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      "Địa chỉ email không hợp lệ.",
      422,
    );
    const { step } = req.params;
    const result = await transaction(pool, async (db) => {
      await db.query("select pg_advisory_xact_lock(hashtextextended($1,7))", [
        email,
      ]);
      const row = (
        await db.query(
          "select * from npay.registrations where email=$1 for update",
          [email],
        )
      ).rows[0];
      if (step === "send") {
        check(
          !row || Date.now() - row.sent_at >= 60000,
          "Chờ 60 giây trước khi xin mã mới.",
          429,
        );
        const quota = await db.query(
          `insert into npay.email_limits values($1,now(),1) on conflict(source) do update set
     requests=case when npay.email_limits.starts<now()-interval '1 hour' then 1 else npay.email_limits.requests+1 end,
     starts=case when npay.email_limits.starts<now()-interval '1 hour' then now() else npay.email_limits.starts end returning requests`,
          [digest(req.ip)],
        );
        check(
          quota.rows[0].requests <= 20,
          "Đã đạt giới hạn gửi thư. Hãy thử lại sau.",
          429,
        );
        const exists = await db.query(
          "select 1 from auth.users where lower(email)=$1",
          [email],
        );
        if (exists.rowCount) return { sent: true };
        const attempt = randomUUID(),
          code = String(randomInt(1000000)).padStart(6, "0");
        await db.query(
          `insert into npay.registrations values($1,$2,$3,null,now(),now()+interval '10 minutes',0)
    on conflict(email) do update set attempt_id=excluded.attempt_id,code_hash=excluded.code_hash,proof_hash=null,sent_at=now(),expires=excluded.expires,failures=0`,
          [email, attempt, digest(attempt, code)],
        );
        await mail({
          to: email,
          subject: "Mã xác minh tài khoản N-Pay",
          text: "Mã của bạn là " + code + ". Mã có hiệu lực 10 phút.",
        });
        return { sent: true };
      }
      check(
        row && row.expires > new Date(),
        "Mã hoặc phiên xác minh đã hết hạn.",
        410,
      );
      if (step === "verify") {
        check(
          row.failures < 5 && row.code_hash,
          "Vui lòng yêu cầu mã mới.",
          429,
        );
        if (
          !valid(digest(row.attempt_id, String(req.body.token)), row.code_hash)
        ) {
          await db.query(
            "update npay.registrations set failures=failures+1 where email=$1",
            [email],
          );
          return { invalid: true };
        }
        const proof = randomBytes(32).toString("hex");
        await db.query(
          "update npay.registrations set proof_hash=$2,code_hash=null,expires=now()+interval '10 minutes' where email=$1",
          [email, digest(proof)],
        );
        return { proof };
      }
      check(step === "finish", "Không tìm thấy bước đăng ký.", 404);
      check(
        valid(digest(String(req.body.proof)), row.proof_hash),
        "Phiên xác minh không hợp lệ.",
        403,
      );
      const password = req.body.password;
      check(
        typeof password === "string" &&
          password.length >= 12 &&
          password.length <= 128,
        "Mật khẩu phải dài 12–128 ký tự.",
        422,
      );
      const existing = (
        await db.query(
          "select raw_app_meta_data from auth.users where lower(email)=$1",
          [email],
        )
      ).rows[0];
      if (existing)
        check(
          existing.raw_app_meta_data?.npay_registration === row.attempt_id,
          "Email này đã có tài khoản.",
        );
      else
        await createUser(
          email,
          password,
          row.attempt_id,
          req.body.name ? label(req.body.name, "tên hiển thị", 70) : undefined,
        );
      await db.query("delete from npay.registrations where email=$1", [email]);
      return { created: true };
    });
    check(!result.invalid, "Mã xác minh không đúng.", 422);
    res.json(result);
  });
}
export async function notifyLogin(pool, user, mail = sendEmail) {
  if (!user.session) return;
  const r = await pool.query(
    "insert into npay.login_notices(session_id) values($1) on conflict do nothing",
    [user.session],
  );
  if (r.rowCount)
    await mail({
      to: user.email,
      subject: "Có lần đăng nhập vào N-Pay",
      text:
        "Tài khoản của bạn vừa đăng nhập N-Pay lúc " +
        new Date().toISOString() +
        ".",
    });
}

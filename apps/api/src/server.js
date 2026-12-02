import { authenticate } from "./session.js";
import { connect } from "./db.js";
import { createApp } from "./http.js";
import { startReconciliation } from "./poll.js";
const pool = connect(),
  base = process.env.SUPABASE_URL,
  key = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!base || !key || !process.env.WEB_ORIGIN)
  throw Error("Cần SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY và WEB_ORIGIN.");
for (const name of [
  "SUPABASE_SECRET_KEY",
  "RESEND_API_KEY",
  "MAIL_FROM",
  "OTP_SECRET",
])
  if (!process.env[name]) throw Error("Thiếu " + name);
const app = createApp(pool, (token) => authenticate(pool, token, base, key), {
  origins: process.env.WEB_ORIGIN.split(",").map((s) => s.trim()),
});
const stopPolling = startReconciliation(pool);
const server = app.listen(Number(process.env.PORT || 3001), "0.0.0.0", () =>
  console.log("N-Pay API ready"),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopPolling();
    server.close(() => pool.end());
  });

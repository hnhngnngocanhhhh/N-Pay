import nodemailer from "nodemailer";
import { Problem } from "./db.js";

export function mailConfigurationIssue(env) {
  const provider = env.MAIL_PROVIDER?.trim() || "resend";
  if (provider === "gmail") {
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.GMAIL_USER || ""))
      return "Cần địa chỉ Gmail hợp lệ trong GMAIL_USER.";
    if (
      !/^[a-zA-Z0-9]{16}$/.test(
        (env.GMAIL_APP_PASSWORD || "").replace(/ /g, ""),
      )
    )
      return "Cần mật khẩu ứng dụng Google 16 ký tự trong GMAIL_APP_PASSWORD.";
    return null;
  }
  if (provider !== "resend") return "MAIL_PROVIDER phải là gmail hoặc resend.";
  if (!env.RESEND_API_KEY?.trim() || !env.MAIL_FROM?.trim())
    return "Resend cần RESEND_API_KEY và MAIL_FROM.";
  return null;
}

export function gmailTransport(env) {
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: env.GMAIL_USER,
      pass: env.GMAIL_APP_PASSWORD.replace(/ /g, ""),
    },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 9000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

export async function sendEmail({ to, subject, text }) {
  const env = process.env;
  if (env.MAIL_PROVIDER?.trim() === "gmail") {
    try {
      await gmailTransport(env).sendMail({
        from: { name: "N-Pay", address: env.GMAIL_USER },
        to: { address: to, name: "" },
        subject,
        text,
      });
      return;
    } catch {
      throw new Problem("Dịch vụ email chưa gửi được thư.", 503);
    }
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Problem("Dịch vụ email chưa gửi được thư.", 503);
}

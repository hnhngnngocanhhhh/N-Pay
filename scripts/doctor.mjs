import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { mailConfigurationIssue } from "../apps/api/src/mail.js";
import { groqModels } from "../apps/api/src/ai/groq.js";

export const root = fileURLToPath(new URL("../", import.meta.url));
async function readEnv(paths) {
  const values = {};
  for (const path of paths) {
    try {
      Object.assign(
        values,
        parseEnv(await readFile(resolve(root, path), "utf8")),
      );
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return { ...values, ...process.env };
}

export async function inspectConfiguration() {
  const api = await readEnv(["apps/api/.env"]);
  const web = await readEnv([
    "apps/web/.env",
    "apps/web/.env.local",
    "apps/web/.env.development",
    "apps/web/.env.development.local",
  ]);
  const issues = [];
  if (web.VITE_GROQ_API_KEY?.trim())
    issues.push(
      "Hãy bỏ VITE_GROQ_API_KEY và đặt GROQ_API_KEY trong apps/api/.env.",
    );
  for (const name of [
    "DATABASE_URL",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SECRET_KEY",
    "OTP_SECRET",
    "WEB_ORIGIN",
  ])
    if (!api[name]?.trim()) issues.push(`apps/api/.env: thiếu ${name}`);
  const mailIssue = mailConfigurationIssue(api);
  if (mailIssue) issues.push("apps/api/.env: " + mailIssue);
  for (const name of [
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_PUBLISHABLE_KEY",
    "VITE_API_URL",
  ])
    if (!web[name]?.trim()) issues.push(`apps/web/.env.local: thiếu ${name}`);
  if (api.OTP_SECRET && api.OTP_SECRET.length < 32)
    issues.push("OTP_SECRET cần ít nhất 32 ký tự.");
  function url(value, label, protocols) {
    if (!value) return;
    try {
      const parsed = new URL(value);
      if (!protocols.includes(parsed.protocol)) throw Error();
      return parsed;
    } catch {
      issues.push(`${label}: URL không hợp lệ.`);
    }
  }
  url(api.DATABASE_URL, "DATABASE_URL", ["postgres:", "postgresql:"]);
  const apiAuth = url(api.SUPABASE_URL, "SUPABASE_URL", ["https:", "http:"]);
  const webAuth = url(web.VITE_SUPABASE_URL, "VITE_SUPABASE_URL", [
    "https:",
    "http:",
  ]);
  url(web.VITE_API_URL, "VITE_API_URL", ["https:", "http:"]);
  if (
    apiAuth &&
    webAuth &&
    apiAuth.href.replace(/\/$/, "") !== webAuth.href.replace(/\/$/, "")
  )
    issues.push("Web và API phải sử dụng cùng một dự án Supabase.");
  for (const origin of (api.WEB_ORIGIN || "").split(",").filter(Boolean)) {
    const parsed = url(origin.trim(), "WEB_ORIGIN", ["https:", "http:"]);
    if (parsed && parsed.origin !== origin.trim())
      issues.push(
        "WEB_ORIGIN chỉ chứa origin, không thêm đường dẫn hoặc dấu / cuối.",
      );
  }
  if (web.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_secret_"))
    issues.push(
      "VITE_SUPABASE_PUBLISHABLE_KEY phải là publishable key, không phải secret key.",
    );
  return issues;
}

async function checkGroq() {
  const env = await readEnv(["apps/api/.env"]);
  const key = env.GROQ_API_KEY?.trim();
  if (!key) {
    console.log("Thiếu GROQ_API_KEY trong apps/api/.env.");
    return false;
  }
  try {
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (!response.ok) {
      console.log(
        "Groq trả về HTTP " +
          response.status +
          ". Hãy kiểm tra khóa và hạn mức.",
      );
      return false;
    }
    const { data } = await response.json();
    const available = new Set(data.map((model) => model.id));
    const missing = Object.entries(groqModels(env))
      .filter(([, model]) => !available.has(model))
      .map(([role]) => role);
    if (missing.length) {
      console.log("Groq chưa liệt kê mô hình cho " + missing.join(", ") + ".");
      return false;
    }
    console.log(
      "Groq đã nhận khóa và liệt kê đủ mô hình văn bản, ảnh và giọng nói.",
    );
    return true;
  } catch {
    console.log("Chưa đọc được danh sách mô hình từ Groq.");
    return false;
  }
}

export async function doctor() {
  const issues = await inspectConfiguration();
  console.log("N-Pay · kiểm tra cấu hình cục bộ (không in giá trị bí mật)");
  if (issues.length) {
    issues.forEach((issue) => console.log("  - " + issue));
    console.log(
      "Xem docs/cai-dat.md; sau khi cấu hình, chạy npm run migrate rồi npm run dev:full.",
    );
    return false;
  }
  console.log("Cấu hình đầy đủ. Chạy npm run migrate rồi npm run dev:full.");
  console.log(
    "Kiểm tra kết nối DB và dịch vụ thật khi khởi động. Cho phép URL /reset-password trong Supabase Auth.",
  );
  return true;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const success = process.argv.includes("--groq")
    ? await checkGroq()
    : await doctor();
  process.exitCode = success ? 0 : 1;
}

// Receives the two fields from the local Windows credential dialog over stdin.
import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import {
  gmailTransport,
  mailConfigurationIssue,
} from "../apps/api/src/mail.js";

async function save() {
  let input = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) input += chunk;
  const { user, password } = JSON.parse(input);
  const fields = {
    MAIL_PROVIDER: "gmail",
    GMAIL_USER: user.trim(),
    GMAIL_APP_PASSWORD: password.replace(/ /g, ""),
  };
  const issue = mailConfigurationIssue(fields);
  if (issue) throw Error(issue);
  try {
    await gmailTransport(fields).verify();
  } catch {
    throw Error(
      "Google chưa xác nhận đăng nhập SMTP. Kiểm tra địa chỉ và mật khẩu ứng dụng.",
    );
  }

  const path = new URL("../apps/api/.env", import.meta.url);
  const original = await readFile(path, "utf8");
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  const lines = original
    .split(/\r?\n/)
    .filter(
      (line) =>
        !/^\s*(?:export\s+)?(?:MAIL_PROVIDER|GMAIL_USER|GMAIL_APP_PASSWORD)\s*=/.test(
          line,
        ),
    );
  if (lines.at(-1) !== "") lines.push("");
  const updated =
    lines.join(newline) +
    Object.entries(fields)
      .map(([key, value]) => key + "=" + JSON.stringify(value))
      .join(newline) +
    newline;
  const before = parseEnv(original),
    after = parseEnv(updated);
  if (
    Object.entries({ ...before, ...fields }).some(
      ([key, value]) => after[key] !== value,
    )
  )
    throw Error("Vui lòng kiểm tra định dạng apps/api/.env trước khi lưu.");
  const temp = new URL(".env." + randomUUID() + ".tmp", path);
  try {
    await writeFile(temp, updated, { flag: "wx", mode: 0o600 });
    if ((await readFile(path, "utf8")) !== original)
      throw Error("Cấu hình vừa thay đổi. Vui lòng thử lại.");
    await rename(temp, path);
  } finally {
    await unlink(temp).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

try {
  await save();
  console.log("Gmail đã xác thực SMTP và cấu hình đã lưu.");
} catch (error) {
  // Report only controlled configuration errors. Inputs can contain credentials.
  console.error(
    error instanceof SyntaxError || error.code
      ? "Chưa thể đọc hoặc lưu cấu hình Gmail."
      : error.message,
  );
  process.exitCode = 1;
}

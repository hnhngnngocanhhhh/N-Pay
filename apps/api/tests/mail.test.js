import test from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { mailConfigurationIssue, sendEmail } from "../src/mail.js";

test("Gmail configuration and delivery use the selected mailbox and surface SMTP failures", async (t) => {
  const env = {
    MAIL_PROVIDER: "gmail",
    GMAIL_USER: "sender@example.invalid",
    GMAIL_APP_PASSWORD: "aaaa bbbb cccc dddd",
  };
  assert.equal(mailConfigurationIssue(env), null);
  assert.ok(mailConfigurationIssue({ ...env, GMAIL_APP_PASSWORD: "" }));
  assert.ok(mailConfigurationIssue({ ...env, GMAIL_USER: "" }));
  assert.ok(mailConfigurationIssue({ MAIL_PROVIDER: "other" }));
  assert.equal(
    mailConfigurationIssue({
      RESEND_API_KEY: "test",
      MAIL_FROM: env.GMAIL_USER,
    }),
    null,
  );
  const original = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const name of Object.keys(env)) {
      if (original[name] === undefined) delete process.env[name];
      else process.env[name] = original[name];
    }
  });
  const notice = {
    to: "member@example.invalid",
    subject: "Xác minh",
    text: "Mã thử",
  };
  let delivered;
  const transport = t.mock.method(nodemailer, "createTransport", (options) => {
    assert.equal(options.host, "smtp.gmail.com");
    assert.equal(options.port, 465);
    assert.equal(options.secure, true);
    assert.deepEqual(options.auth, {
      user: env.GMAIL_USER,
      pass: "aaaabbbbccccdddd",
    });
    return {
      sendMail: async (message) => {
        delivered = message;
      },
    };
  });
  await sendEmail(notice);
  assert.deepEqual(delivered, {
    ...notice,
    to: { address: notice.to, name: "" },
    from: { address: env.GMAIL_USER, name: "N-Pay" },
  });
  transport.mock.mockImplementation(() => ({
    sendMail: async () => {
      throw Error("SMTP authentication error");
    },
  }));
  await assert.rejects(sendEmail(notice), {
    status: 503,
    message: "Dịch vụ email chưa gửi được thư.",
  });
});

import { authenticate } from "./session.js";
import { createApp } from "./http.js";
import { mailConfigurationIssue } from "./mail.js";
import { receiptChain } from "./receipt-chain.js";

export function configuredApp(pool, options = {}) {
  const env = process.env;
  for (const name of [
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SECRET_KEY",
    "WEB_ORIGIN",
    "OTP_SECRET",
  ])
    if (!env[name]) throw Error("Thiếu " + name);
  const issue = mailConfigurationIssue(env);
  if (issue) throw Error(issue);
  return createApp(
    pool,
    (token) =>
      authenticate(pool, token, env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY),
    {
      chain: receiptChain(),
      ...options,
      origins: env.WEB_ORIGIN.split(",").map((origin) => origin.trim()),
    },
  );
}

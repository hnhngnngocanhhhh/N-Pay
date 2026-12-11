import { loadEnv } from "vite";

const config = loadEnv("production", process.cwd(), "VITE_");
for (const name of ["VITE_API_URL", "VITE_SUPABASE_URL"]) {
  if (name === "VITE_API_URL" && config[name] === "/") continue;
  let url;
  try {
    url = new URL(config[name]);
  } catch {}
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  )
    throw new Error(
      "Đặt " + name + " thành origin HTTPS của dịch vụ công khai.",
    );
}
const key = config.VITE_SUPABASE_PUBLISHABLE_KEY || "";
let role;
try {
  role = JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role;
} catch {}
if (
  !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) &&
  !(key.split(".").length === 3 && role === "anon")
)
  throw new Error(
    "VITE_SUPABASE_PUBLISHABLE_KEY phải là publishable key hoặc anon key.",
  );

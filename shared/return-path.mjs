// Only application paths may be used after authentication.
export function returnPath(value, fallback = "/") {
  if (
    typeof value !== "string" ||
    !/^\/(?!\/)/.test(value) ||
    /[\\\u0000-\u0020]/.test(value)
  )
    return fallback;
  const url = new URL(value, "https://npay.invalid");
  if (
    url.origin !== "https://npay.invalid" ||
    url.pathname.startsWith("//") ||
    /^\/(login|signup|verify|password|forgot-password|reset-password)(\/|$)/.test(
      url.pathname,
    )
  )
    return fallback;
  return url.pathname + url.search + url.hash;
}

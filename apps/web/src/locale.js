import en from "./en.json";
import errors from "./errors.en.json";
export const locale =
  localStorage.getItem("npay-language") === "en" ? "en" : "vi";
document.documentElement.lang = locale;
export function tr(value) {
  if (locale === "vi" || typeof value !== "string") return value;
  const key = value.trim(),
    translation = en[key] || errors[key];
  if (typeof translation === "string") return value.replace(key, translation);
  const limit = key.match(/^(.+) chỉ còn có thể nhận (\d+) đơn vị\.$/);
  if (limit)
    return limit[1] + " can receive up to " + limit[2] + " more units.";
  return value;
}
export function switchLanguage() {
  localStorage.setItem("npay-language", locale === "vi" ? "en" : "vi");
  window.location.reload();
}

import { tr } from "./locale";

export async function jsonRequest(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    throw Error(
      tr(
        error.name === "TimeoutError" || error.name === "AbortError"
          ? "Kết nối quá thời gian. Kiểm tra dữ liệu hiện tại rồi thử lại."
          : "Không thể kết nối máy chủ. Kiểm tra mạng rồi thử lại.",
      ),
    );
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw Error(
      tr("Máy chủ trả về dữ liệu không hợp lệ. Vui lòng thử lại sau."),
    );
  }
  return { response, result };
}

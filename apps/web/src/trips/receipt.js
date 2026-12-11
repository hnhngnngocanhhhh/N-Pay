// Vietnamese receipts usually print the line total in the rightmost column.
export function parseReceipt(text) {
  const items = [];
  let total = null,
    adjustment = 0,
    title = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const plain = line
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/đ/gi, "d")
      .toLowerCase();
    const price = line.match(
      /(-?(?:\d{1,3}(?:[.,]\d{3})+|\d{1,3}(?: \d{3})+|\d+))(?:[.,]00)?\s*(?:₫|đ|vnd|d)?\s*$/i,
    );
    if (!price) {
      if (
        !title &&
        /\p{L}/u.test(line) &&
        !/hoa don|receipt|invoice/.test(plain)
      )
        title = line;
      continue;
    }
    const n = Number(price[1].replace(/[., ]/g, ""));
    if (!Number.isSafeInteger(n) || n === 0 || Math.abs(n) > 2147483647)
      continue;
    if (
      /tam tinh|sub\s*total|tong tien hang|tong so luong|khach (dua|tra)|tien (mat|thua|tra lai)|chuyen khoan|so tai khoan|thanh toan (bang|qua)|^tien the\b|^vietqr\b|change|cash|dia chi|mst|dien thoai|hotline|tel:|ngay |so hd|so bill|hoa don so|ma hd|tien khach/.test(
        plain,
      )
    )
      continue;
    if (
      /tong cong|tong tien|thanh toan|grand total|^total\b|phai tra|^tong\s/.test(
        plain,
      )
    ) {
      total = n;
      continue;
    }
    if (/giam gia|chiet khau|discount/.test(plain)) {
      adjustment -= Math.abs(n);
      continue;
    }
    if (/phu thu|phi dich vu|service charge|vat|thue/.test(plain)) {
      adjustment += n;
      continue;
    }
    const prefix = line.slice(0, price.index).trim();
    // Trust a quantity only when the printed unit price confirms the line total.
    const columns = prefix.match(
      /\s+(\d{1,3})\s*(?:[x×]\s*|\s+)(\d{1,3}(?:[.,]\d{3})+|\d+)$/i,
    );
    const units = columns && Number(columns[1]);
    const counted =
      units > 1 && units * Number(columns[2].replace(/[.,]/g, "")) === n;
    const name = (counted ? prefix.slice(0, columns.index) : prefix)
      .trim()
      .replace(/\s+(?:\d+[.,]?\d*\s*[x×]\s*)?\d{1,3}(?:[.,]\d{3})+\s*$/, "")
      .replace(/\s+\d+\s*$/, "")
      .trim();
    if (n > 0 && /\p{L}/u.test(name))
      items.push({ name, amount: n, ...(counted ? { units } : {}) });
  }
  return { title, items, total, adjustment };
}

export async function receiptPhoto(file) {
  if (!file || file.size > 20 * 1024 * 1024)
    throw Error("Chọn ảnh nhỏ hơn 20 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw Error("Không đọc được ảnh. Hãy chọn JPEG, PNG hoặc WebP.");
    });
    const scale = Math.min(1, 2200 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.86, 0.7, 0.5, 0.3]) {
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.length < 1600000) return data;
    }
    throw Error("Ảnh quá lớn. Hãy cắt sát phần hóa đơn.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readReceipt(photo, onProgress) {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  const path = location.origin + "/assets/ocr";
  let worker,
    stopped = false,
    timer,
    fail;
  const interrupted = new Promise((_, reject) => {
    fail = () => reject(Error("Chưa đọc được ảnh tự động."));
    timer = setTimeout(fail, 120000);
  });
  async function recognize() {
    worker = await createWorker("vie", OEM.LSTM_ONLY, {
      workerPath: path + "/worker.min.js",
      corePath: path + "/tesseract-core-lstm.wasm.js",
      langPath: path,
      errorHandler: fail,
      logger: (info) => {
        if (!stopped && info.status === "recognizing text")
          onProgress(Math.round(info.progress * 100));
      },
    });
    if (stopped) return worker.terminate();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const { data } = await worker.recognize(photo);
    return parseReceipt(data.text);
  }
  try {
    return await Promise.race([recognize(), interrupted]);
  } finally {
    stopped = true;
    clearTimeout(timer);
    if (worker) await worker.terminate();
  }
}

const moneyPattern = String.raw`-?(?:\d{1,3}(?:[.,]\d{3})+|\d{1,3}(?: \d{3})+|\d+)(?:[.,]00)?`;
const endPrice = new RegExp(
  `(?:^|[\\s:])(${moneyPattern})\\s*(?:₫|đ|vnd|d)?$`,
  "i",
);
const unitThenCount = new RegExp(
  `(?:^|\\s)(${moneyPattern})\\s*[x×]\\s*(\\d{1,3})$`,
  "i",
);
const countThenUnit = new RegExp(
  `(?:^|\\s)(\\d{1,3})\\s*(?:[x×]\\s*|\\s+)(${moneyPattern})$`,
  "i",
);
const itemNumber = /^\d{1,3}[.)](?!\d)\s*/;

function dong(value) {
  return Number(value.replace(/[.,]00$/, "").replace(/[., ]/g, ""));
}

// Match a printed quantity in either column order. The total always comes
// from the rightmost column, even when the printed multiplication disagrees.
function itemPrice(line) {
  const price = line.match(endPrice);
  if (!price) return null;
  const amount = dong(price[1]);
  const prefix = line.slice(0, price.index).trim();
  const unitFirst = prefix.match(unitThenCount);
  const columns = unitFirst || prefix.match(countThenUnit);
  if (!columns) return { name: prefix, amount };
  const quantity = Number(columns[unitFirst ? 2 : 1]);
  const unitPrice = dong(columns[unitFirst ? 1 : 2]);
  const name = prefix.slice(0, columns.index).trim();
  if (quantity > 0 && unitPrice * quantity === amount)
    return { name, amount, units: quantity };
  // Without a multiplication sign the trailing numbers can be part of a label.
  return { name: /[x×]/i.test(columns[0]) ? name : prefix, amount };
}

export function parseReceipt(text) {
  const items = [];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  let total = null,
    adjustment = 0,
    afterItems = false,
    title = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const plain = line
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/đ/gi, "d")
      .toLowerCase();
    if (
      /^\s*\d{1,2}:\d{2}\b|tam tinh|sub\s*total|tong tien hang|tong so luong|khach (?:da )?(?:dua|tra)|tien (mat|thua|tra lai)|chuyen khoan|so tai khoan|thanh toan (bang|qua|tien mat)|^tien the\b|^vietqr\b|change|cash|dia chi|mst|dien thoai|hotline|tel:|ngay |so hd|so bill|hoa don so|ma hd|tien khach/.test(
        plain,
      )
    )
      continue;
    let row = itemPrice(line);
    // Some point-of-sale apps put the whole item label on one line and
    // only numbers on the next. Pair before interpreting digits in the name.
    const next = lines[i + 1] && itemPrice(lines[i + 1]);
    if (
      next &&
      !next.name &&
      /\p{L}/u.test(line) &&
      (!row || itemNumber.test(line) || next.units)
    ) {
      row = { ...next, name: line };
      i++;
    }
    if (!row) {
      if (
        !title &&
        !items.length &&
        total === null &&
        !itemNumber.test(line) &&
        !/hoa don|receipt|invoice/.test(plain) &&
        /\p{L}{2}/u.test(line)
      )
        title = line;
      continue;
    }
    const n = row.amount;
    if (!Number.isSafeInteger(n) || n === 0 || Math.abs(n) > 2147483647)
      continue;
    if (
      /tong cong|tong tien|thanh toan|grand total|^total\b|phai tra|^tong\s/.test(
        plain,
      )
    ) {
      total = n;
      if (items.length) afterItems = true;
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
    const name = row.name.replace(itemNumber, "").trim();
    if (!afterItems && n > 0 && /\p{L}/u.test(name))
      items.push({ ...row, name });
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

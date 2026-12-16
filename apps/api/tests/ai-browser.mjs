import assert from "node:assert/strict";

// Keep browser checks offline even if a developer has supplied a real key.
export const testGroq = {
  async generate({ name, image }) {
    switch (name) {
      case "ledger":
        return { topics: ["receive"], answer: "", sources: [] };
      case "bill":
        return {
          title: image ? "Ảnh quán" : "Bữa trưa",
          items: [{ name: "Phở", units: 2, amount: 90000 }],
          adjustment: -10000,
          total: image ? 88000 : null,
        };
      case "categories":
        return { assignments: [{ index: 0, category: "food" }] };
      case "choices":
        return { matches: [{ index: 0, count: 1 }] };
      case "reminder":
        return { message: "Bạn gửi mình {amount} nhé." };
      default:
        throw Error("Unexpected AI request");
    }
  },
  async transcribe() {
    return { text: "Phở hai tô 45k mỗi tô, giảm 10k" };
  },
};

export async function checkAiBrowser(page, origin, group, photo) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const base = origin + "/g/" + group;
  async function fits() {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await page.getByText("Soạn lời nhắc trả tiền", { exact: true }).click();
  await button("Soạn với Groq").click();
  const reminder = await page.getByLabel("Lời nhắc của bạn").inputValue();
  assert.ok(
    reminder.includes("30.000 ₫") && reminder.endsWith(base + "/debts"),
  );
  await link("Trợ lý AI").click();
  await button("Tôi còn nợ ai?").click();
  await page.getByLabel("Câu hỏi của bạn").fill("Tôi cần nhận bao nhiêu?");
  await button("Hỏi Groq").click();
  await page.getByText("Bạn cần nhận 30.000 ₫.").waitFor();
  await button("Phân loại với Groq").click();
  await button("Của tôi").click();
  await page.locator("summary").filter({ hasText: "Ăn uống" }).click();
  await page.locator(".ai-category").getByText("40.000 ₫").last().waitFor();
  await fits();
  if (process.env.NPAY_AI_SCREENSHOT)
    await page.screenshot({
      path:
        process.env.NPAY_AI_SCREENSHOT +
        "-" +
        page.viewportSize().width +
        ".png",
      fullPage: true,
    });
  await link("Thêm hóa đơn").click();
  await page.getByLabel("Đọc ảnh bằng Groq").setInputFiles({
    name: "bill.png",
    mimeType: "image/png",
    buffer: photo,
  });
  await page
    .getByText("Tổng chưa khớp. Hãy kiểm tra các món và điều chỉnh.")
    .waitFor();
  assert.equal(
    await page.getByLabel("Thành tiền 1", { exact: true }).inputValue(),
    "",
  );
  await button("Bỏ bản nháp").click();
  await page.context().grantPermissions(["microphone"], { origin });
  await button("Ghi âm").click();
  await button("Dừng ghi").waitFor();
  await page.waitForTimeout(450);
  await button("Dừng ghi").click();
  await button("Gửi Groq chép lời").click();

  await button("Tạo bản nháp").click();
  await button("Áp dụng vào hóa đơn").click();
  assert.equal(
    await page.getByLabel("Thành tiền 1", { exact: true }).inputValue(),
    "90000",
  );
  assert.equal(
    await page.getByLabel("Tổng trên hóa đơn (₫)").inputValue(),
    "80000",
  );
  await fits();
  await link("Quay lại").click();
}

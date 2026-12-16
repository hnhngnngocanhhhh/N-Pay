import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readQR } from "./read-qr.mjs";
import { sendReceipt } from "./sepay-fixture.mjs";
import { checkAiBrowser } from "./ai-browser.mjs";

export async function checkTripBrowser({
  page,
  browser,
  origin,
  req,
  users,
  mobile,
  authRoute,
  receiver,
  apiURL,
}) {
  await page.setViewportSize(
    mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
  );
  await page.getByRole("button", { name: "Tiếng Việt", exact: true }).click();
  await page.goto(origin + "/");
  await page.getByRole("link", { name: "Tạo chuyến đi", exact: true }).click();
  await page.getByLabel("Tên chuyến đi").fill("Đà Lạt");
  await page
    .getByRole("button", { name: "Tạo chuyến đi", exact: true })
    .click();
  await page.getByRole("heading", { name: "Đà Lạt", exact: true }).waitFor();
  const group = page.url().split("/").pop(),
    path = "/groups/" + group;
  const originalCode = (await req(0, path)).fundCode;
  await page.getByRole("button", { name: "Đổi mã chuyến đi" }).click();
  await page.getByRole("button", { name: "Xác nhận đổi mã" }).click();
  await page.getByText("Đã cấp mã chuyến đi mới.", { exact: true }).waitFor();
  const code = (await req(0, path)).fundCode;
  assert.notEqual(code, originalCode);
  await assert.rejects(
    req(1, "/fund-codes/join", { code: originalCode, group }),
    /không còn hiệu lực/,
  );
  await page.getByText("Chưa đặt ngân sách cá nhân", { exact: true }).waitFor();
  assert.deepEqual((await req(0, path)).trip.budgets, {});
  await page.getByRole("button", { name: "Đặt ngân sách cá nhân" }).click();
  assert.equal(await page.getByLabel("Ngân sách của tôi (₫)").inputValue(), "");
  await page.getByLabel("Ngân sách của tôi (₫)").fill("30001");
  await page.getByRole("button", { name: "Lưu ngân sách" }).click();
  await page.getByText(/Ngân sách còn lại.*30.001/).waitFor();
  await page.getByRole("link", { name: "Tổng kết", exact: true }).click();
  await page.getByRole("table").getByRole("link").click();
  await page
    .getByText(
      "Thành viên chưa có khoản chi, ứng tiền hoặc hoàn tiền đã xác nhận.",
      { exact: true },
    )
    .waitFor();
  await page.goto(origin + "/g/" + group);
  assert.equal(
    await page.getByLabel("Liên kết tham gia", { exact: true }).inputValue(),
    origin + "/join?code=" + code,
  );
  await page
    .getByRole("button", { name: "Đổi tên chuyến đi", exact: true })
    .click();
  await page
    .getByLabel("Tên chuyến đi", { exact: true })
    .fill("Đà Lạt cuối tuần");
  await page
    .getByRole("button", { name: "Lưu tên chuyến đi", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Đà Lạt cuối tuần", exact: true })
    .waitFor();
  await req(1, "/fund-codes/join", { code, group });
  assert.deepEqual((await req(1, path)).trip.budgets, {});
  await page.reload();
  await page.getByText(/Ngân sách còn lại.*30.001/).waitFor();
  await page.getByRole("link", { name: "Thêm hóa đơn" }).click();
  // Render a known receipt and run the actual local OCR worker.
  const fixture = await browser.newPage({
    viewport: { width: 750, height: 500 },
  });
  await fixture.setContent(
    '<main style="background:white;color:black;font:30px Arial;padding:35px;line-height:1.8">CAFE MOC<br>1. Tra dao<br>20.000 x3 60.000<br>Banh mi 20.000<br>Tong cong 80.000<br>Khach da tra 80.000</main>',
  );
  const photo = await fixture.locator("main").screenshot();
  await fixture.locator("main").evaluate((main) => {
    main.style.color = "white";
  });
  const blankPhoto = await fixture.locator("main").screenshot();
  await fixture.close();
  const receiptTitle = page.getByLabel("Tên quán hoặc hóa đơn");
  await receiptTitle.fill("Cà phê Mộc");
  await page.getByLabel("Chọn ảnh có sẵn").setInputFiles({
    name: "hoa-don.png",
    mimeType: "image/png",
    buffer: photo,
  });
  const item = page.getByLabel("Thành tiền 1", { exact: true });
  await page.waitForFunction(
    () => document.querySelector('input[value="60000"]'),
    {},
    { timeout: 65000 },
  );
  assert.equal(await item.inputValue(), "60000");
  assert.equal(await receiptTitle.inputValue(), "Cà phê Mộc");
  assert.equal(
    await page.getByLabel("Số suất 1", { exact: true }).inputValue(),
    "3",
  );
  assert.equal(await page.getByLabel(/^Tên món \d+$/).count(), 2);
  const imagePreview = page.getByAltText("Ảnh hóa đơn", { exact: true });
  const originalImage = await imagePreview.getAttribute("src");
  const unreadableFile = {
    name: "blank.png",
    mimeType: "image/png",
    buffer: blankPhoto,
  };
  const upload = page.getByLabel("Chọn ảnh có sẵn");
  await upload.setInputFiles(unreadableFile);
  const keep = page.getByRole("button", { name: "Giữ hóa đơn đang nhập" });
  await keep.waitFor({ timeout: 65000 });
  assert.equal(
    await page.getByRole("button", { name: "Gửi để chọn món" }).isDisabled(),
    true,
  );
  assert.equal(await imagePreview.getAttribute("src"), originalImage);
  assert.equal(await item.inputValue(), "60000");
  await keep.click();
  await upload.setInputFiles(unreadableFile);
  await page
    .getByRole("button", { name: "Dùng ảnh mới và nhập lại các món" })
    .click();
  assert.notEqual(await imagePreview.getAttribute("src"), originalImage);
  assert.equal(await item.inputValue(), "");
  assert.equal(await receiptTitle.inputValue(), "Cà phê Mộc");
  await upload.setInputFiles({
    name: "hoa-don.png",
    mimeType: "image/png",
    buffer: photo,
  });
  await page.waitForFunction(
    () => document.querySelector('input[value="60000"]'),
    {},
    { timeout: 65000 },
  );
  assert.equal(
    await page.getByLabel("Tổng trên hóa đơn (₫)").inputValue(),
    "80000",
  );
  await page.getByLabel("Tổng trên hóa đơn (₫)").fill("79900");
  await page.getByText(/Tổng các món và điều chỉnh đang vượt.*100/).waitFor();
  await page.getByLabel("Tổng trên hóa đơn (₫)").fill("80000");
  await page.getByRole("button", { name: "Gửi để chọn món" }).click();
  await page.getByRole("heading", { name: "Cà phê Mộc" }).waitFor();
  const billPath = page.url();
  const receiptId = new URL(billPath).pathname.split("/").pop();
  await assert.rejects(
    req(2, path + "/bills/" + receiptId + "/photo"),
    /Không tìm thấy ảnh/,
  );
  await page.getByRole("button", { name: "Xem ảnh gốc" }).click();
  await page.getByAltText("Ảnh hóa đơn", { exact: true }).waitFor();
  const portions = page.getByRole("spinbutton", { name: /Suất của tôi/ });
  await page.getByText("Chọn món bằng lời với Groq", { exact: true }).click();
  await page.getByLabel("Món bạn đã dùng").fill("Một trà đào");
  await page.getByRole("button", { name: "Tìm món", exact: true }).click();
  await page.getByRole("button", { name: "Thay lựa chọn hiện tại" }).click();
  assert.equal(await portions.inputValue(), "1");
  await portions.fill("1.5");
  await page.getByRole("button", { name: "Xác nhận món của tôi" }).click();
  assert.equal(
    await portions.evaluate((input) => input.validity.stepMismatch),
    true,
  );
  assert.equal(
    Object.keys((await req(0, path)).trip.bills[0].choices).length,
    0,
  );
  await page.getByRole("spinbutton", { name: /Suất của tôi/ }).fill("1");
  await page.locator('main input[type="checkbox"]').check();
  await page.getByRole("button", { name: "Xác nhận món của tôi" }).click();
  await page.getByRole("button", { name: "Cập nhật món của tôi" }).waitFor();
  await page.getByText("Nhắc chọn món", { exact: true }).click();
  const reminder = await page.getByLabel("Nội dung gửi nhóm").inputValue();
  const tripView = await req(0, path);
  assert.ok(reminder.includes(tripView.members[users[1].id].name));
  assert.ok(reminder.endsWith(billPath));
  await page
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await page.getByRole("button", { name: "Sao chép lời nhắc" }).click();
  await page.getByText("Đã sao chép lời nhắc.", { exact: true }).waitFor();
  assert.equal(
    (await page.evaluate(() => navigator.clipboard.readText())).replaceAll(
      "\r\n",
      "\n",
    ),
    reminder,
  );
  // Edit a real stored receipt and require all prior claims to be made again.
  await page.getByRole("link", { name: "Sửa hóa đơn", exact: true }).click();
  await page.getByLabel("Tên quán hoặc hóa đơn").fill("Cà phê Mộc đã sửa");
  await page.getByRole("button", { name: "Lưu và yêu cầu chọn lại" }).click();
  await page
    .getByRole("heading", { name: "Cà phê Mộc đã sửa", exact: true })
    .waitFor();
  assert.deepEqual((await req(0, path)).trip.bills[0].choices, {});
  await page.getByRole("button", { name: "Xem ảnh gốc" }).click();
  await page.getByAltText("Ảnh hóa đơn", { exact: true }).waitFor();
  await page.getByRole("spinbutton", { name: /Suất của tôi/ }).fill("1");
  await page.locator('main input[type="checkbox"]').check();
  await page.getByRole("button", { name: "Xác nhận món của tôi" }).click();
  await page.getByRole("button", { name: "Cập nhật món của tôi" }).waitFor();
  await page.getByRole("link", { name: "Về chuyến đi", exact: true }).click();
  await page.getByLabel("Tìm hóa đơn", { exact: true }).fill("ca phe moc");
  await page.getByRole("link", { name: /Cà phê Mộc đã sửa/ }).waitFor();
  await page
    .getByLabel("Trạng thái hóa đơn", { exact: true })
    .selectOption("posted");
  await page.getByText("Không có hóa đơn phù hợp.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  if (process.env.NPAY_TRIP_SCREENSHOT)
    await page.screenshot({
      path:
        process.env.NPAY_TRIP_SCREENSHOT + (mobile ? "-390.png" : "-1440.png"),
      fullPage: true,
    });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByRole("link", { name: "Công nợ", exact: true }).click();
  await page
    .getByText("Tài khoản nhận hoàn tiền của tôi", { exact: true })
    .click();
  await page
    .getByLabel("Ngân hàng nhận", { exact: true })
    .selectOption("970436");
  await page
    .getByLabel("Số tài khoản nhận", { exact: true })
    .fill("0012345678");
  await page.getByLabel("Tên chủ tài khoản", { exact: true }).fill("NGUYEN AN");
  await page.getByRole("button", { name: "Lưu tài khoản nhận" }).click();
  await page.getByRole("button", { name: "Sửa tài khoản nhận" }).waitFor();
  assert.deepEqual((await req(1, path)).trip.payouts, {});

  // A second browser signs in, selects their shared drink and records an instalment.
  const member = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 1000 },
  });
  try {
    await member.route("**/auth-test/auth/v1/**", authRoute);
    await member.goto(origin + "/join?code=" + code);
    await member.waitForURL(/\/login\?next=/);
    await member.getByLabel("Email", { exact: true }).fill(users[1].email);
    await member
      .getByLabel("Mật khẩu", { exact: true })
      .fill("browser-test-password");
    await member
      .getByRole("button", { name: "Đăng nhập", exact: true })
      .click();
    await member
      .getByRole("heading", { name: "Đà Lạt cuối tuần", exact: true })
      .waitFor();
    await member
      .getByRole("button", { name: "Mở chuyến đi", exact: true })
      .click();
    await member.goto(origin + "/");
    await member.getByLabel("Tìm chuyến đi", { exact: true }).fill("khong-co");
    await member
      .getByText("Không có chuyến đi phù hợp.", { exact: true })
      .waitFor();
    await member.getByLabel("Tìm chuyến đi", { exact: true }).fill("da lat");
    await member
      .getByRole("link", { name: /Đà Lạt cuối tuần/ })
      .last()
      .waitFor();
    await member
      .getByRole("link", { name: /Chọn món của tôi · Cà phê Mộc/ })
      .click();
    await member.getByRole("spinbutton", { name: /Suất của tôi/ }).fill("2");
    await member.getByRole("button", { name: "Xác nhận món của tôi" }).click();
    await member.getByText("Đã tính nợ", { exact: true }).waitFor();
    await member.getByRole("button", { name: "Kiểm tra biên nhận", exact: true }).click();
    await member.getByText(process.env.NPAY_PROOF_TEST_RPC
      ? "Biên nhận khớp với bằng chứng đã chốt trên Solana Devnet."
      : "N-Pay chưa cấu hình ví ký biên nhận.", { exact: true }).waitFor({timeout:75000});
    assert.equal((await req(1, path)).ledger.debts[0].amount, 40000);
    await member.getByRole("link", { name: "Xem công nợ" }).click();
    await member
      .getByText("Chuyển khoản hoặc ghi tiền đã trả", { exact: true })
      .click();
    const qr = member.getByAltText("VietQR hoàn tiền cho thành viên");
    await qr.waitFor();
    await member.getByLabel("Hình thức đã trả").selectOption("cash");
    assert.equal(await qr.count(), 0);
    await member.getByLabel("Hình thức đã trả").selectOption("transfer");
    await qr.waitFor();
    await member.evaluate(() => {
      const original = HTMLCanvasElement.prototype.toDataURL;
      HTMLCanvasElement.prototype.toDataURL = function () {
        HTMLCanvasElement.prototype.toDataURL = original;
        throw new Error("Simulated image encoding failure");
      };
    });
    await member.getByLabel("Số tiền đã trả (₫)").fill("10000");
    await member.getByText(/Tạo ảnh VietQR thất bại/).waitFor();
    const memo = await member.locator(".trip-transfer code").innerText();
    await member.getByRole("button", { name: "Tạo lại VietQR" }).click();
    const decoded = await readQR(qr);
    assert.ok(
      decoded?.data.includes("970436") &&
        decoded.data.includes("0012345678") &&
        decoded.data.includes("540510000") &&
        decoded.data.includes(memo),
    );
    assert.equal((await req(1, path)).ledger.debts[0].amount, 40000);
    await member.getByRole("button", { name: "Báo đã trả" }).click();
    await member
      .getByText("Chờ người nhận xác nhận", { exact: true })
      .waitFor();
    await page.goto(origin + "/");
    await page.getByRole("link", { name: /Xác nhận tiền đã nhận/ }).click();
    await page.getByRole("button", { name: "Xác nhận đã nhận" }).click();
    await page.getByText("Đã nhận tiền", { exact: true }).waitFor();
    assert.equal((await req(1, path)).ledger.debts[0].amount, 30000);
    await checkAiBrowser(page, origin, group, photo);
    await page.getByRole("link", { name: "Tổng kết", exact: true }).click();
    await page.getByRole("heading", { name: "Tổng kết chuyến đi" }).waitFor();
    const debtor = tripView.members[users[1].id].name;
    const balanceRow = page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: debtor, exact: true }) });
    const balanceCells = await balanceRow.getByRole("cell").allTextContents();
    assert.deepEqual(
      balanceCells.slice(1).map((s) => Number(s.replace(/\D/g, ""))),
      [40000, 0, 30000, 0],
    );
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Tải bảng CSV" }).click(),
    ]);
    assert.ok(download.suggestedFilename().endsWith(".csv"));
    const exported = await readFile(await download.path(), "utf8");
    assert.ok(exported.includes('"' + debtor + '",40000,0,30000,0'));
    await balanceRow.getByRole("link", { name: debtor }).click();
    await page.getByRole("heading", { name: "Sao kê thành viên" }).waitFor();
    await page.reload();
    const confirmed = (await req(0, path)).trip.payments.find(
      (p) => p.status === "confirmed",
    );
    assert.equal(confirmed.channel, "transfer");
    const billLink = page.getByRole("link", {
      name: "Cà phê Mộc đã sửa",
      exact: true,
    });
    assert.equal(
      await billLink.getAttribute("href"),
      new URL(billPath).pathname,
    );
    const repaymentLink = page.locator(
      'a[href$="?payment=' + confirmed.id + '"]',
    );
    await repaymentLink.waitFor();
    const [statementFile] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Tải sao kê CSV" }).click(),
    ]);
    const statement = await readFile(await statementFile.path(), "utf8");
    assert.ok(
      statement.includes(receiptId) &&
        statement.includes('"Cà phê Mộc đã sửa",40000,0,"",""'),
    );
    assert.ok(
      statement.includes(confirmed.id) && statement.includes(',"","",10000,0'),
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await repaymentLink.click();
    await page.waitForFunction(
      (id) => document.activeElement.id === "repayment-" + id,
      confirmed.id,
    );
    await page.goto(origin + "/g/" + group);
    await page.getByText(/Vượt ngân sách.*9.999/).waitFor();
    await page.getByRole("button", { name: "Sửa ngân sách cá nhân" }).click();
    await page.getByRole("button", { name: "Bỏ ngân sách cá nhân" }).click();
    await page
      .getByText("Chưa đặt ngân sách cá nhân", { exact: true })
      .waitFor();
    assert.deepEqual((await req(0, path)).trip.budgets, {});
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.ok(
      !(await req(0, "/me")).groups.find((g) => g.id === group).tasks.length,
    );
    await page.goto(billPath);
    await page.getByText("Đã tính nợ", { exact: true }).waitFor();
    assert.equal(
      await page.getByText("Nhắc chọn món", { exact: true }).count(),
      0,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.getByRole("button", { name: "English", exact: true }).click();
    await page.goto(origin + "/g/" + group + "/debts");
    await page
      .getByRole("heading", { name: "Trip balances", exact: true })
      .waitFor();
    await req(2, "/fund-codes/join", { code, group });
    assert.deepEqual((await req(2, path)).trip.payouts, {});
    const cmds = path + "/commands/trip.";
    const { bill: nextId } = await req(0, cmds + "bill", {
      title: "Ve xe",
      total: 30000,
      payer: users[0].id,
      people: users.map((u) => u.id),
      items: [{ name: "Ve", amount: 30000, units: 3 }],
    });
    const itemId = (await req(0, path)).trip.bills.find((b) => b.id === nextId)
      .items[0].id;
    const take = (user, n) =>
      req(user, cmds + "choose", {
        bill: nextId,
        items: n ? [itemId] : [],
        counts: n ? { [itemId]: n } : {},
      });
    const race = await Promise.allSettled([take(0, 2), take(1, 2)]);
    assert.equal(
      race.filter((result) => result.status === "fulfilled").length,
      1,
    );
    const other = race.findIndex((result) => result.status === "rejected");
    await take(other, 0);
    await take(2, 0);
    const tasks = () =>
      req(2, "/me").then((h) => h.groups.find((g) => g.id === group).tasks);
    assert.ok(
      (await tasks()).some((t) => t.id === nextId && t.kind === "review-items"),
    );
    await page.goto(origin + "/g/" + group + "/bills/" + nextId);
    await page
      .getByText("Remind members to claim items", { exact: true })
      .click();
    const missingItems = await page
      .getByLabel("Message for the group")
      .inputValue();
    assert.ok(missingItems.includes("Unclaimed items or portions: Ve × 1."));
    assert.ok(missingItems.endsWith(page.url()));
    await take(2, 1);
    assert.ok(!(await tasks()).some((t) => t.id === nextId));
    await req(0, cmds + "payout", {
      bin: receiver.bin,
      account: receiver.account,
      holder: "NGUYEN AN",
    });
    await member.goto(origin + "/g/" + group + "/debts");
    await member
      .getByText("Trả qua SePay hoặc tiền mặt", { exact: true })
      .click();
    await member.getByLabel("Số tiền lần này (₫)").fill("12000");
    await member
      .getByRole("button", { name: "Tạo QR cho lần trả này" })
      .click();
    const qrBank = await readQR(
      member.getByAltText("VietQR tự đối soát SePay"),
    );
    const transferMemo = qrBank.data.match(/NPAY[0-9A-F]{16}/)[0];
    assert.ok(qrBank.data.includes(receiver.account));
    for (const [id, amount] of [
      [8191, 5000],
      [8191, 5000],
      [8192, 7000],
    ]) {
      assert.deepEqual(
        await (
          await sendReceipt(apiURL, receiver, transferMemo, id, amount)
        ).json(),
        { success: true },
      );
    }
    await member.getByText(/Đã nhận đủ theo mã/).waitFor({ timeout: 16000 });
    await member.getByText(/SePay #8192/).waitFor();
    await page.getByRole("button", { name: "Tiếng Việt", exact: true }).click();
    await page.goto(origin + "/g/" + group);
    await page.getByRole("link", { name: "Góp trước", exact: true }).click();
    await page.getByLabel("Mức góp ban đầu mỗi người (₫)").fill("100000");
    await page.getByRole("button", { name: "Lưu mức góp" }).click();
    await page.getByLabel("Tạo mã cho thành viên").selectOption(users[1].id);
    await page.getByRole("button", { name: "Tạo QR góp trước" }).click();
    const advanceQR = await readQR(
      page.getByAltText("VietQR tự đối soát SePay"),
    );
    assert.ok(
      advanceQR.data.includes(receiver.account) &&
        advanceQR.data.includes("100000"),
    );
    const advanceCode = advanceQR.data.match(/NPAY[0-9A-F]{16}/)[0];
    assert.deepEqual(
      await (
        await sendReceipt(apiURL, receiver, advanceCode, 8200, 100000)
      ).json(),
      { success: true },
    );
    await page.getByText(/Đã góp 100.000/).waitFor({ timeout: 16000 });
    await req(0, cmds + "payout", {
      bin: receiver.bin,
      account: "09123456789",
      holder: "TEST",
    });
    await member.goto(origin + "/g/" + group + "/advances");
    await member.getByLabel("Số tiền góp lần này (₫)").fill("12345");
    await member.getByRole("button", { name: "Tạo QR góp trước" }).click();
    const manualQR = await readQR(member.getByAltText("VietQR góp trước"));
    assert.ok(
      manualQR.data.includes("09123456789") &&
        manualQR.data.includes("12345") &&
        /GOP[0-9A-F]{16}/.test(manualQR.data),
    );
    await member
      .getByRole("button", { name: "Tôi đã chuyển đúng số tiền" })
      .click();
    await member
      .getByRole("link", { name: "Xem khoản đang chờ xác nhận" })
      .waitFor();
    await page.goto(origin + "/g/" + group + "/debts");
    await page
      .getByText("Tài khoản nhận hoàn tiền của tôi", { exact: true })
      .click();
    await page.getByText("Mã QR tài khoản của tôi", { exact: true }).click();
    assert.ok(
      (await readQR(page.getByAltText("VietQR tài khoản nhận"))).data.includes(
        "09123456789",
      ),
    );
    await page
      .getByRole("button", { name: "Xác nhận đã nhận", exact: true })
      .click();
    await page.goto(origin + "/profile");
    await page.getByRole("link", { name: "Xác minh CCCD" }).click();
    await page
      .getByText("Dịch vụ xác minh CCCD chưa được kết nối.", { exact: true })
      .waitFor();
    const { bill: cancelled } = await req(1, cmds + "bill", {
      title: "Hóa đơn hủy",
      total: 5000,
      payer: users[1].id,
      people: [users[0].id, users[1].id],
      items: [{ name: "Nước", amount: 5000 }],
    });
    await member.goto(origin + "/g/" + group + "/bills/" + cancelled);
    await member.getByText("Hủy hóa đơn", { exact: true }).click();
    await member.getByRole("button", { name: "Xác nhận hủy" }).click();
    await member
      .getByText("Hóa đơn đã hủy. Không ai phải trả tiền cho hóa đơn này.")
      .waitFor();
    assert.equal(
      await member.getByText("Chờ chọn món", { exact: true }).count(),
      0,
    );
  } finally {
    await member.close();
  }
}

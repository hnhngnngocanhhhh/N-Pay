import assert from "node:assert/strict";
import { checkTripBrowser } from "./trip-browser.mjs";
import { checkAccountBrowser } from "./account-browser.mjs";
import {testReceiver} from "./sepay-fixture.mjs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { readQR } from "./read-qr.mjs";
import { setBankAccess } from "../src/bank.js";
import { createServer as viteServer } from "vite";
import { cluster, freePort } from "./cluster.js";
import { createApp } from "../src/http.js";
import { transaction, check } from "../src/db.js";
import { reconcile } from "../src/orders.js";

async function checkScreens(width, height) {
  const { pool, close } = await cluster();
  let server, vite, browser, activePage;
  try {
    const users = Array.from({ length: 3 }, (_, i) => ({
      id: randomUUID(),
      name: i === 0 ? "An" : "member" + i,
      email: "member" + i + "@example.invalid",
    }));
    const sessions = new Map();
    const codes = new Map();
    const token = (u) => {
      const payload = {
        sub: u.id,
        role: "authenticated",
        exp: Math.floor(Date.now() / 1000) + 3600,
        session_id: randomUUID(),
      };
      const jwt =
        [{ alg: "HS256" }, payload]
          .map((x) => Buffer.from(JSON.stringify(x)).toString("base64url"))
          .join(".") +
        "." +
        Buffer.from(randomUUID()).toString("base64url");
      sessions.set(jwt, u);
      return jwt;
    };
    const tokens = users.map(token);
    const receiver=testReceiver(users[0].id);
    await pool.query(
      "create schema auth;create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb)",
    );
    const app = createApp(
      pool,
      async (jwt) => {
        const u = sessions.get(jwt);
        check(u, "Test session expired", 401);
        return u;
      },
      {
        origins: true,
        sepay:[receiver],
        registration: {
          secret: randomUUID(),
          mail: async (m) => {
            const code = m.text.match(/\b\d{6}\b/)?.[0];
            if (code) codes.set(m.to, code);
          },
          createUser: async (email, pw, id) => {
            await pool.query("insert into auth.users values($1,$2,$3)", [
              users.find((u) => u.email === email).id,
              email,
              { npay_registration: id },
            ]);
          },
        },
      },
    );
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const apiURL = "http://127.0.0.1:" + server.address().port;
    const port = await freePort(),
      origin = "http://127.0.0.1:" + port;
    vite = await viteServer({
      root: fileURLToPath(new URL("../../web/", import.meta.url)),
      logLevel: "error",
      server: { host: "127.0.0.1", port, strictPort: true },
      define: {
        "import.meta.env.VITE_API_URL": JSON.stringify(apiURL),
        "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(
          "http://127.0.0.1:" + port + "/auth-test",
        ),
        "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY":
          JSON.stringify("local-test-public"),
      },
    });
    await vite.listen();
    browser = await chromium.launch({
      channel: "chrome",
      headless: true,
      ...(process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH }
        : {}),
    });
    const page = await browser.newPage({ viewport: { width, height } }),
      errors = [];
    activePage = page;
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(e.message));
    const authRoute = async (route) => {
      const req = route.request(),
        body = req.postDataJSON() || {},
        u = users.find((u) => u.email === body.email) || users[0];
      await route.fulfill({
        json: {
          access_token: tokens[users.indexOf(u)],
          refresh_token: randomUUID(),
          token_type: "bearer",
          expires_in: 3600,
          user: {
            ...u,
            aud: "authenticated",
            role: "authenticated",
            app_metadata: { provider: "email" },
            user_metadata: {},
            created_at: new Date().toISOString(),
          },
        },
      });
    };
    await page.route("**/auth-test/auth/v1/**", authRoute);
    const visited = new Set();
    async function visit(n, path, title) {
      await page.goto(origin + path);
      await page
        .getByRole("heading", { name: title, exact: true })
        .first()
        .waitFor();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        n + " overflow",
      );
      visited.add(n);
    }
    async function heading(n, title) {
      await page
        .getByRole("heading", { name: title, exact: true })
        .first()
        .waitFor();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        n + " overflow",
      );
      visited.add(n);
    }
    async function req(index, path, p) {
      const r = await fetch(apiURL + "/api" + path, {
        method: p === undefined ? "GET" : "POST",
        headers: {
          Authorization: "Bearer " + tokens[index],
          "Content-Type": "application/json",
          "Idempotency-Key": randomUUID(),
        },
        body: p === undefined ? undefined : JSON.stringify(p),
      });
      const v = await r.json();
      assert.ok(r.ok, JSON.stringify(v));
      return v;
    }
    await visit(1, "/login", "Đăng nhập");
    if (width < 700) {
      await page.goto(origin + "/welcome");
      await page
        .locator("main")
        .getByRole("link", { name: "Tạo chuyến đi", exact: true })
        .first()
        .click();
    } else {
      await page.getByRole("link", { name: "Tạo tài khoản" }).click();
    }
    await heading(2, "Đăng ký tài khoản");
    await page.getByLabel("Email", { exact: true }).fill(users[0].email);
    await page.getByRole("button", { name: "Gửi mã xác minh" }).click();
    await heading(3, "Xác minh email");
    await page.getByLabel("Mã xác minh").fill(codes.get(users[0].email));
    await page.getByRole("button", { name: "Xác minh email" }).click();
    await heading(4, "Đặt mật khẩu");
    const pw = randomUUID();
    await page.getByLabel("Mật khẩu", { exact: true }).fill(pw);
    await page.getByLabel("Nhập lại mật khẩu").fill(pw);
    await page.getByRole("button", { name: "Đặt mật khẩu" }).click();
    await heading(5, "Chuyến đi của tôi");
    await page.getByLabel("Mã chuyến đi", { exact: true }).waitFor();
    await visit(6, "/profile", "Tài khoản của tôi");
    const groupName = "Hội bạn thân";
    await page.goto(origin + "/");
    await page.getByRole("link", { name: /Sổ quỹ nhóm và lời mời/ }).click();
    await page.getByRole("link", { name: "Tạo quỹ", exact: true }).click();
    await page.getByLabel("Tên quỹ").fill(groupName);
    await page.getByLabel("Ngân hàng giữ quỹ").fill("Vietcombank (970436)");
    await page.getByLabel("Số tài khoản nhận tiền").fill("012345");
    await page.getByLabel("Chủ tài khoản").fill("Chủ quỹ");
    await page.getByRole("button", { name: "Tạo quỹ", exact: true }).click();
    await heading(7, groupName);
    const group = page.url().split("/").pop(),
      base = "/g/" + group,
      endpoint = "/groups/" + group,
      cmd = (u, k, p) => req(u, endpoint + "/commands/" + k, p);
    await page.getByRole("link", { name: "Nạp quỹ", exact: true }).waitFor();
    await visit(15, base + "/activities/new", "Tạo hoạt động");
    assert.equal(await page.getByLabel("Tên hoạt động").count(), 0);
    await page.getByRole("link", { name: "Nạp quỹ", exact: true }).click();
    await heading(11, "Nạp quỹ");
    await visit(8, base + "/members", "Thành viên");
    await visit(9, base + "/manage", "Quản lý nhóm");
    const previousCode = await page.getByLabel("Mã quỹ hiện tại").innerText();
    await page.getByRole("button", { name: "Đổi mã quỹ" }).click();
    await page.getByRole("button", { name: "Xác nhận đổi mã" }).click();
    await page.getByText("Đã cấp mã quỹ mới.").waitFor();
    const sharedCode = await page.getByLabel("Mã quỹ hiện tại").innerText();
    assert.match(sharedCode, /^\d{3} \d{3} \d{3}$/);
    assert.notEqual(previousCode, sharedCode);
    await page.getByLabel("Email người nhận").fill(users[1].email);
    await page
      .getByRole("button", { name: "Gửi lời mời trong ứng dụng" })
      .click();
    await page.getByText(users[1].email, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Thu hồi lời mời" }).click();
    await page.getByText("Đã thu hồi lời mời.").waitFor();
    assert.deepEqual((await req(1, "/me")).invites, []);
    await page
      .getByRole("button", { name: "Gửi lời mời trong ứng dụng" })
      .click();
    // Exercise the manual-copy fallback without touching the machine clipboard.
    await page.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: undefined,
        configurable: true,
      }),
    );
    await page.getByRole("button", { name: "Sao chép liên kết" }).click();
    const shared = await page.getByLabel("Liên kết lời mời").inputValue();
    assert.equal(
      shared,
      origin + "/join/" + (await req(1, "/me")).invites[0].id,
    );
    const guest = await browser.newPage({ viewport: { width, height } });
    activePage = guest;
    await guest.route("**/auth-test/auth/v1/**", authRoute);
    guest.on("pageerror", (e) => errors.push(e.message));
    await guest.goto(shared);
    await guest
      .getByRole("heading", { name: "Đăng nhập", exact: true })
      .waitFor();
    if (width < 700) {
      await guest.getByRole("link", { name: "Tạo tài khoản" }).click();
      await guest.getByLabel("Email", { exact: true }).fill(users[1].email);
      await guest.getByRole("button", { name: "Gửi mã xác minh" }).click();
      await guest.getByLabel("Mã xác minh").waitFor();
      await guest.getByLabel("Mã xác minh").fill(codes.get(users[1].email));
      await guest.getByRole("button", { name: "Xác minh email" }).click();
      await guest.getByLabel("Mật khẩu", { exact: true }).fill(pw);
      await guest.getByLabel("Nhập lại mật khẩu").fill(pw);
      await guest.getByRole("button", { name: "Đặt mật khẩu" }).click();
    } else {
      await guest.getByLabel("Email", { exact: true }).fill(users[1].email);
      await guest.getByLabel("Mật khẩu", { exact: true }).fill(pw);
      await guest
        .getByRole("button", { name: "Đăng nhập", exact: true })
        .click();
    }
    await guest.waitForURL(shared);
    const [declined] = await Promise.all([
      guest.waitForResponse(
        (res) =>
          res.url().endsWith("/api/invites/decline") &&
          res.request().method() === "POST",
      ),
      guest.getByRole("button", { name: "Từ chối" }).click(),
    ]);
    assert.ok(declined.ok());
    await guest.waitForURL(origin + "/");
    const replacement = await cmd(0, "invite.create", {
      email: users[1].email,
    });
    assert.deepEqual(
      (await req(1, "/me")).invites.map((i) => i.id),
      [replacement.invite],
    );
    await guest.goto(origin + "/join/" + replacement.invite);
    await guest.getByRole("button", { name: "Tham gia" }).click();
    await guest.waitForURL(origin + base);
    await guest.close();
    activePage = page;
    const finalInvite = await cmd(0, "invite.create", {
      email: users[2].email,
    });
    const peer = await browser.newPage({ viewport: { width, height } });
    activePage = peer;
    await peer.route("**/auth-test/auth/v1/**", authRoute);
    peer.on("pageerror", (e) => errors.push(e.message));
    await peer.goto(origin + "/welcome");
    await peer.getByRole("link", { name: "Tôi có mã chuyến đi" }).click();
    const codeField = peer.getByLabel("Mã chuyến đi", { exact: true });
    await codeField.fill("12");
    await peer.getByRole("button", { name: "Đăng nhập để tiếp tục" }).click();
    await peer.getByRole("alert").waitFor();
    await codeField.fill(width < 700 ? sharedCode : previousCode);
    await peer.getByRole("button", { name: "Đăng nhập để tiếp tục" }).click();
    await peer.waitForURL(origin + "/login?next=%2Fjoin");
    if (width < 700) {
      await peer.getByRole("link", { name: "Tạo tài khoản" }).click();
      await peer.getByLabel("Email", { exact: true }).fill(users[2].email);
      await peer.getByRole("button", { name: "Gửi mã xác minh" }).click();
      await peer.getByLabel("Mã xác minh").waitFor();
      await peer.getByLabel("Mã xác minh").fill(codes.get(users[2].email));
      await peer.getByRole("button", { name: "Xác minh email" }).click();
      await peer.getByLabel("Mật khẩu", { exact: true }).fill(pw);
      await peer.getByLabel("Nhập lại mật khẩu").fill(pw);
      await peer.getByRole("button", { name: "Đặt mật khẩu" }).click();
    } else {
      await peer.getByLabel("Email", { exact: true }).fill(users[2].email);
      await peer.getByLabel("Mật khẩu", { exact: true }).fill(pw);
      await peer
        .getByRole("button", { name: "Đăng nhập", exact: true })
        .click();
      await peer.waitForURL(origin + "/join");
      await peer.getByRole("alert").waitFor();
      assert.equal(await codeField.inputValue(), previousCode);
      await codeField.fill(sharedCode);
      await peer.getByRole("button", { name: "Kiểm tra mã" }).click();
    }
    await peer.getByRole("heading", { name: groupName, exact: true }).waitFor();
    assert.equal((await req(2, "/me")).groups.length, 0);
    await peer.getByRole("button", { name: "Xác nhận tham gia" }).click();
    await peer.waitForURL(origin + base);
    assert.ok(
      !(await req(2, "/me")).invites.some((i) => i.id === finalInvite.invite),
    );
    await peer.goto(origin + "/welcome");
    await codeField.fill(sharedCode);
    await peer.getByRole("button", { name: "Kiểm tra mã" }).click();
    await peer.getByRole("button", { name: "Mở quỹ", exact: true }).click();
    await peer.waitForURL(origin + base);
    await peer.goto(origin + "/funds");
    await peer
      .getByRole("list")
      .getByRole("link", { name: new RegExp(groupName) })
      .waitFor();
    await peer.close();
    activePage = page;
    await visit(10, base + "/fund", "Quỹ của tôi");
    await visit(11, base + "/fund/deposit", "Nạp quỹ");
    await page.locator("input[type=number]").fill("300000");
    await page.getByRole("button", { name: "Xem trước khoản nạp" }).click();
    await heading(12, "Xem trước khoản nạp");
    await page.getByRole("button", { name: "Tạo lệnh nạp" }).click();
    await page.waitForURL("**/orders/*");
    await heading(13, "Nạp quỹ");
    async function settle(order, amount) {
      return transaction(pool, (db) =>
        reconcile(db, {
          order,
          amount,
          channel: "VND",
          outcome: "confirmed",
          reference: randomUUID(),
          actor: "bank:test",
        }),
      );
    }
    const depositId = page.url().split("/").pop();
    await page.goto(origin + base + "/fund/deposit");
    await page.waitForURL(origin + base + "/orders/" + depositId);
    const firstOrder = (await req(0, endpoint)).orders.find(
      (o) => o.id === depositId,
    );
    const qrImage = page.getByAltText("VietQR của lệnh nạp này");
    const qr = await readQR(qrImage);
    assert.ok(qr?.data.includes("00069704360106012345"));
    assert.ok(qr.data.includes("5406300000"));
    assert.ok(qr.data.includes(firstOrder.terms.bankMemo));
    const gid = base.split("/").pop();
    await transaction(pool, (db) =>
      setBankAccess(db, gid, users[0].id, "grant", "browser-test"),
    );
    await visit(7, base, groupName);
    await page.getByRole("link", { name: "Đối soát sao kê" }).click();
    await page.getByRole("link", { name: "Nạp quỹ", exact: true }).click();
    await page
      .getByText("Đối chiếu với sao kê ngân hàng", { exact: true })
      .click();
    await page.getByLabel("Chiều giao dịch").selectOption("in");
    await page.getByLabel("Tài khoản quỹ trên sao kê").fill("012345");
    await page.getByLabel("Số tiền trên sao kê (VNĐ)").fill("300000");
    await page
      .getByLabel("Mã N-Pay trong nội dung chuyển khoản")
      .fill(firstOrder.terms.bankMemo);
    await page.getByLabel("Mã giao dịch của ngân hàng").fill(randomUUID());
    await page
      .getByLabel("Tôi đã đối chiếu bên gửi và bên nhận với chứng từ gốc.")
      .check();
    await page
      .getByRole("button", { name: "Xác nhận giao dịch trên sao kê" })
      .click();
    await page
      .getByRole("heading", { name: "Hoàn tất", exact: true })
      .waitFor();
    assert.equal((await req(0, endpoint)).members[users[0].id].balance, 300000);
    await visit(7, base, groupName);
    await page
      .getByRole("link", { name: "Xem thành viên", exact: true })
      .waitFor();
    for (const i of [1, 2]) {
      const plan = await req(i, endpoint + "/preview", { amount: 300000 });
      const o = await cmd(i, "deposit.request", { amount: 300000, plan });
      await settle(o.order, 300000);
    }
    await visit(14, base + "/activities", "Hoạt động của nhóm");
    await page
      .getByRole("link", { name: "+ Tạo hoạt động", exact: true })
      .waitFor();
    await visit(15, base + "/activities/new", "Tạo hoạt động");
    await page.getByLabel("Tên hoạt động").fill("Bữa ăn tập thể");
    await page.getByLabel("Mục đích chung").fill("Bữa ăn sau giờ học");
    await page.getByLabel(/Tổng chi/).fill("200000");
    await page.getByLabel(/Tên người hưởng/).fill("Nhà ăn");
    await page.getByRole("button", { name: "Tiếp tục" }).click();
    await heading(16, "Chọn người tham gia");
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: "Tiếp tục" }).click();
    await heading(17, "Kiểm tra đề xuất");
    await page.getByRole("button", { name: "Gửi đề xuất" }).click();
    await heading(18, "Bữa ăn tập thể");
    const activity = page.url().split("/").pop(),
      terms = { activity, version: 1 },
      url = base + "/a/" + activity;
    await page.getByRole("button", { name: "Đồng ý phần chi" }).click();
    for (const i of [1, 2])
      await cmd(i, "activity.consent", { ...terms, agree: true });
    await visit(19, url + "/close", "Chốt và giữ tiền");
    await page.getByRole("button", { name: "Kiểm tra và chốt" }).click();
    await page.waitForURL(origin + url);
    await visit(21, url + "/cancel", "Hủy hoạt động");
    await visit(22, url + "/leave", "Rời hoạt động");
    await visit(20, url + "/pay", "Thanh toán hoạt động");
    await page.getByRole("button", { name: "Tạo lệnh thanh toán" }).click();
    await page.waitForURL("**/orders/*");
    const paymentId = page.url().split("/").pop();
    const paymentOrder = (await req(0, endpoint)).orders.find(
      (o) => o.id === paymentId,
    );
    await req(0, endpoint + "/orders/" + paymentId + "/confirm-statement", {
      amount: 200000,
      memo: paymentOrder.terms.bankMemo,
      account: "012345",
      direction: "out",
      checkedParties: true,
      reference: randomUUID(),
    });
    assert.equal((await req(0, endpoint)).activities[activity].status, "paid");
    const other = await cmd(1, "activity.create", {
      title: "Chi phí nhóm",
      purpose: "Sự kiện chung",
      recipient: "Bên tổ chức",
      total: 480000,
      participants: users.slice(1).map((u) => u.id),
    });
    const q = { activity: other.activity, version: 1 };
    for (const i of [1, 2])
      await cmd(i, "activity.consent", { ...q, agree: true });
    await cmd(1, "activity.close", q);
    const loan = await cmd(1, "loan.request", {
      ...q,
      lender: users[0].id,
      amount: 1000,
    });
    const pendingLoans = (await req(0, "/me")).groups.flatMap((g) => g.tasks);
    assert.ok(
      pendingLoans.some((t) => t.id === loan.loan && t.amount === 1000),
    );
    assert.ok(
      !(await req(1, "/me")).groups
        .flatMap((g) => g.tasks)
        .some((t) => t.id === loan.loan),
    );
    if (process.env.NPAY_SCREENSHOT) {
      await visit(7, base, groupName);
      await page.screenshot({
        path: process.env.NPAY_SCREENSHOT + "-" + width + ".png",
        fullPage: true,
      });
    }
    await visit(23, base + "/loans", "Khoản vay");
    await visit(24, base + "/loans/new", "Gửi yêu cầu vay");
    await visit(18, base + "/a/" + other.activity, "Chi phí nhóm");
    await page.getByRole("heading", { name: "Yêu cầu vay đang chờ" }).waitFor();
    await page
      .locator("a[href='" + base + "/loans/" + loan.loan + "']")
      .click();
    await heading(25, "Quyết định cho vay");
    await page.getByRole("button", { name: "Đồng ý cho vay" }).click();
    await heading(26, "Chi tiết khoản vay");
    const repaymentPlan = await req(1, endpoint + "/preview", { amount: 2000 });
    const repayOrder = await cmd(1, "deposit.request", {
      amount: 2000,
      plan: repaymentPlan,
    });
    const repayment = await settle(repayOrder.order, 2000);
    await visit(30, base + "/history/" + repayment.event, "Biên nhận");
    await page.getByRole("heading", { name: "Phân bổ tiền nạp" }).waitFor();
    assert.match(
      await page
        .getByText("Ghi vào quỹ của người nạp", { exact: true })
        .locator("..")
        .innerText(),
      /1.000/,
    );
    assert.equal((await req(0, endpoint)).loans[loan.loan].outstanding, 0);
    await visit(7, base, groupName);
    const credited = page.getByRole("row").filter({
      has: page.locator(
        "a[href='" + base + "/orders/" + repayOrder.order + "']",
      ),
    });
    assert.equal(await credited.locator("td").nth(2).innerText(), "2.000 ₫");
    assert.equal(await credited.locator("td").nth(4).innerText(), "1.000 ₫");
    await cmd(2, "group.leave", { ack: true });
    const refund = await cmd(2, "refund.request", {
      recipient: "Tài khoản nhận hoàn",
    });
    await settle(refund.order, refund.amount);
    await visit(7, base, groupName);
    await page.getByLabel("Loại khoản").selectOption("out");
    await page
      .getByRole("link", { name: "Hoàn vốn · member2", exact: true })
      .click();
    await page.waitForURL(origin + base + "/orders/" + refund.order);
    await heading(13, "Hoàn vốn");
    await visit(27, "/wallet", "Ví của tôi");
    // Exercise the Devnet review with a real persisted payment order. No network broadcast.
    const { Keypair } = await import("@solana/web3.js");
    const keys = Keypair.generate();
    const dg = await req(0, "/groups", {
      name: "Quỹ học Web3",
      currency: "DEV",
      treasury: Keypair.generate().publicKey.toString(),
    });
    const { createPrivateKey, sign } = await import("node:crypto");
    const wc = await req(0, "/wallet/challenge", {
      address: keys.publicKey.toString(),
    });
    const pk = createPrivateKey({
      key: Buffer.concat([
        Buffer.from("302e020100300506032b657004220420", "hex"),
        Buffer.from(keys.secretKey.slice(0, 32)),
      ]),
      format: "der",
      type: "pkcs8",
    });
    await req(0, "/wallet/verify", {
      signature: sign(null, Buffer.from(wc.message), pk).toString("base64"),
    });
    const dp = "/groups/" + dg.group,
      plan = await req(0, dp + "/preview", { amount: 42 });
    const order = await req(0, dp + "/commands/deposit.request", {
      amount: 42,
      plan,
    });
    const proposal = await cmd(1, "activity.create", {
      title: "Bữa trưa cuối tuần",
      purpose: "Ăn trưa cùng nhóm",
      recipient: "Quán ăn",
      total: 120000,
      participants: [users[0].id, users[1].id],
    });
    await visit(5, "/funds", "Tổng quan cá nhân");
    await page.getByRole("heading", { name: "Chờ bạn duyệt" }).waitFor();
    assert.equal(
      await page
        .getByRole("list", { name: "Các quỹ của tôi" })
        .getByRole("listitem")
        .count(),
      2,
    );
    const ownBalance = (await req(0, endpoint)).members[users[0].id].balance;
    assert.equal(
      await page.locator(".balance-lead > strong").innerText(),
      ownBalance.toLocaleString("vi-VN") + " ₫",
    );
    if (process.env.NPAY_HOME_SCREENSHOT)
      await page.screenshot({
        path: process.env.NPAY_HOME_SCREENSHOT + "-" + width + ".png",
        fullPage: true,
      });
    await page.getByLabel("Đơn vị tổng quan").selectOption("DEV");
    assert.equal(
      await page.locator(".balance-lead > strong").innerText(),
      "0 lamport",
    );
    await page.getByRole("link", { name: /Bữa trưa cuối tuần/ }).click();
    await page.waitForURL(origin + base + "/a/" + proposal.activity);
    await page.getByRole("button", { name: "Đồng ý phần chi" }).click();
    await page.getByRole("button", { name: "Rút đồng ý" }).waitFor();
    assert.ok(
      !(await req(0, "/me")).groups
        .flatMap((g) => g.tasks)
        .some((t) => t.id === proposal.activity),
    );
    await visit(
      28,
      "/g/" + dg.group + "/orders/" + order.order + "/sign",
      "Xác nhận giao dịch Devnet",
    );
    await visit(29, base + "/history", "Lịch sử giao dịch");
    await page.getByRole("link", { name: "Biên nhận →" }).first().click();
    await heading(30, "Biên nhận");
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(7, base, groupName);
    await visit(18, url, "Bữa ăn tập thể");
    await visit(25, base + "/loans/" + loan.loan, "Chi tiết khoản vay");
    await page.locator(".topbar").getByRole("button", { name: "English" }).click();
    await page
      .getByRole("heading", { name: "Loan details", exact: true })
      .waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    await checkTripBrowser({page,browser,origin,req,users,authRoute,mobile: width<700,receiver,apiURL});
    await checkAccountBrowser({browser,origin,users,tokens,authRoute,mobile: width<700});
    assert.deepEqual(errors, []);
    assert.equal(visited.size, 30);
    console.log(
      `Passed at ${width}px: OCR, portion claims, task inbox, decoded repayment VietQR, language switching and 30 navigation screens.`,
    );
  } catch (error) {
    if (activePage)
      console.error(
        "Browser stopped at",
        new URL(activePage.url()).pathname,
        (await activePage.locator("body").innerText()).slice(0, 1300),
      );
    throw error;
  } finally {
    if (browser) await browser.close();
    if (vite) await vite.close();
    if (server) await new Promise((done) => server.close(done));
    await close();
  }
}
await checkScreens(1440, 1000);
await checkScreens(390, 844);

import assert from "node:assert/strict";

export async function checkAccountBrowser({
  browser,
  origin,
  users,
  tokens,
  authRoute,
  mobile,
}) {
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 1000 },
  });
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  let sent = 0,
    changed = 0;
  const user = {
    ...users[0],
    aud: "authenticated",
    role: "authenticated",
    app_metadata: { provider: "email" },
    user_metadata: {},
  };
  try {
    await page.route("**/auth-test/auth/v1/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname.endsWith("/recover")) {
        sent++;
        assert.equal(req.postDataJSON().email, users[0].email);
        assert.equal(
          url.searchParams.get("redirect_to"),
          origin + "/reset-password",
        );
        return route.fulfill({ json: {} });
      }
      if (url.pathname.endsWith("/user")) {
        if (req.method() === "PUT") {
          changed++;
          assert.equal(req.postDataJSON().password, "new-browser-password-123");
        }
        return route.fulfill({ json: user });
      }
      return authRoute(route);
    });
    await page.goto(origin + "/login");
    await page
      .getByRole("link", { name: "Quên mật khẩu?", exact: true })
      .click();
    await page.getByLabel("Email", { exact: true }).fill(users[0].email);
    await page.getByRole("button", { name: "Gửi liên kết đặt lại" }).click();
    await page.getByText(/Nếu email đã có tài khoản/).waitFor();
    assert.equal(sent, 1);
    await page.goto(
      origin + "/reset-password#error=access_denied&error_code=otp_expired",
    );
    await page.getByText(/Liên kết không hợp lệ hoặc đã hết hạn/).waitFor();
    assert.equal(
      await page.getByLabel("Mật khẩu mới", { exact: true }).count(),
      0,
    );
    const hash = new URLSearchParams({
      access_token: tokens[0],
      refresh_token: "browser-recovery-refresh",
      expires_in: "3600",
      token_type: "bearer",
      type: "recovery",
    });
    // Opening an email link starts a new document; changing only the hash of
    // the expired-link page would not reinitialize the Supabase client.
    await page.goto("about:blank");
    await page.goto(origin + "/reset-password#" + hash);
    await page
      .getByLabel("Mật khẩu mới", { exact: true })
      .fill("new-browser-password-123");
    await page
      .getByLabel("Nhập lại mật khẩu")
      .fill("mismatched-browser-password");
    await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Hai mật khẩu chưa khớp." })
      .waitFor();
    assert.equal(changed, 0);
    await page.getByLabel("Nhập lại mật khẩu").fill("new-browser-password-123");
    await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
    await page.getByText(/Đã cập nhật mật khẩu/).waitFor();
    assert.equal(changed, 1);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.getByRole("link", { name: "Về chuyến đi của tôi" }).click();
    await page
      .getByRole("heading", { name: "Chuyến đi của tôi", exact: true })
      .waitFor();
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(
      "Account screen",
      new URL(page.url()).pathname,
      (await page.locator("body").innerText()).slice(0, 1000),
    );
    throw error;
  } finally {
    await page.close();
  }
}

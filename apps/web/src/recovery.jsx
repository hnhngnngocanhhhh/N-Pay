import { useState } from "react";
import { Link } from "react-router-dom";
import { auth } from "./client";
import { tr } from "./locale";
import { AuthHeader, Button, Field, Form, Notice, Panel, useTask } from "./ui";

export function RecoveryPage({ reset, session }) {
  const task = useTask();
  const [done, setDone] = useState(false);
  const [linkError] = useState(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    return (
      params.has("error") ||
      new URLSearchParams(window.location.search).has("error")
    );
  });
  async function submit(values) {
    if (!auth)
      throw Error(
        tr("Dịch vụ tài khoản chưa được kết nối. Vui lòng thử lại sau."),
      );
    if (reset) {
      if (values.password !== values.confirm)
        throw Error(tr("Hai mật khẩu chưa khớp."));
      const { error } = await auth.updateUser({ password: values.password });
      if (error) throw error;
    } else {
      const { error } = await auth.resetPasswordForEmail(
        values.email.trim().toLowerCase(),
        {
          redirectTo: new URL("/reset-password", window.location.origin).href,
        },
      );
      if (error) throw error;
    }
    setDone(true);
  }
  return (
    <main className="auth">
      <AuthHeader />
      <Panel>
        <h1>{tr(reset ? "Đặt lại mật khẩu" : "Quên mật khẩu")}</h1>
        {done ? (
          <>
            <Notice type="success">
              {tr(
                reset
                  ? "Đã cập nhật mật khẩu. Hãy dùng mật khẩu mới ở lần đăng nhập tiếp theo."
                  : "Nếu email đã có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu. Hãy kiểm tra cả thư mục spam.",
              )}
            </Notice>
            <Button to={reset ? "/" : "/login"}>
              {tr(reset ? "Về chuyến đi của tôi" : "Về đăng nhập")}
            </Button>
          </>
        ) : reset && session === undefined ? (
          <p role="status">{tr("Đang kiểm tra liên kết…")}</p>
        ) : reset && (!session || linkError) ? (
          <>
            <Notice type="error">
              {tr(
                "Liên kết không hợp lệ hoặc đã hết hạn. Hãy yêu cầu một liên kết mới.",
              )}
            </Notice>
            <Button to="/forgot-password">{tr("Yêu cầu liên kết mới")}</Button>
          </>
        ) : (
          <>
            <p className="intro">
              {tr(
                reset
                  ? "Dùng mật khẩu từ 12 đến 128 ký tự."
                  : "Nhập email tài khoản để nhận liên kết đặt lại mật khẩu.",
              )}
            </p>
            <Form
              task={task}
              submit={submit}
              cta={tr(reset ? "Lưu mật khẩu mới" : "Gửi liên kết đặt lại")}
            >
              {reset ? (
                <>
                  <Field label={tr("Mật khẩu mới")}>
                    <input
                      type="password"
                      name="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                    />
                  </Field>
                  <Field label={tr("Nhập lại mật khẩu")}>
                    <input
                      type="password"
                      name="confirm"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                    />
                  </Field>
                </>
              ) : (
                <Field label="Email">
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                  />
                </Field>
              )}
            </Form>
          </>
        )}
        <div className="auth-bottom">
          <Link to="/login">{tr("Về đăng nhập")}</Link>
        </div>
      </Panel>
    </main>
  );
}

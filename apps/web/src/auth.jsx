import { tr } from "./locale";
import React, { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { auth, configured, register } from "./client";
import { AuthHeader, Field, Form, Panel, Notice, useTask } from "./ui";
import { returnPath } from "../../../shared/return-path.mjs";
export function AuthPage({ step, signedIn }) {
  const [query] = useSearchParams();
  const invite = query.get("invite")?.match(/^[0-9a-f-]{36}$/i)?.[0];
  const next = query.get("next");
  const destination = invite
    ? "/join/" + invite
    : next === "join"
      ? "/join"
      : returnPath(next);
  const joining = !invite && destination.split("?")[0] === "/join";
  const { state } = useLocation();
  const joinState = joining ? state : null;
  const suffix = invite
    ? "?invite=" + invite
    : next
      ? "?next=" + encodeURIComponent(next === "join" ? "join" : destination)
      : "";
  const [proof] = useState(() => sessionStorage.getItem("npay-proof"));
  const task = useTask(),
    nav = useNavigate(),
    [email, setEmail] = useState(sessionStorage.getItem("npay-email") || "");
  const [now, tick] = useState(Date.now()),
    [sent, setSent] = useState(
      Number(sessionStorage.getItem("npay-sent") || 0),
    );
  useEffect(() => {
    if (step !== "verify") return;
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);
  const remaining = Math.max(0, 60 - Math.floor((now - sent) / 1000));
  async function send(address) {
    await register("send", { email: address });
    const stamp = Date.now();
    sessionStorage.setItem("npay-email", address);
    sessionStorage.setItem("npay-sent", stamp);
    setSent(stamp);
    setEmail(address);
    nav("/verify" + suffix, { state: joinState });
  }
  async function submit(d) {
    if (!configured)
      throw Error(
        tr("Dịch vụ tài khoản chưa được kết nối. Vui lòng thử lại sau."),
      );
    if (step === "signup") {
      sessionStorage.setItem("npay-name", d.name || "");
      return send(d.email.trim().toLowerCase());
    }
    if (step === "verify") {
      const { proof } = await register("verify", { email, token: d.token });
      sessionStorage.setItem("npay-proof", proof);
      nav("/password" + suffix, { state: joinState });
      return;
    }
    if (step === "password") {
      if (d.password !== d.confirm) throw Error(tr("Hai mật khẩu chưa khớp."));
      await register("finish", {
        email,
        proof,
        password: d.password,
        name: sessionStorage.getItem("npay-name"),
      });
      const { error } = await auth.signInWithPassword({
        email,
        password: d.password,
      });
      for (const k of ["npay-email", "npay-sent", "npay-name", "npay-proof"])
        sessionStorage.removeItem(k);
      if (error) {
        nav("/login" + suffix, { state: joinState });
        return;
      }
    } else {
      const { error } = await auth.signInWithPassword({
        email: d.email,
        password: d.password,
      });
      if (error) throw error;
    }
    nav(destination, {
      state: joinState,
    });
  }
  const title = {
    login: tr("Đăng nhập"),
    signup: tr("Đăng ký tài khoản"),
    verify: tr("Xác minh email"),
    password: tr("Đặt mật khẩu"),
  }[step];
  if (step === "password" && !proof)
    return (
      <Navigate
        replace
        to={signedIn ? (joining ? "/join" : "/") : "/signup" + suffix}
        state={joinState}
      />
    );
  return (
    <main className="auth">
      <AuthHeader />
      <Panel>
        <h1>{title}</h1>
        <p className="intro">
          {step === "verify"
            ? tr("Nhập mã 6 chữ số đã gửi tới ") + email
            : step === "password"
              ? tr("Dùng mật khẩu từ 12 đến 128 ký tự.")
              : step === "signup"
                ? tr("Dùng email để nhận lời mời và xác nhận tài khoản.")
                : invite
                  ? tr("Đăng nhập bằng email được mời để xem lời mời vào nhóm.")
                  : joining
                    ? tr("Đăng nhập để kiểm tra mã và tham gia chuyến đi.")
                    : tr(
                        "Đăng nhập để xem chuyến đi, chọn món và theo dõi công nợ.",
                      )}
        </p>
        {!configured && (
          <Notice>
            {tr("Dịch vụ tài khoản chưa được kết nối. Vui lòng thử lại sau.")}
          </Notice>
        )}
        {step === "login" &&
          new URLSearchParams(location.search).has("expired") && (
            <Notice>{tr("Phiên đã hết hạn. Hãy đăng nhập lại.")}</Notice>
          )}
        <Form
          task={task}
          submit={submit}
          cta={step === "signup" ? tr("Gửi mã xác minh") : title}
        >
          {step === "signup" && (
            <Field label={tr("Tên hiển thị")}>
              <input name="name" maxLength="70" autoComplete="nickname" />
            </Field>
          )}
          {["login", "signup"].includes(step) && (
            <Field label="Email">
              <input name="email" type="email" autoComplete="email" required />
            </Field>
          )}
          {step === "verify" && (
            <Field label={tr("Mã xác minh")}>
              <input
                name="token"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength="6"
                autoComplete="one-time-code"
                required
              />
            </Field>
          )}
          {["login", "password"].includes(step) && (
            <Field label={tr("Mật khẩu")}>
              <input
                type="password"
                name="password"
                autoComplete={
                  step === "login" ? "current-password" : "new-password"
                }
                minLength={step === "password" ? 12 : 1}
                maxLength="128"
                required
              />
            </Field>
          )}
          {step === "password" && (
            <Field label={tr("Nhập lại mật khẩu")}>
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                required
              />
            </Field>
          )}
          {step === "login" && (
            <label className="inline-check">
              <input
                type="checkbox"
                defaultChecked={localStorage.getItem("npay-remember") !== "no"}
                onChange={(e) =>
                  localStorage.setItem(
                    "npay-remember",
                    e.target.checked ? "yes" : "no",
                  )
                }
              />
              {tr("Ghi nhớ trên thiết bị này")}
            </label>
          )}
        </Form>
        {step === "verify" && (
          <button
            className="text-button"
            disabled={remaining > 0 || task.busy || !email}
            onClick={() => task.run(() => send(email))}
          >
            {remaining
              ? tr("Gửi lại sau ") + remaining + tr(" giây")
              : tr("Gửi lại mã")}
          </button>
        )}
        <div className="auth-bottom">
          {step === "login" && (
            <Link to="/forgot-password">{tr("Quên mật khẩu?")}</Link>
          )}
          {step === "login" ? (
            <Link to={"/signup" + suffix} state={joinState}>
              {tr("Tạo tài khoản")}
            </Link>
          ) : (
            <Link to={"/login" + suffix} state={joinState}>
              {tr("Về đăng nhập")}
            </Link>
          )}
        </div>
      </Panel>
    </main>
  );
}

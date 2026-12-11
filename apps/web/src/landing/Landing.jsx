import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { tr } from "../locale";
import { normalizeFundCode } from "../fund-code";
import { BrandLogo, Language } from "../ui";
import groupFund from "./assets/group-fund-friends.webp";
import s from "./Landing.module.css";

const steps = [
  [
    "Chụp hóa đơn tại quán",
    "Ai trong nhóm cũng có thể chụp bill. OCR đọc tên món và giá để bạn kiểm tra rồi ghi người đã ứng tiền.",
  ],
  [
    "Mỗi người chọn món",
    "Chọn những món mình dùng. Món gọi chung chia đều cho người chọn; cả nhóm có thể xem lại ảnh và phần tiền từng người.",
  ],
  [
    "Hoàn tiền theo nhịp của bạn",
    "Trả ngay sau bữa ăn, trả từng phần hoặc gộp cuối chuyến. Mỗi lần người nhận xác nhận, số nợ được cập nhật.",
  ],
];

function Wordmark() {
  return (
    <a href="#top" className="brand" aria-label={tr("N-Pay trang chủ")}>
      <BrandLogo />
    </a>
  );
}

export default function Landing({ signedIn = false }) {
  const nav = useNavigate();
  const [input, setInput] = useState("");
  const [invalid, setInvalid] = useState(false);
  function continueWithCode(event) {
    event.preventDefault();
    const fundCode = normalizeFundCode(input);
    if (!fundCode) {
      setInvalid(true);
      event.currentTarget.elements.fundCode.focus();
      return;
    }
    nav("/join", { state: { fundCode } });
  }
  const start = signedIn ? "/new" : "/signup";
  const account = signedIn ? "/" : "/login";
  const accountLabel = tr(signedIn ? "Chuyến đi của tôi" : "Đăng nhập");
  useEffect(() => {
    const previous = document.title;
    document.title = tr("N-Pay · Chi phí chuyến đi");
    const fragment = window.location.hash.slice(1);
    const frame = requestAnimationFrame(() =>
      document.getElementById(fragment)?.scrollIntoView(),
    );
    return () => {
      cancelAnimationFrame(frame);
      document.title = previous;
    };
  }, []);
  return (
    <div className={s.landing} id="top">
      <header className={s.header}>
        <div className={s.wrap + " " + s.nav}>
          <Wordmark />
          <nav className={s.navlinks} aria-label={tr("Điều hướng chính")}>
            <a href="#features">{tr("Cách hoạt động")}</a>
            <a href="#join-fund">{tr("Tham gia chuyến đi")}</a>
          </nav>
          <div className={s.account}>
            <Link to={account}>{accountLabel}</Link>
            <Link className="btn secondary" to={signedIn ? "/new" : "/signup"}>
              {tr(signedIn ? "Tạo chuyến đi" : "Đăng ký")}
            </Link>
            <Language />
          </div>
        </div>
      </header>
      <main className={s.wrap}>
        <section className={s.hero} aria-labelledby="landing-title">
          <div>
            <h1 id="landing-title">{tr("Chia tiền suốt chuyến đi")}</h1>
            <p className={s.lead}>
              {tr(
                "Một người ứng tiền, cả nhóm chọn món. N-Pay cộng từng hóa đơn để bạn biết mình đã tiêu bao nhiêu và còn phải trả ai.",
              )}
            </p>
            <div className={s.actions}>
              <Link to={start} className="btn primary">
                {tr("Tạo chuyến đi")}
              </Link>
              <a href="#join-fund">{tr("Tôi có mã chuyến đi")}</a>
            </div>
          </div>
          <img
            className={s.heroIllustration}
            src={groupFund}
            width="1536"
            height="1024"
            alt={tr(
              "Năm người bạn góp tiền vào hũ quỹ chung, một bạn ghi lại khoản góp.",
            )}
            fetchPriority="high"
          />
        </section>
        <section
          id="features"
          className={s.workflow}
          aria-labelledby="workflow-heading"
        >
          <h2 id="workflow-heading">{tr("Từ hóa đơn đến công nợ")}</h2>
          <ol className={s.steps}>
            {steps.map(([title, copy]) => (
              <li key={title}>
                <h3>{tr(title)}</h3>
                <p>{tr(copy)}</p>
              </li>
            ))}
          </ol>
        </section>
        <section
          id="join-fund"
          className={s.joinFund}
          aria-labelledby="join-heading"
        >
          <div>
            <h2 id="join-heading">{tr("Bạn đã có mã chuyến đi?")}</h2>
            <p id="join-hint">
              {tr(
                "Nhập mã 9 chữ số bạn bè gửi để xem tên chuyến đi và tham gia.",
              )}
            </p>
          </div>
          <form onSubmit={continueWithCode}>
            <label htmlFor="landing-fund-code">{tr("Mã chuyến đi")}</label>
            <div className={s.joinControls}>
              <input
                id="landing-fund-code"
                name="fundCode"
                type="text"
                inputMode="numeric"
                maxLength={16}
                autoComplete="off"
                placeholder={tr("Nhập mã 9 chữ số")}
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  setInvalid(false);
                }}
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? "join-error" : "join-hint"}
              />
              <button className="btn primary" type="submit">
                {signedIn ? tr("Kiểm tra mã") : tr("Đăng nhập để tiếp tục")}
              </button>
            </div>
            {invalid && (
              <p className={s.codeError} role="alert" id="join-error">
                {tr("Mã chuyến đi gồm 9 chữ số.")}
              </p>
            )}
          </form>
        </section>
      </main>
      <footer className={s.footer}>
        <div className={s.wrap + " " + s.foot}>
          <Wordmark />
          <div className={s.footerLinks}>
            <Link to={account}>{accountLabel}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

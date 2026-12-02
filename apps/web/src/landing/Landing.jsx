import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { tr } from "../locale";
import { normalizeFundCode } from "../fund-code";
import { BrandLogo, Language } from "../ui";
import groupFund from "./assets/group-fund-friends.webp";
import s from "./Landing.module.css";

const steps = [
  [
    "Góp vào quỹ của mình",
    "Với quỹ VNĐ, mỗi người góp đủ 300.000 ₫ để kích hoạt. Tiền chuyển vào tài khoản nhóm đã chọn và được ghi vào số dư riêng sau khi đối soát.",
  ],
  [
    "Duyệt phần mình trả",
    "Người tổ chức chọn những ai tham gia. Mỗi người thấy số tiền mình cần trả và tự xác nhận. Nếu thiếu, họ có thể nạp thêm hoặc hỏi vay một người trong nhóm.",
  ],
  [
    "Kiểm tra tiền đã chi",
    "Khi mọi người đồng ý và đủ tiền, nhóm chốt khoản chi. Sau khi thanh toán được xác nhận, từng người có thể mở biên nhận để kiểm tra phần của mình.",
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
  const accountLabel = tr(signedIn ? "Tổng quan cá nhân" : "Đăng nhập");
  useEffect(() => {
    const previous = document.title;
    document.title = tr("N-Pay · Quỹ chung cho nhóm bạn");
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
            <a href="#join-fund">{tr("Tham gia quỹ")}</a>
          </nav>
          <div className={s.account}>
            <Link to={account}>{accountLabel}</Link>
            <Link className="btn secondary" to={signedIn ? "/new" : "/signup"}>
              {tr(signedIn ? "Tạo nhóm" : "Đăng ký")}
            </Link>
            <Language />
          </div>
        </div>
      </header>
      <main className={s.wrap}>
        <section className={s.hero} aria-labelledby="landing-title">
          <div>
            <h1 id="landing-title">{tr("Quỹ chung cho nhóm bạn")}</h1>
            <p className={s.lead}>
              {tr(
                "N-Pay giúp nhóm bạn góp tiền trước cho những bữa ăn và chuyến đi. Mỗi người có số dư riêng, duyệt phần mình trả và xem lại từng khoản trong sổ quỹ chung.",
              )}
            </p>
            <div className={s.actions}>
              <Link to={start} className="btn primary">
                {tr("Tạo nhóm")}
              </Link>
              <a href="#join-fund">{tr("Tôi có mã quỹ")}</a>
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
          <h2 id="workflow-heading">{tr("Cách quỹ hoạt động")}</h2>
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
            <h2 id="join-heading">{tr("Bạn đã có mã quỹ?")}</h2>
            <p id="join-hint">
              {tr(
                "Nhập 9 chữ số bạn nhận được từ điều phối viên. Bạn sẽ thấy tên quỹ trước khi xác nhận tham gia.",
              )}
            </p>
          </div>
          <form onSubmit={continueWithCode}>
            <label htmlFor="landing-fund-code">{tr("Mã quỹ")}</label>
            <div className={s.joinControls}>
              <input
                id="landing-fund-code"
                name="fundCode"
                type="text"
                inputMode="numeric"
                maxLength={16}
                autoComplete="off"
                placeholder="000 000 000"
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
                {tr("Mã quỹ gồm 9 chữ số.")}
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

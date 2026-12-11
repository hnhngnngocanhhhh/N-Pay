import { locale, switchLanguage, tr } from "./locale";
import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import { states } from "./client";
export const Context = createContext(null);
export const useApp = () => useContext(Context);
export function Language() {
  const english = locale === "vi";
  const label = english ? "English" : "Tiếng Việt";
  return (
    <button
      type="button"
      className="language-switch"
      lang={english ? "en" : "vi"}
      aria-label={label}
      title={english ? "Switch to English" : "Chuyển sang tiếng Việt"}
      onClick={switchLanguage}
    >
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      >
        <circle cx="10" cy="10" r="8" />
        <ellipse cx="10" cy="10" rx="3.5" ry="8" />
        <path d="M2 10h16" />
      </svg>
      <span className="language-full">{label}</span>
      <span className="language-short">{english ? "EN" : "VI"}</span>
    </button>
  );
}
export function useTask() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    lock = useRef(false);
  async function run(fn) {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      setError(e.message || tr("Chưa thể xử lý yêu cầu."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { run, busy, error, setError };
}
export function useRead(loader, key) {
  const [value, setValue] = useState(null),
    [error, setError] = useState(""),
    [v, bump] = useState(0);
  useEffect(() => {
    let current = true;
    setError("");
    setValue(null);
    loader()
      .then((d) => {
        if (current) setValue(d);
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [key, v]);
  return { value, error, retry: () => bump(v + 1) };
}
export function BrandLogo() {
  return (
    <img src="/n-pay-logo.svg?v=hu-quy" width="280" height="102" alt="N-Pay" />
  );
}
export function Brand() {
  return (
    <Link className="brand" to="/">
      <BrandLogo />
    </Link>
  );
}
export function AuthHeader() {
  return (
    <header className="auth-bar">
      <Brand />
      <Language />
    </header>
  );
}
export function Heading({ title, sub, children }) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </header>
  );
}
export function Panel({ title, tools, children, body = true, foot }) {
  return (
    <section className="panel">
      {title && (
        <div className="panel-heading">
          <h2>{title}</h2>
          {tools}
        </div>
      )}
      {body ? <div className="panel-body">{children}</div> : children}
      {foot && <div className="panel-foot">{foot}</div>}
    </section>
  );
}
export function Field({ label, hint, children }) {
  const id = useId();
  const control =
    React.isValidElement(children) &&
    ["input", "select", "textarea"].includes(children.type)
      ? React.cloneElement(children, {
          ...(!children.props["aria-label"] &&
          !children.props["aria-labelledby"]
            ? { "aria-labelledby": id }
            : {}),
          ...(hint && !children.props["aria-describedby"]
            ? { "aria-describedby": id + "-hint" }
            : {}),
        })
      : children;
  return (
    <div className="field">
      <label>
        <span id={id}>{label}</span>
        {control}
      </label>
      {hint && <small id={id + "-hint"}>{hint}</small>}
    </div>
  );
}
export function Notice({ children, type = "warning" }) {
  return children ? (
    <div
      role={type === "error" ? "alert" : "status"}
      className={"notice " + type}
    >
      {children}
    </div>
  ) : null;
}
export function Feedback({ task }) {
  return (
    <>
      <Notice type="error">{task.error}</Notice>
      {task.busy && (
        <p role="status" className="muted">
          {tr("Đang xử lý…")}
        </p>
      )}
    </>
  );
}
export function Button({
  to,
  children,
  secondary = false,
  danger = false,
  ...rest
}) {
  const className =
    "btn " + (danger ? "danger" : secondary ? "secondary" : "primary");
  return to ? (
    <Link className={className} to={to}>
      {children}
    </Link>
  ) : (
    <button className={className} {...rest}>
      {children}
    </button>
  );
}
export function Empty({ children }) {
  return (
    <div className="empty">
      <p>{children}</p>
    </div>
  );
}
export function Stats({ rows }) {
  return (
    <div className="stats">
      {rows.map(([title, value, note], i) => (
        <div className="stat" key={title}>
          <span>{title}</span>
          <strong className={i === 0 ? "brand-accent" : ""}>{value}</strong>
          <small>{note}</small>
        </div>
      ))}
    </div>
  );
}
export function Details({ rows }) {
  return (
    <dl className="detail-list">
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Table({
  headers,
  rows,
  empty = tr("Chưa có bản ghi."),
  className = "",
}) {
  return rows.length ? (
    <div className="table-wrap">
      <table className={className}>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i}>
              {cells.map((c, j) => (
                <td key={j} data-label={headers[j]}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty>{empty}</Empty>
  );
}
export function Badge({ state }) {
  return (
    <span
      className={
        "status " +
        (["confirmed", "paid", "held"].includes(state)
          ? "success"
          : ["failed", "declined"].includes(state)
            ? "error"
            : "warning")
      }
    >
      <i className="status-dot" />
      {states[state] || state}
    </span>
  );
}
export function Person({ m, you }) {
  return (
    <span className="person">
      <span className="avatar">{m.name.slice(0, 1).toUpperCase()}</span>
      <span>
        {m.name}
        {you && <small>{tr("(bạn)")}</small>}
      </span>
    </span>
  );
}
export function ReadState({ read }) {
  return read.error ? (
    <Notice type="error">
      <span>{read.error}</span>
      <Button secondary onClick={read.retry}>
        {tr("Thử lại")}
      </Button>
    </Notice>
  ) : (
    <p className="muted" role="status">
      {tr("Đang tải dữ liệu…")}
    </p>
  );
}
export function Form({ task, submit, children, cta }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        task.run(() => submit(data));
      }}
    >
      <fieldset disabled={task.busy}>
        {children}
        <Feedback task={task} />
        {cta && (
          <div className="actions right">
            <Button>{cta}</Button>
          </div>
        )}
      </fieldset>
    </form>
  );
}

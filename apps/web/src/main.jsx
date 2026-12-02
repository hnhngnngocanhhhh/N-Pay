import { tr } from "./locale";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, useLocation } from "react-router-dom";
import { Buffer } from "buffer";
import { api, auth } from "./client";
import {
  Brand,
  AuthHeader,
  Button,
  Context,
  Heading,
  Notice,
  ReadState,
  Language,
} from "./ui";
import { AuthPage } from "./auth";
import { InvitationPage } from "./invites";
import { CreateFund, Overview, Members } from "./groups";
import { Dashboard } from "./dashboard";
import { JoinFund } from "./fund-code";
import { Activities, ActivityForm, Activity } from "./activities";
import { Fund, Order, Loans, orderNames } from "./money";
import { StatementQueue } from "./bank";
import { Profile, History } from "./system";
import Landing from "./landing/Landing";
import "./styles.css";
globalThis.Buffer ||= Buffer;
function useSnapshot(path) {
  const [value, setValue] = useState(null),
    [error, setError] = useState(""),
    seq = useRef(0);
  async function refresh() {
    const n = ++seq.current;
    if (!path) return;
    try {
      const result = await api(path);
      if (n === seq.current) {
        setValue(result);
        setError("");
      }
      return result;
    } catch (e) {
      if (n === seq.current) setError(e.message);
      throw e;
    }
  }
  useEffect(() => {
    refresh().catch(() => {});
    return () => {
      seq.current++;
    };
  }, [path]);
  return { value, error, refresh, retry: () => refresh().catch(() => {}) };
}
function Page({ path, g }) {
  const { state } = useLocation();
  const [, root, id, section, item, sub] = path.split("/");
  if (root === "join")
    return id ? (
      <InvitationPage id={id} />
    ) : (
      <div className="narrow">
        <JoinFund initialCode={state?.fundCode} />
      </div>
    );
  if (root === "") return <Dashboard />;
  if (root === "new") return <CreateFund />;
  if (root === "profile" || root === "wallet")
    return <Profile wallet={root === "wallet"} />;
  if (root === "g" && g) {
    if (!section) return <Overview />;
    if (section === "bank") return <StatementQueue orderNames={orderNames} />;
    if (section === "members" || section === "manage")
      return <Members memberId={item} manage={section === "manage"} />;
    if (section === "fund" || section === "leave")
      return <Fund deposit={item === "deposit"} leave={section === "leave"} />;
    if (section === "activities")
      return item === "new" ? <ActivityForm /> : <Activities />;
    if (section === "a" && g.activities[item])
      return <Activity a={g.activities[item]} view={sub} />;
    if (section === "loans" && (!item || item === "new" || g.loans[item]))
      return <Loans l={g.loans[item]} create={item === "new"} />;
    if (section === "orders") {
      const o = g.orders.find((o) => o.id === item);
      if (o) return <Order o={o} chain={sub === "sign"} />;
    }
    if (section === "history") return <History id={item} />;
  }
  return (
    <Heading title={tr("Không tìm thấy trang")}>
      <Button to="/">{tr("Về nhóm của tôi")}</Button>
    </Heading>
  );
}
function Workspace({ homeRead, gid, path, uid }) {
  const home = homeRead.value,
    read = useSnapshot(gid ? "/groups/" + gid : null),
    g = read.value;
  const base = gid ? "/g/" + gid : "";
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        homeRead.retry();
        if (gid) read.retry();
      }
    };
    const timer = setInterval(onFocus, 45000);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [gid]);
  const ctx = {
    home,
    g,
    base,
    uid,
    refresh: homeRead.refresh,
    reload: read.refresh,
    cmd: async (kind, body, refresh = true) => {
      const r = await api("/groups/" + gid + "/commands/" + kind, body);
      if (refresh) await Promise.all([read.refresh(), homeRead.refresh()]);
      return r;
    },
  };
  const links = [
    [tr("Tổng quan cá nhân"), "/"],
    ...(gid
      ? [
          [tr("Quỹ của tôi"), base + "/fund"],
          [tr("Khoản vay"), base + "/loans"],
          [tr("Lịch sử"), base + "/history"],
        ]
      : [
          [tr("Tham gia quỹ"), "/join"],
          [tr("Ví của tôi"), "/wallet"],
        ]),
  ];
  return (
    <Context.Provider value={ctx}>
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <nav className="main-nav" aria-label={tr("Điều hướng chính")}>
            {links.map(([s, to]) => (
              <Link
                key={s}
                className={
                  path === to || path.startsWith(to + "/") ? "active" : ""
                }
                to={to}
              >
                {s}
              </Link>
            ))}
          </nav>
          <div className="topbar-actions">
            <Link to="/profile" className="account-link">
              <span className="avatar">
                {home.user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="account-name">{home.user.name} ▾</span>
            </Link>
            <Language />
          </div>
        </div>
      </header>
      <main className="page">
        {path !== "/" && (
          <nav className="breadcrumbs">
            <span>
              <Link to="/">{tr("Tổng quan cá nhân")}</Link>
            </span>
            {g && (
              <span>
                <Link to={base}>{g.name}</Link>
              </span>
            )}
          </nav>
        )}
        {((read.error && g) || homeRead.error) && (
          <Notice type="error">
            <span>
              {read.error || homeRead.error}
              {tr(" · Dữ liệu có thể đã cũ.")}
            </span>
            <Button
              secondary
              onClick={() => {
                read.retry();
                homeRead.retry();
              }}
            >
              {tr("Tải lại")}
            </Button>
          </Notice>
        )}
        {gid && !g ? (
          <ReadState read={read} />
        ) : (
          <Page key={path} path={path} g={g} />
        )}
      </main>
      <footer className="footer">
        <span>{tr("N-Pay · Quỹ nhóm")}</span>
        <span>
          {g?.currency === "DEV"
            ? tr("Solana Devnet · Tài sản thử nghiệm")
            : tr("Sổ quỹ cá nhân theo nhóm")}
        </span>
      </footer>
    </Context.Provider>
  );
}
function Signed({ uid }) {
  const read = useSnapshot("/me"),
    { pathname: path } = useLocation(),
    gid = path.startsWith("/g/") ? path.split("/")[2] : null;
  if (!read.value)
    return (
      <main className="auth">
        <AuthHeader />
        <ReadState read={read} />
      </main>
    );
  return (
    <Workspace
      key={gid || "home"}
      path={path}
      gid={gid}
      uid={uid}
      homeRead={read}
    />
  );
}
function App() {
  const { pathname, state } = useLocation(),
    [session, setSession] = useState(undefined);
  useEffect(() => {
    if (!auth) {
      setSession(null);
      return;
    }
    const {
      data: { subscription },
    } = auth.onAuthStateChange((event, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const step = pathname.slice(1);
  if (["login", "signup", "verify", "password"].includes(step)) {
    return <AuthPage key={step} step={step} signedIn={Boolean(session)} />;
  }
  if (session === undefined)
    return (
      <main className="auth">
        <AuthHeader />
        <p>{tr("Đang kiểm tra phiên…")}</p>
      </main>
    );
  if (pathname === "/welcome" || (pathname === "/" && !session)) {
    return <Landing signedIn={Boolean(session)} />;
  }
  if (!session) {
    const invite = pathname.match(/^\/join\/([0-9a-f-]{36})\/?$/i)?.[1];
    if (pathname === "/join" || pathname === "/join/")
      return <Navigate replace to="/login?next=join" state={state} />;
    return (
      <Navigate replace to={invite ? "/login?invite=" + invite : "/login"} />
    );
  }
  return <Signed key={session.user.id} uid={session.user.id} />;
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);

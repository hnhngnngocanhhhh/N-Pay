import { tr } from "./locale";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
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
import { RecoveryPage } from "./recovery";
import { ErrorBoundary } from "./error-boundary";
import { InvitationPage } from "./invites";
import { CreateFund, Overview, Members } from "./groups";
import { Dashboard } from "./dashboard";
import { JoinFund } from "./fund-code";
import { Activities, ActivityForm, Activity } from "./activities";
import { Fund, Order, Loans, orderNames } from "./money";
import { StatementQueue } from "./bank";
import { Profile, History } from "./system";
const Landing = lazy(() => import("./landing/Landing"));
const Assistant = lazy(() => import("./ai/Assistant"));
import { TripHome, NewTrip, TripOverview, TripDebts } from "./trips/Trips";
import { BillForm } from "./trips/BillForm";
import { Bill } from "./trips/Bill";
import { TripSummary } from "./trips/TripSummary";
import { MemberStatement } from "./trips/MemberStatement";
const Advances = lazy(() =>
  import("./trips/Advances").then((m) => ({ default: m.Advances })),
);
const Identity = lazy(() =>
  import("./Identity").then((m) => ({ default: m.Identity })),
);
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
  const { state, search } = useLocation();
  const [, root, id, section, item, sub] = path.split("/");
  if (root === "join")
    return id ? (
      <InvitationPage id={id} />
    ) : (
      <div className="narrow">
        <JoinFund
          trip
          initialCode={
            new URLSearchParams(search).get("code") || state?.fundCode
          }
        />
      </div>
    );
  if (root === "") return <TripHome />;
  if (root === "new") return <NewTrip />;
  if (root === "funds") return <Dashboard />;
  if (root === "legacy-new") return <CreateFund />;
  if (root === "wallet") return <Navigate replace to="/funds" />;
  if (root === "profile") return <Profile />;
  if (root === "identity") return <Identity />;
  if (root === "g" && g) {
    if (section === "ai") return <Assistant />;
    if (g.trip) {
      if (!section) return <TripOverview />;
      if (section === "debts") return <TripDebts />;
      if (section === "advances") return <Advances />;
      if (section === "summary") {
        if (!item) return <TripSummary />;
        return Object.hasOwn(g.members, item) ? (
          <MemberStatement memberId={item} />
        ) : (
          <Navigate replace to={"/g/" + g.id + "/summary"} />
        );
      }
      if (section === "bills" && item === "new" && !g.trip.closed)
        return <BillForm />;
      const bill =
        section === "bills" && g.trip.bills.find((b) => b.id === item);
      if (
        bill &&
        sub === "edit" &&
        bill.status === "choosing" &&
        !g.trip.closed
      )
        return <BillForm bill={bill} />;
      if (bill)
        return <Bill key={bill.id + ":" + (bill.revision || 1)} bill={bill} />;
      return <Navigate replace to={"/g/" + g.id} />;
    }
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
      if (o) return <Order o={o} />;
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
    // The group balance needs prompt bank updates. The home inbox changes less often.
    const homeTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        homeRead.retry();
        if (gid && !g?.trip) read.retry();
      }
    }, 45000);
    const groupTimer =
      g?.trip &&
      setInterval(() => {
        if (document.visibilityState === "visible") read.retry();
      }, 5000);
    if (!gid) homeRead.retry();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(homeTimer);
      clearInterval(groupTimer);
      window.removeEventListener("focus", onFocus);
    };
  }, [gid, Boolean(g?.trip)]);
  const ctx = {
    home,
    g,
    base,
    uid,
    refresh: homeRead.refresh,
    reload: read.refresh,
    cmd: async (kind, body, refresh = true) => {
      const r = await api("/groups/" + gid + "/commands/" + kind, body);
      // The write succeeded. Surface refresh failures in the read notices without
      // reporting the write as failed and encouraging a duplicate submission.
      if (refresh)
        await Promise.allSettled([read.refresh(), homeRead.refresh()]);
      return r;
    },
  };
  const legacy =
    (gid && g && !g.trip) || ["/funds", "/legacy-new"].includes(path);
  const links = legacy
    ? [
        [tr("Tổng quan cá nhân"), "/funds"],
        ...(gid
          ? [
              [tr("Quỹ của tôi"), base + "/fund"],
              [tr("Khoản vay"), base + "/loans"],
              [tr("Lịch sử"), base + "/history"],
              [tr("Trợ lý AI"), base + "/ai"],
            ]
          : [[tr("Tham gia quỹ"), "/join"]]),
      ]
    : [
        [tr("Chuyến đi của tôi"), "/"],
        ...(gid
          ? [
              [tr("Hóa đơn"), base],
              [tr("Công nợ"), base + "/debts"],
              [tr("Tổng kết"), base + "/summary"],
              [tr("Trợ lý AI"), base + "/ai"],
            ]
          : [[tr("Tham gia chuyến đi"), "/join"]]),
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
                  path === to || (to !== base && path.startsWith(to + "/"))
                    ? "active"
                    : ""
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
              <Link to={legacy ? "/funds" : "/"}>
                {tr(legacy ? "Tổng quan cá nhân" : "Chuyến đi của tôi")}
              </Link>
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
        <span>N-Pay</span>
        <span>
          {tr(legacy ? "Sổ quỹ cá nhân theo nhóm" : "Chi phí chuyến đi")}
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
  const { pathname, search, state } = useLocation(),
    [session, setSession] = useState(undefined);
  const navigate = useNavigate();
  useEffect(() => {
    if (!auth) {
      setSession(null);
      return;
    }
    const {
      data: { subscription },
    } = auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY")
        navigate("/reset-password", { replace: true });
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const step = pathname.slice(1);
  if (["forgot-password", "reset-password"].includes(step))
    return (
      <RecoveryPage
        key={step}
        reset={step === "reset-password"}
        session={session}
      />
    );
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
    const next = pathname + search;
    return (
      <Navigate
        replace
        to={
          invite
            ? "/login?invite=" + invite
            : "/login?next=" + encodeURIComponent(next)
        }
        state={state}
      />
    );
  }
  return <Signed key={session.user.id} uid={session.user.id} />;
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <ErrorBoundary>
      <Suspense
        fallback={
          <main className="auth">
            <AuthHeader />
            <p role="status">{tr("Đang tải dữ liệu…")}</p>
          </main>
        }
      >
        <App />
      </Suspense>
    </ErrorBoundary>
  </BrowserRouter>,
);

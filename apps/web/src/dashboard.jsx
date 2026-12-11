import { useState } from "react";
import { Link } from "react-router-dom";
import { funds } from "./client";
import { JoinFund } from "./fund-code";
import { Invitation } from "./invites";
import { tr } from "./locale";
import { Button, Empty, Heading, Panel, useApp } from "./ui";
import "./dashboard.css";

export function Dashboard() {
  const { home } = useApp();
  const { user, invites } = home;
  const groups = home.groups.filter(g=>!g.is_trip);
  const [selected, setSelected] = useState("VND");
  const [showAll, setShowAll] = useState(false);
  const pending = groups
    .flatMap((group) => group.tasks.map((task) => ({ ...task, group })))
    .sort(
      (a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id),
    );
  const currencies = [...new Set(groups.map((g) => g.currency))]
    .sort()
    .reverse();
  const currency = currencies.includes(selected)
    ? selected
    : currencies[0] || "VND";
  const scope = groups.filter((g) => g.currency === currency);
  const balance = scope.reduce((sum, g) => sum + g.me.balance, 0);
  const held = scope.reduce((sum, g) => sum + g.held, 0);
  const money = (n) => funds(n, { currency });
  return (
    <div
      className={groups.length ? "personal-home has-funds" : "personal-home"}
    >
      <Heading
        title={tr("Tổng quan cá nhân")}
        sub={tr("Xin chào, ") + user.name}
      >
        <Button to="/legacy-new">{tr("Tạo quỹ")}</Button>
      </Heading>
      <section className="balance-sheet" aria-label={tr("Số dư cá nhân")}>
        <div className="balance-lead">
          <div className="balance-label">
            <span>{tr("Số dư của tôi")}</span>
            {currencies.length > 1 && (
              <select
                aria-label={tr("Đơn vị tổng quan")}
                value={currency}
                onChange={(e) => setSelected(e.target.value)}
              >
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {c === "VND" ? "VNĐ" : "Devnet"}
                  </option>
                ))}
              </select>
            )}
          </div>
          <strong>{money(balance)}</strong>
          <small>
            {scope.length}{" "}
            {currency === "VND" ? tr("quỹ VNĐ") : tr("quỹ Devnet")}
          </small>
        </div>
        <dl className="balance-parts">
          <div>
            <dt>{tr("Khả dụng")}</dt>
            <dd>{money(balance - held)}</dd>
          </div>
          <div>
            <dt>{tr("Đang giữ cho hoạt động")}</dt>
            <dd>{money(held)}</dd>
          </div>
        </dl>
      </section>
      <div className="dashboard-columns">
        <div>
          {pending.length > 0 && (
            <Panel
              title={tr("Chờ bạn duyệt")}
              tools={<small>{pending.length}</small>}
              body={false}
              foot={
                pending.length > 4 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setShowAll(!showAll)}
                  >
                    {showAll ? tr("Thu gọn") : tr("Xem tất cả")}
                  </button>
                )
              }
            >
              <ul className="fund-list">
                {(showAll ? pending : pending.slice(0, 4)).map((task) => (
                  <li key={task.id}>
                    <Link
                      to={
                        "/g/" +
                        task.group.id +
                        (task.kind === "loan" ? "/loans/" : "/a/") +
                        task.id
                      }
                    >
                      <span className="fund-identity">
                        <strong>{task.title}</strong>
                        <small>
                          {task.group.name} ·{" "}
                          {task.kind === "loan"
                            ? tr("Duyệt khoản vay")
                            : tr("Xác nhận phần chi")}
                        </small>
                      </span>
                      <span className="fund-amount">
                        <strong>{funds(task.amount, task.group)}</strong>
                      </span>
                      <span className="open-fund" aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel
            title={tr("Các quỹ của tôi")}
            tools={
              <small>
                {groups.length} {tr("quỹ")}
              </small>
            }
            body={false}
          >
            {groups.length ? (
              <ul className="fund-list" aria-label={tr("Các quỹ của tôi")}>
                {groups.map((g) => (
                  <li key={g.id}>
                    <Link to={"/g/" + g.id}>
                      <span className="fund-initial" aria-hidden="true">
                        {Array.from(g.name)[0]}
                      </span>
                      <span className="fund-identity">
                        <strong>{g.name}</strong>
                        <small>
                          {g.coordinator
                            ? tr("Điều phối viên")
                            : tr("Thành viên")}{" "}
                          · {g.count}
                          {tr(" thành viên")}
                        </small>
                      </span>
                      <span className="fund-amount">
                        <strong>{funds(g.me.balance, g)}</strong>
                        <small>
                          {g.me.status === "leaving"
                            ? tr("Chờ tất toán")
                            : g.me.activated
                              ? tr("Đã kích hoạt")
                              : tr("Đang góp")}
                        </small>
                      </span>
                      <span aria-hidden="true" className="open-fund">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>
                {tr(
                  "Bạn chưa tham gia quỹ nào. Nhập mã được chia sẻ hoặc tạo quỹ đầu tiên của bạn.",
                )}
              </Empty>
            )}
          </Panel>
          {invites.length > 0 && (
            <section className="dashboard-invites">
              <h2>{tr("Lời mời đang chờ")}</h2>
              {invites.map((i) => (
                <Invitation key={i.id} invite={i} />
              ))}
            </section>
          )}
        </div>
        <JoinFund />
      </div>
    </div>
  );
}

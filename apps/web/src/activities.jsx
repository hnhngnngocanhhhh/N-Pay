import { tr } from "./locale";
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { activityPrerequisite, canJoin, funds, held, time } from "./client";
import {
  Badge,
  Button,
  Details,
  Feedback,
  Field,
  Form,
  Heading,
  Notice,
  Panel,
  Person,
  Table,
  useApp,
  useTask,
} from "./ui";
import { GroupNav } from "./groups";
const open = (a) => ["proposal", "short"].includes(a.status);
export function Activities() {
  const { g, base, uid } = useApp();
  const prerequisite = activityPrerequisite(g, uid);
  return (
    <>
      <Heading title={tr("Hoạt động của nhóm")} sub={g.name}>
        <Button to={base + (prerequisite?.path ?? "/activities/new")}>
          {prerequisite?.action ?? tr("+ Tạo hoạt động")}
        </Button>
      </Heading>
      <GroupNav />
      {prerequisite && <Notice type="info">{prerequisite.reason}</Notice>}
      <Panel title={tr("Danh sách hoạt động")} body={false}>
        <Table
          headers={[
            tr("Hoạt động"),
            tr("Thành viên"),
            tr("Tổng chi"),
            tr("Trạng thái"),
          ]}
          rows={Object.values(g.activities)
            .sort((a, b) => b.created.localeCompare(a.created))
            .map((a) => [
              <Link to={base + "/a/" + a.id}>{a.title}</Link>,
              Object.keys(a.parts).length,
              funds(a.total, g),
              <Badge state={a.status} />,
            ])}
          empty={tr("Chưa có hoạt động.")}
        />
      </Panel>
    </>
  );
}
export function ActivityForm({ a }) {
  const [initialVersion] = useState(a?.version);
  const { g, base, cmd, uid } = useApp(),
    nav = useNavigate(),
    task = useTask();
  const [step, setStep] = useState(0),
    [fields, setFields] = useState({
      title: a?.title || "",
      purpose: a?.purpose || "",
      total: a?.total || "",
      recipient: a?.recipient || "",
    }),
    [ids, setIds] = useState(a ? Object.keys(a.parts) : []);
  const participants = [...ids].sort();
  const prerequisite = activityPrerequisite(g, uid);
  if (!a && prerequisite)
    return (
      <div className="narrow">
        <Heading title={tr("Tạo hoạt động")} sub={g.name} />
        <Panel>
          <p>{prerequisite.reason}</p>
          <div className="actions">
            <Button to={base + prerequisite.path}>{prerequisite.action}</Button>
          </div>
        </Panel>
      </div>
    );
  const share = (i) =>
    Math.floor(Number(fields.total) / ids.length) +
    (i < Number(fields.total) % ids.length ? 1 : 0);
  const titles = [
    tr("Thông tin hoạt động"),
    tr("Chọn người tham gia"),
    tr("Kiểm tra đề xuất"),
  ];
  return (
    <div className="narrow">
      <Heading
        title={a ? tr("Sửa đề xuất") : tr("Tạo hoạt động")}
        sub={g.name}
      />
      <ol className="steps">
        {titles.map((t, i) => (
          <li key={t} className={step === i ? "current" : ""}>
            <span>{i + 1}</span>
            {t}
          </li>
        ))}
      </ol>
      <Panel title={titles[step]}>
        <Form
          task={task}
          cta={step === 2 ? tr("Gửi đề xuất") : tr("Tiếp tục")}
          submit={async (d) => {
            if (initialVersion !== a?.version)
              throw Error(
                tr("Phiên bản đã thay đổi. Hãy mở lại đề xuất trước khi sửa."),
              );
            if (!canJoin(g.members[uid]))
              throw Error(
                tr("Bạn cần kích hoạt quỹ và đủ điều kiện tạo hoạt động."),
              );
            if (step === 0) {
              setFields({ ...d, total: Number(d.total) });
              setStep(1);
              return;
            }
            if (step === 1) {
              if (ids.length < 2) throw Error(tr("Chọn ít nhất hai người."));
              setStep(2);
              return;
            }
            const r = await cmd(a ? "activity.edit" : "activity.create", {
              ...fields,
              participants,
              activity: a?.id,
              version: a?.version,
            });
            nav(base + "/a/" + r.activity);
          }}
        >
          {step === 0 && (
            <>
              <Field label={tr("Tên hoạt động")}>
                <input
                  name="title"
                  defaultValue={fields.title}
                  required
                  maxLength="160"
                />
              </Field>
              <Field label={tr("Mục đích chung")}>
                <textarea
                  name="purpose"
                  required
                  maxLength="600"
                  defaultValue={fields.purpose}
                />
              </Field>
              <Field
                label={
                  tr("Tổng chi (") +
                  (g.currency === "DEV" ? "lamport" : tr("VNĐ")) +
                  ")"
                }
              >
                <input
                  name="total"
                  type="number"
                  min="2"
                  step="1"
                  required
                  defaultValue={fields.total}
                />
              </Field>
              <Field
                label={
                  g.currency === "DEV"
                    ? tr("Ví nhận Devnet")
                    : tr("Tên người hưởng, ngân hàng và số tài khoản")
                }
              >
                <input
                  name="recipient"
                  required
                  defaultValue={fields.recipient}
                />
              </Field>
            </>
          )}
          {step === 1 && (
            <>
              {Object.values(g.members)
                .filter((m) => m.status !== "left")
                .map((m) => (
                  <label className="select-member" key={m.id}>
                    <input
                      type="checkbox"
                      disabled={!canJoin(m)}
                      checked={ids.includes(m.id)}
                      onChange={(e) =>
                        setIds(
                          e.target.checked
                            ? [...ids, m.id]
                            : ids.filter((x) => x !== m.id),
                        )
                      }
                    />
                    <Person m={m} you={uid === m.id} />
                    <small>
                      {canJoin(m)
                        ? funds(m.balance - held(g, m.id), g)
                        : tr("Chưa đủ điều kiện")}
                    </small>
                  </label>
                ))}
              <div className="selected-summary">
                {tr("Đã chọn ")}
                {ids.length}
                {tr(" người")}
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <Details
                rows={[
                  [tr("Tên hoạt động"), fields.title],
                  [tr("Mục đích"), fields.purpose],
                  [tr("Người nhận"), fields.recipient],
                  [tr("Tổng chi"), funds(fields.total, g)],
                ]}
              />
              <Table
                headers={[tr("Người tham gia"), tr("Phần chi")]}
                rows={participants.map((id, i) => [
                  g.members[id].name,
                  funds(share(i), g),
                ])}
              />
              <Notice>
                {tr(
                  "Từng người sẽ xác nhận phần của mình trước khi nhóm chốt chi.",
                )}
              </Notice>
            </>
          )}
          {step > 0 && (
            <button
              type="button"
              className="text-button"
              onClick={() => setStep(step - 1)}
            >
              {tr("← Quay lại")}
            </button>
          )}
        </Form>
      </Panel>
    </div>
  );
}
export function Activity({ a, view }) {
  const { g, uid, base, cmd } = useApp(),
    nav = useNavigate(),
    task = useTask(),
    [ack, setAck] = useState(false);
  const [version, acceptVersion] = useState(a.version);
  const url = base + "/a/" + a.id,
    mine = a.parts[uid],
    owner = a.creator === uid,
    rows = Object.entries(a.parts);
  const pendingLoans = Object.values(g.loans).filter(
    (l) =>
      l.activity === a.id && l.version === a.version && l.status === "pending",
  );
  const call = (kind, extra = {}) =>
    cmd(kind, { activity: a.id, version: a.version, ...extra });
  const missing = (id) =>
    Math.max(
      0,
      a.parts[id].share -
        a.parts[id].held -
        (g.members[id].balance - held(g, id)),
    );
  const terms = (
    <Details
      rows={[
        [tr("Mục đích"), a.purpose],
        [tr("Người tạo"), g.members[a.creator].name],
        [tr("Người nhận"), a.recipient],
        [tr("Tổng chi"), funds(a.total, g)],
        [tr("Phiên bản"), a.version],
        [tr("Trạng thái"), <Badge state={a.status} />],
      ]}
    />
  );
  const table = (
    <Table
      headers={[
        tr("Thành viên"),
        tr("Phần chi"),
        tr("Đang giữ"),
        tr("Đồng ý"),
        tr("Còn thiếu"),
      ]}
      rows={rows.map(([id, s]) => [
        <Person m={g.members[id]} you={uid === id} />,
        funds(s.share, g),
        funds(s.held, g),
        s.consent === true
          ? tr("Đã đồng ý")
          : s.consent === false
            ? tr("Đã từ chối")
            : tr("Chờ xác nhận"),
        open(a) ? funds(missing(id), g) : "—",
      ])}
    />
  );
  if (a.version !== version)
    return (
      <Notice>
        <span>
          {tr("Đề xuất đã thay đổi sang phiên bản ")}
          {a.version}
          {tr(". Hãy xem lại nội dung.")}
        </span>
        <Button onClick={() => acceptVersion(a.version)}>
          {tr("Xem phiên bản mới")}
        </Button>
      </Notice>
    );
  if (view === "edit") return <ActivityForm a={a} />;
  if (view === "close")
    return (
      <div className="medium">
        <Heading title={tr("Chốt và giữ tiền")} sub={a.title} />
        <Panel title={tr("Kiểm tra phần cam kết")}>
          {table}
          <Notice>
            {tr(
              "Chỉ giữ tiền khi tất cả thành viên đã đồng ý và đủ phần khả dụng.",
            )}
          </Notice>
          <Feedback task={task} />
          <div className="actions">
            <Link to={url}>{tr("Về hoạt động")}</Link>
            {owner && open(a) && (
              <Button
                disabled={task.busy}
                onClick={() =>
                  task.run(async () => {
                    await call("activity.close");
                    nav(url);
                  })
                }
              >
                {tr("Kiểm tra và chốt")}
              </Button>
            )}
          </div>
        </Panel>
      </div>
    );
  if (view === "cancel" || view === "leave")
    return (
      <div className="narrow">
        <Heading
          title={view === "cancel" ? tr("Hủy hoạt động") : tr("Rời hoạt động")}
          sub={a.title}
        />
        <Panel title={tr("Xác nhận quyết định")}>
          {terms}
          <Notice>
            {view === "cancel"
              ? tr(
                  "Khi hủy, tiền giữ được giải tỏa. Khoản vay đã giải ngân vẫn còn nghĩa vụ hoàn trả.",
                )
              : open(a)
                ? tr("Bạn có thể rút lại sự đồng ý trước khi chốt.")
                : tr(
                    "Phần chi vẫn được giữ. Bạn sẽ bị hạn chế tham gia mới trong 168 giờ.",
                  )}
          </Notice>
          <Form
            task={task}
            cta={
              view === "cancel"
                ? tr("Xác nhận hủy")
                : tr("Xác nhận rời hoạt động")
            }
            submit={async (d) => {
              await call(
                view === "cancel" ? "activity.cancel" : "activity.leave",
                { ...d, ack },
              );
              nav(url);
            }}
          >
            {view === "cancel" && a.status !== "cancelling" && (
              <Field label={tr("Lý do hủy")}>
                <textarea required name="reason" />
              </Field>
            )}
            {a.reason && <p>{a.reason}</p>}
            <label className="inline-check">
              <input
                required
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              {tr("Tôi đã đọc và đồng ý với các điều khoản trên.")}
            </label>
          </Form>
        </Panel>
      </div>
    );
  if (view === "pay")
    return (
      <div className="narrow">
        <Heading title={tr("Thanh toán hoạt động")} sub={a.title} />
        <Panel title={tr("Kiểm tra lệnh chi")}>
          {terms}
          <Notice>
            {g.currency === "DEV"
              ? tr("Ví giữ quỹ ký đúng lệnh trên Solana Devnet.")
              : tr(
                  "Người giữ quỹ chuyển đúng số tiền và nội dung lệnh. Khoản giữ được duy trì đến khi đối soát sao kê.",
                )}
          </Notice>
          <Feedback task={task} />
          <div className="actions">
            <Link to={url}>{tr("Về hoạt động")}</Link>
            {a.order ? (
              <Button to={base + "/orders/" + a.order}>
                {tr("Tra cứu lệnh chi")}
              </Button>
            ) : (
              <Button
                disabled={task.busy || !owner || a.status !== "held"}
                onClick={() =>
                  task.run(async () => {
                    const r = await call("payment.request");
                    nav(base + "/orders/" + r.order);
                  })
                }
              >
                {tr("Tạo lệnh thanh toán")}
              </Button>
            )}
          </div>
        </Panel>
      </div>
    );
  return (
    <>
      <Heading title={a.title} sub={g.name + tr(" · Phiên bản ") + a.version} />
      <div className="columns balanced decision-layout">
        <div className="stack">
          <Panel title={tr("Chi tiết đề xuất")}>{terms}</Panel>
          {pendingLoans.length > 0 && (
            <Panel title={tr("Yêu cầu vay đang chờ")} body={false}>
              <Table
                headers={[
                  tr("Người vay"),
                  tr("Số tiền"),
                  tr("Chờ xác nhận từ"),
                ]}
                rows={pendingLoans.map((l) => [
                  g.members[l.borrower].name,
                  funds(l.amount, g),
                  <Link to={base + "/loans/" + l.id}>
                    {g.members[l.lender].name}
                  </Link>,
                ])}
              />
            </Panel>
          )}
          <Panel title={tr("Phần chi và xác nhận")} body={false}>
            {table}
          </Panel>
        </div>
        <Panel title={tr("Phần của bạn")}>
          <div className="large-amount">{funds(mine?.share || 0, g)}</div>
          <p>
            {mine
              ? tr("Chỉ phần đã đồng ý mới được chốt.")
              : tr("Bạn không có tên trong danh sách chia tiền.")}
          </p>
          <Feedback task={task} />
          <div className="flow-actions">
            {open(a) && mine && (
              <>
                {mine.consent !== true && (
                  <Button
                    disabled={task.busy}
                    onClick={() =>
                      task.run(() => call("activity.consent", { agree: true }))
                    }
                  >
                    {tr("Đồng ý phần chi")}
                  </Button>
                )}
                <Button
                  secondary
                  disabled={task.busy || mine.consent === false}
                  onClick={() =>
                    task.run(() => call("activity.consent", { agree: false }))
                  }
                >
                  {mine.consent ? tr("Rút đồng ý") : tr("Từ chối")}
                </Button>
              </>
            )}
            {a.status === "short" && mine && missing(uid) > 0 && (
              <Button to={base + "/loans/new?activity=" + a.id}>
                {tr("Vay phần thiếu ")}
                {funds(missing(uid), g)}
              </Button>
            )}
            {owner && open(a) && (
              <>
                <Button to={url + "/close"}>{tr("Chốt và giữ tiền")}</Button>
                <Link to={url + "/edit"}>{tr("Sửa đề xuất")}</Link>
              </>
            )}
            {["held", "paying", "paid"].includes(a.status) &&
              (owner || a.order) && (
                <Button to={url + "/pay"}>
                  {a.order ? tr("Xem lệnh chi") : tr("Thanh toán")}
                </Button>
              )}
            {((owner && (open(a) || a.status === "held")) ||
              (a.status === "cancelling" && mine && !mine.cancel)) && (
              <Link to={url + "/cancel"}>{tr("Xem điều kiện hủy")}</Link>
            )}
            {mine &&
              ["held", "cancelling", "paying"].includes(a.status) &&
              !mine.abandoned && (
                <Link to={url + "/leave"}>{tr("Rời hoạt động")}</Link>
              )}
            {mine?.abandoned && (
              <small>
                {tr("Đã ghi nhận rời lúc ")}
                {time(mine.abandoned)}
              </small>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}

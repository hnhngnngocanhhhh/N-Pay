import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, time } from "./client";
import { tr } from "./locale";
import {
  Button,
  Feedback,
  Field,
  Heading,
  Notice,
  Panel,
  useApp,
  useTask,
} from "./ui";

export function Invitation({ invite }) {
  const { refresh } = useApp();
  const nav = useNavigate();
  const task = useTask();
  async function respond(accept) {
    const result = await api("/invites/" + (accept ? "accept" : "decline"), {
      invite: invite.id,
    });
    refresh().catch(() => {});
    nav(accept ? "/g/" + result.group : "/", { replace: true });
  }
  return (
    <>
      <Notice>
        <div>
          <strong>
            {tr("Lời mời tham gia ")}
            {invite.name}
          </strong>
          <p>
            {tr("Hết hạn ")}
            {time(invite.expires)}
          </p>
        </div>
        <div className="filters">
          <Button
            secondary
            disabled={task.busy}
            onClick={() => task.run(() => respond(false))}
          >
            {tr("Từ chối")}
          </Button>
          <Button
            disabled={task.busy}
            onClick={() => task.run(() => respond(true))}
          >
            {tr("Tham gia")}
          </Button>
        </div>
      </Notice>
      <Feedback task={task} />
    </>
  );
}

export function InvitationPage({ id }) {
  const { home } = useApp();
  const invite = home.invites.find((item) => item.id === id);
  return (
    <div className="narrow">
      <Heading title={tr("Lời mời vào nhóm")} sub={home.user.email} />
      {invite ? (
        <Invitation invite={invite} />
      ) : (
        <Panel>
          <p>
            {tr(
              "Không tìm thấy lời mời đang chờ cho email này. Kiểm tra tài khoản đang đăng nhập hoặc nhờ điều phối viên mời lại.",
            )}
          </p>
          <div className="actions">
            <Button secondary to="/profile">
              {tr("Tài khoản của tôi")}
            </Button>
            <Button to="/">{tr("Về nhóm của tôi")}</Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

export function ShareInvite({ id }) {
  const [state, setState] = useState("");
  const url = new URL("/join/" + id, window.location.origin).href;
  return (
    <div>
      <button
        type="button"
        className="text-button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setState("copied");
          } catch {
            setState("manual");
          }
        }}
      >
        {tr("Sao chép liên kết")}
      </button>
      {state === "copied" && <small role="status">{tr("Đã sao chép")}</small>}
      {state === "manual" && (
        <Field label={tr("Liên kết lời mời")}>
          <input readOnly value={url} onFocus={(e) => e.target.select()} />
        </Field>
      )}
    </div>
  );
}

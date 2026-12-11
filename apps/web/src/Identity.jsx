import { useEffect, useState } from "react";
import { api } from "./client";
import { tr } from "./locale";
import {
  Button,
  Feedback,
  Heading,
  Panel,
  ReadState,
  useRead,
  useTask,
} from "./ui";

export function Identity() {
  const read = useRead(() => api("/identity/check", {}), "identity");
  const task = useTask(),
    [consent, setConsent] = useState(false);
  const status = read.value?.status;
  useEffect(() => {
    if (status !== "pending") return;
    const timer = setTimeout(read.retry, 25000);
    return () => clearTimeout(timer);
  }, [read.value]);
  return (
    <div className="narrow">
      <Heading title={tr("Xác minh CCCD")}>
        <Button secondary to="/profile">
          {tr("Tài khoản của tôi")}
        </Button>
      </Heading>
      <Panel>
        {!read.value ? (
          <ReadState read={read} />
        ) : status === "verified" ? (
          <strong>{tr("Đã xác minh")}</strong>
        ) : !read.value.available ? (
          <p>{tr("Dịch vụ xác minh CCCD chưa được kết nối.")}</p>
        ) : (
          <>
            {status === "pending" && (
              <p role="status">{tr("Đang chờ kết quả xác minh.")}</p>
            )}
            {status === "unsuccessful" && (
              <p role="status">
                {tr("Phiên trước chưa xác minh được CCCD của bạn.")}
              </p>
            )}
            <p>
              {tr(
                "Didit kiểm tra căn cước Việt Nam và khuôn mặt trên trang của họ. N-Pay không lưu ảnh, số căn cước hoặc dữ liệu khuôn mặt. Thành viên khác chỉ thấy nhãn Đã xác minh.",
              )}
            </p>
            <p>
              <a
                href="https://didit.me/privacy-policy"
                target="_blank"
                rel="noreferrer"
              >
                {tr("Quyền riêng tư tại Didit")}
              </a>
            </p>
            <label>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />{" "}
              {tr(
                "Tôi đồng ý xác minh qua Didit và hiển thị nhãn trong chuyến đi.",
              )}
            </label>
            <div className="actions">
              <Button
                disabled={!consent || task.busy}
                onClick={() =>
                  task.run(async () => {
                    const result = await api("/identity/start", {
                      consent: true,
                    });
                    if (result.url) window.location.assign(result.url);
                    else read.retry();
                  })
                }
              >
                {tr(
                  status === "pending"
                    ? "Tiếp tục xác minh"
                    : "Xác minh qua Didit",
                )}
              </Button>
              {status === "pending" && (
                <Button secondary onClick={read.retry}>
                  {tr("Kiểm tra kết quả")}
                </Button>
              )}
            </div>
            <Feedback task={task} />
          </>
        )}
      </Panel>
    </div>
  );
}

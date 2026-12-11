import { useEffect, useState } from "react";
import { api } from "../client";
import { tr } from "../locale";
import { Button } from "../ui";

const messages = {
  pending: "Đang chờ Solana xác nhận biên nhận.",
  verified: "Biên nhận khớp với bằng chứng đã chốt trên Solana.",
  funds:
    "Ví phí của N-Pay đang chờ nạp SOL. Biên nhận chưa được ghi lên Solana.",
  unconfigured: "N-Pay chưa cấu hình ví ký biên nhận.",
  limited: "Đang chờ hạn mức phí của N-Pay. Hệ thống sẽ thử lại.",
  unavailable: "Chưa tra cứu được bằng chứng trên Solana. Hãy thử lại sau.",
  mismatch: "Dữ liệu hóa đơn hoặc ảnh gốc không khớp với bằng chứng đã lưu.",
  review: "Giao dịch cần được N-Pay đối chiếu. Biên nhận chưa được xác thực.",
};

export function ReceiptProof({ groupId, billId }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!attempt) return;
    let active = true,
      timer,
      polls = 0;
    async function verify() {
      try {
        const proof = await api(
          "/groups/" + groupId + "/bills/" + billId + "/proof",
          {},
        );
        if (!active) return;
        setResult(proof);
        if (proof.state === "pending" && ++polls < 7) {
          timer = setTimeout(verify, 8000);
        } else {
          setChecking(false);
        }
      } catch (e) {
        if (active) {
          setError(e.message);
          setResult(null);
          setChecking(false);
        }
      }
    }
    verify();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [attempt, groupId, billId]);
  return (
    <div className="receipt-proof">
      <Button
        secondary
        disabled={checking}
        onClick={() => {
          setChecking(true);
          setError("");
          setResult(null);
          setAttempt((n) => n + 1);
        }}
      >
        {tr(checking ? "Đang kiểm tra biên nhận…" : "Kiểm tra biên nhận")}
      </Button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div role="status">
          <p>{tr(messages[result.state] || messages.unavailable)}</p>
          {result.state === "verified" && result.explorer && (
            <a href={result.explorer} target="_blank" rel="noreferrer">
              {tr("Xem giao dịch trên Solana Explorer")}
            </a>
          )}
        </div>
      )}
    </div>
  );
}

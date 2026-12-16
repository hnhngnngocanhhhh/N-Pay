import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  useApp,
  useTask,
  Heading,
  Panel,
  Field,
  Feedback,
  Notice,
  Button,
} from "../ui";
import { tr } from "../locale";
import { funds } from "../client";
import { receiptPhoto, readReceipt } from "./receipt";
import { BillDraft } from "../ai/BillDraft";

const blank = () => ({ name: "", amount: "" });
export function BillForm({ bill }) {
  const { g, uid, cmd, base, reload } = useApp(),
    task = useTask(),
    nav = useNavigate();
  const [revision] = useState(bill?.revision || 1);
  const [title, setTitle] = useState(bill?.title || ""),
    [items, setItems] = useState(
      bill ? bill.items.map((item) => ({ ...item })) : [blank()],
    ),
    [total, setTotal] = useState(bill ? String(bill.total) : ""),
    [adjust, setAdjust] = useState(String(bill?.adjustment || 0));
  const [payer, setPayer] = useState(bill?.payer || uid),
    [people, setPeople] = useState(bill?.people || Object.keys(g.members));
  const [photo, setPhoto] = useState(""),
    [progress, setProgress] = useState(null),
    [message, setMessage] = useState("");
  const scanLock = useRef(false);
  const [replacement, setReplacement] = useState(null);
  const manualTitle = useRef(Boolean(bill?.title));
  const sum =
    items.reduce((s, i) => s + Number(i.amount || 0), 0) + Number(adjust);
  const difference = total === "" ? null : Number(total) - sum;
  const similar =
    title.trim() &&
    g.trip.bills.find(
      (other) =>
        other.id !== bill?.id &&
        other.status !== "cancelled" &&
        other.payer === payer &&
        other.total === Number(total) &&
        other.title.trim().toLowerCase() === title.trim().toLowerCase(),
    );
  function row(i, key, value) {
    setItems((current) =>
      current.map((item, j) => (j === i ? { ...item, [key]: value } : item)),
    );
  }
  function applyScan(image, result) {
    setPhoto(image);
    setItems(result?.items.length ? result.items : [blank()]);
    if (!manualTitle.current) setTitle(result?.title || "");
    setAdjust(String(result?.adjustment ?? 0));
    setTotal(result?.total == null ? "" : String(result.total));
  }
  async function scan(input) {
    const file = input.files[0];
    input.value = "";
    if (!file || scanLock.current) return;
    scanLock.current = true;
    setProgress(0);
    setMessage("");
    setReplacement(null);
    let image, result;
    try {
      image = await receiptPhoto(file);
      result = await readReceipt(image, setProgress);
      if (!result.items.length) throw Error("OCR chưa đọc được món nào.");
      applyScan(image, result);
      setMessage(
        tr(
          result.total === null
            ? "OCR chưa đọc được tổng tiền. Hãy nhập tổng in trên hóa đơn."
            : "Kiểm tra tên món, thành tiền và tổng in trên hóa đơn trước khi gửi.",
        ),
      );
    } catch (e) {
      const hasDraft =
        bill ||
        photo ||
        total ||
        Number(adjust) ||
        items.some((i) => i.name || i.amount || i.units);
      if (image && hasDraft) {
        setReplacement({ image, result });
        setMessage(
          tr(
            "Chưa đọc được món từ ảnh mới. Ảnh và các món đang nhập vẫn được giữ.",
          ),
        );
        return;
      }
      if (image) applyScan(image, result);
      setMessage(
        tr("Bạn có thể nhập hoặc sửa các món bên dưới.") + " " + tr(e.message),
      );
    } finally {
      setProgress(null);
      scanLock.current = false;
    }
  }
  async function submit() {
    if (scanLock.current || replacement) return;
    if (sum !== Number(total))
      throw Error(tr("Tổng các món và điều chỉnh phải khớp hóa đơn."));
    const result = await cmd(
      bill ? "trip.edit-bill" : "trip.bill",
      {
        ...(bill ? { bill: bill.id, revision } : {}),
        title,
        payer,
        people,
        total: Number(total),
        adjustment: Number(adjust),
        items: items.map((i) => ({
          name: i.name,
          amount: Number(i.amount),
          ...(i.units ? { units: Number(i.units) } : {}),
        })),
        photo: photo ? photo.split(",")[1] : null,
      },
      false,
    );
    // Once posted, leave the form even if reloading the group fails.
    const updated = await reload().catch(() => null);
    nav(updated ? base + "/bills/" + result.bill : base, { replace: true });
  }
  if (bill && ![bill.author, bill.payer].includes(uid))
    return (
      <div className="narrow">
        <Notice type="error">
          {tr("Chỉ người đăng hoặc người ứng tiền được sửa hóa đơn.")}
        </Notice>
        <Button secondary to={base + "/bills/" + bill.id}>
          {tr("Quay lại")}
        </Button>
      </div>
    );
  return (
    <>
      <Heading title={tr(bill ? "Sửa hóa đơn" : "Thêm hóa đơn")} sub={g.name}>
        <Button secondary to={bill ? base + "/bills/" + bill.id : base}>
          {tr("Quay lại")}
        </Button>
      </Heading>
      {bill && (
        <Notice>
          {tr(
            "Sau khi lưu, tất cả thành viên phải chọn lại món. Hóa đơn đã chốt không thể sửa.",
          )}
        </Notice>
      )}
      {bill && (bill.revision || 1) !== revision && (
        <Notice type="error">
          {tr("Hóa đơn đã được sửa. Hãy tải lại trước khi tiếp tục.")}
        </Notice>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task.run(submit);
        }}
      >
        <fieldset
          disabled={
            task.busy ||
            progress !== null ||
            (bill && (bill.revision || 1) !== revision)
          }
        >
          <div className="trip-columns receipt-columns">
            <div className="trip-home-list">
              {!replacement && (
                <BillDraft
                  photo={photo}
                  apply={(image, data) => {
                    applyScan(image, data);
                    setMessage(
                      tr(
                        "Kiểm tra tên món, thành tiền và tổng in trên hóa đơn trước khi gửi.",
                      ),
                    );
                  }}
                />
              )}
              <Panel title={tr("Ảnh hóa đơn")}>
                {bill?.photo && !photo && (
                  <p className="muted">
                    {tr("Ảnh gốc được giữ lại. Chọn ảnh mới nếu cần thay thế.")}
                  </p>
                )}
                {photo && (
                  <img
                    src={photo}
                    className="receipt-photo"
                    alt={tr("Ảnh hóa đơn")}
                  />
                )}
                <Field label={tr("Chụp hóa đơn")}>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => scan(e.target)}
                  />
                </Field>
                <Field label={tr("Chọn ảnh có sẵn")}>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => scan(e.target)}
                  />
                </Field>
                <p className="muted">
                  {tr(
                    "OCR đọc tiếng Việt trên thiết bị. Bạn cũng có thể nhập tay.",
                  )}
                </p>
                {progress !== null && (
                  <p role="status">
                    {tr("Đang đọc hóa đơn")} · {progress}%
                  </p>
                )}
                {message && <Notice>{message}</Notice>}
                {replacement && (
                  <div className="actions">
                    <Button
                      type="button"
                      secondary
                      onClick={() => {
                        setReplacement(null);
                        setMessage("");
                      }}
                    >
                      {tr("Giữ hóa đơn đang nhập")}
                    </Button>
                    <Button
                      type="button"
                      secondary
                      onClick={() => {
                        applyScan(replacement.image, replacement.result);
                        setReplacement(null);
                        setMessage(
                          tr("Bạn có thể nhập hoặc sửa các món bên dưới."),
                        );
                      }}
                    >
                      {tr("Dùng ảnh mới và nhập lại các món")}
                    </Button>
                  </div>
                )}
              </Panel>
            </div>
            <Panel title={tr("Kiểm tra hóa đơn")}>
              <Field
                label={tr("Tên quán hoặc hóa đơn")}
                hint={
                  photo && progress === null && !title.trim()
                    ? tr(
                        "Chưa đọc được tên quán. Bạn có thể tự đặt tên hóa đơn.",
                      )
                    : undefined
                }
              >
                <input
                  value={title}
                  required
                  maxLength={160}
                  onChange={(e) => {
                    manualTitle.current = Boolean(e.target.value.trim());
                    setTitle(e.target.value);
                  }}
                />
              </Field>
              <Field label={tr("Người đã trả cho quán")}>
                <select
                  value={payer}
                  onChange={(e) => {
                    setPayer(e.target.value);
                    setPeople([...new Set([...people, e.target.value])]);
                  }}
                >
                  {Object.values(g.members).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <h3>{tr("Người có mặt")}</h3>
              <div className="trip-people">
                {Object.values(g.members).map((m) => (
                  <label key={m.id}>
                    <input
                      type="checkbox"
                      checked={people.includes(m.id)}
                      disabled={m.id === payer}
                      onChange={(e) =>
                        setPeople(
                          e.target.checked
                            ? [...people, m.id]
                            : people.filter((id) => id !== m.id),
                        )
                      }
                    />
                    {m.name}
                  </label>
                ))}
              </div>
              <h3>{tr("Các món trên bill")}</h3>
              <p className="muted">
                {tr(
                  "Điền số suất cho món tính theo số lượng. Để trống nếu chia đều cho người dùng chung.",
                )}
              </p>
              {items.map((item, i) => (
                <div key={i} className="item-edit">
                  <Field label={tr("Tên món") + " " + (i + 1)}>
                    <input
                      required
                      maxLength={160}
                      value={item.name}
                      onChange={(e) => row(i, "name", e.target.value)}
                    />
                  </Field>
                  <Field label={tr("Thành tiền") + " " + (i + 1)}>
                    <input
                      required
                      type="number"
                      min="1"
                      max="2147483647"
                      value={item.amount}
                      onChange={(e) => row(i, "amount", e.target.value)}
                    />
                  </Field>
                  <Field label={tr("Số suất") + " " + (i + 1)}>
                    <input
                      type="number"
                      min="1"
                      max="999"
                      placeholder="—"
                      value={item.units ?? ""}
                      onChange={(e) => row(i, "units", e.target.value)}
                    />
                  </Field>
                  <button
                    type="button"
                    className="text-button"
                    aria-label={tr("Xóa món") + " " + (i + 1)}
                    disabled={items.length === 1}
                    onClick={() => setItems(items.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </div>
              ))}
              <Button
                secondary
                type="button"
                disabled={items.length >= 150}
                onClick={() => setItems([...items, blank()])}
              >
                {tr("Thêm món")}
              </Button>
              <Field
                label={tr("Phụ thu hoặc giảm giá (₫)")}
                hint={tr(
                  "Nhập số âm cho giảm giá. Điều chỉnh được chia theo giá trị món.",
                )}
              >
                <input
                  type="number"
                  value={adjust}
                  onChange={(e) => setAdjust(e.target.value)}
                />
              </Field>
              <Field
                label={tr("Tổng trên hóa đơn (₫)")}
                hint={tr("Tổng đã nhập") + " · " + funds(sum)}
              >
                <input
                  required
                  min="1"
                  max="2147483647"
                  type="number"
                  value={total}
                  onChange={(e) => setTotal(e.target.value)}
                />
              </Field>
              {difference !== null && difference !== 0 && (
                <Notice>
                  {tr(
                    difference > 0
                      ? "Tổng các món và điều chỉnh còn thiếu"
                      : "Tổng các món và điều chỉnh đang vượt",
                  )}{" "}
                  {funds(Math.abs(difference))}
                </Notice>
              )}
              {similar && (
                <Notice>
                  <span>
                    {tr("Đã có hóa đơn cùng tên, người trả và số tiền.")}
                  </span>
                  <a
                    href={base + "/bills/" + similar.id}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {tr("Đối chiếu")}
                  </a>
                </Notice>
              )}
              <Feedback task={task} />
              <Button disabled={Boolean(replacement)}>
                {tr(bill ? "Lưu và yêu cầu chọn lại" : "Gửi để chọn món")}
              </Button>
            </Panel>
          </div>
        </fieldset>
      </form>
    </>
  );
}

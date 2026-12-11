import { Link } from "react-router-dom";
import { funds } from "../client";
import { tr } from "../locale";
import { Button, Heading, Panel, Stats, Table, useApp } from "../ui";
import { summarizeTrip, downloadCsv } from "./summary";

export function TripSummary() {
  const { g, base } = useApp();
  const summary = summarizeTrip(g);
  const headers = [
    "Thành viên",
    "Phần chi tiêu",
    "Tiền đã ứng",
    "Còn phải trả",
    "Còn phải nhận",
  ].map(tr);
  const rows = summary.members.map(
    ({ name, spent, advanced, owes, receives }) => [
      name,
      spent,
      advanced,
      owes,
      receives,
    ],
  );

  function download() {
    const columns = headers.map((title, index) =>
      index ? title + " (VND)" : title,
    );
    downloadCsv(g.name, [columns, ...rows]);
  }
  return (
    <>
      <Heading title={tr("Tổng kết chuyến đi")} sub={g.name}>
        <Button secondary onClick={download}>
          {tr("Tải bảng CSV")}
        </Button>
      </Heading>
      <Stats
        rows={[
          [
            tr("Tổng chi đã chốt"),
            funds(summary.total),
            tr("Tổng giá trị hóa đơn đã chia xong"),
          ],
          [tr("Hóa đơn đã chốt"), summary.posted, tr("Đã tính vào công nợ")],
          [
            tr("Hóa đơn chờ chọn món"),
            summary.choosing,
            tr("Chưa tính vào tổng chi"),
          ],
        ]}
      />
      <Panel title={tr("Đối chiếu theo thành viên")} body={false}>
        <Table
          headers={headers}
          rows={rows.map(([name, ...amounts], i) => [
            <Link to={base + "/summary/" + summary.members[i].id}>{name}</Link>,
            ...amounts.map((n) => funds(n)),
          ])}
        />
      </Panel>
    </>
  );
}

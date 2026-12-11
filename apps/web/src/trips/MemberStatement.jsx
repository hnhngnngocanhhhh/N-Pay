import { Link } from "react-router-dom";
import { funds, time } from "../client";
import { tr } from "../locale";
import { Button, Heading, Panel, Table, useApp } from "../ui";
import { downloadCsv, memberStatement } from "./summary";

export function MemberStatement({ memberId }) {
  const { g, base } = useApp();
  const member = g.members[memberId];
  const entries = memberStatement(g.trip, memberId);
  const amounts = [
    "Phần chi tiêu",
    "Tiền đã ứng",
    "Tiền hoàn đã trả",
    "Tiền hoàn đã nhận",
  ].map(tr);
  const headers = [
    tr("Thời điểm ghi sổ"),
    tr("Hóa đơn hoặc lần hoàn tiền"),
    ...amounts,
  ];
  const rows = entries.map((entry) => {
    const bill = entry.kind === "bill";
    return {
      id: entry.id,
      at: entry.at,
      label: bill
        ? entry.title
        : g.members[entry.from].name + " → " + g.members[entry.to].name,
      path: base + (bill ? "/bills/" : "/debts?payment=") + entry.id,
      amounts: [entry.spent, entry.advanced, entry.repaid, entry.received],
    };
  });

  function download() {
    downloadCsv(g.name + "-" + member.name, [
      [
        tr("Thành viên"),
        tr("Mã bản ghi"),
        ...headers.slice(0, 2),
        ...amounts.map((h) => h + " (VND)"),
      ],
      ...rows.map((r) => [
        member.name,
        r.id,
        r.at ?? "",
        r.label,
        ...r.amounts.map((n) => n ?? ""),
      ]),
    ]);
  }
  return (
    <>
      <Heading
        title={tr("Sao kê thành viên")}
        sub={member.name + " · " + g.name}
      >
        <Button secondary to={base + "/summary"}>
          {tr("Về tổng kết")}
        </Button>
      </Heading>
      <Panel
        title={tr("Các khoản đã ghi sổ")}
        body={false}
        tools={
          rows.length > 0 && (
            <Button secondary onClick={download}>
              {tr("Tải sao kê CSV")}
            </Button>
          )
        }
      >
        <Table
          headers={headers}
          empty={tr(
            "Thành viên chưa có khoản chi, ứng tiền hoặc hoàn tiền đã xác nhận.",
          )}
          rows={rows.map((r) => [
            time(r.at),
            <Link to={r.path}>{r.label}</Link>,
            ...r.amounts.map((n) => (n == null ? "—" : funds(n))),
          ])}
        />
      </Panel>
    </>
  );
}

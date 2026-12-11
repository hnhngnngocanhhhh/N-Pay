export function summarizeTrip({ members, trip, ledger }) {
  const rows = new Map(
    Object.entries(members).map(([id, member]) => [
      id,
      {
        id,
        name: member.name,
        spent: ledger.spent[id] ?? 0,
        advanced: 0,
        owes: 0,
        receives: 0,
      },
    ]),
  );
  let total = 0;
  let posted = 0;
  let choosing = 0;
  for (const bill of trip.bills) {
    if (bill.status === "choosing") choosing++;
    if (bill.status !== "posted") continue;
    rows.get(bill.payer).advanced += bill.total;
    total += bill.total;
    posted++;
  }
  for (const { from, to, amount } of ledger.debts) {
    rows.get(from).owes += amount;
    rows.get(to).receives += amount;
  }
  return { total, posted, choosing, members: [...rows.values()] };
}

export function memberStatement(trip, memberId) {
  const entries = [];
  for (const bill of trip.bills) {
    if (bill.status !== "posted") continue;
    const spent = bill.shares[memberId] ?? 0;
    const advanced = bill.payer === memberId ? bill.total : 0;
    if (!spent && !advanced) continue;
    entries.push({
      id: bill.id,
      kind: "bill",
      title: bill.title,
      at: bill.posted,
      spent,
      advanced,
    });
  }
  for (const payment of trip.payments) {
    if (payment.status !== "confirmed") continue;
    if (payment.from !== memberId && payment.to !== memberId) continue;
    entries.push({
      id: payment.id,
      kind: "payment",
      from: payment.from,
      to: payment.to,
      at: payment.resolved,
      repaid: payment.from === memberId ? payment.amount : 0,
      received: payment.to === memberId ? payment.amount : 0,
    });
  }
  return entries.sort(
    (a, b) =>
      (b.at || "").localeCompare(a.at || "") || a.id.localeCompare(b.id),
  );
}

export function downloadCsv(filename, rows) {
  const blob = new Blob([csvText(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const name = filename.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  a.download = "N-Pay-" + (name || "CSV") + ".csv";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvText(rows) {
  function cell(value) {
    if (typeof value === "number") return String(value);
    // Spreadsheet applications may interpret a member name as a formula.
    const safe = /^[\t\r\n]|^\s*[=+@-]/u.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  return (
    "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  );
}

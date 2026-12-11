// Confirmed transfers affect the existing pairwise ledger once. A QR is only an intent.
export function advanceBalances(members, trip, ledger) {
  const rows = Object.fromEntries(
    Object.keys(members).map((id) => [
      id,
      { contributed: 0, due: 0, receivable: 0 },
    ]),
  );
  for (const p of trip.payments) {
    if (p.purpose === "advance" && p.status === "confirmed")
      rows[p.from].contributed += p.amount;
  }
  for (const debt of ledger.debts) {
    rows[debt.from].due += debt.amount;
    rows[debt.to].receivable += debt.amount;
  }
  return rows;
}

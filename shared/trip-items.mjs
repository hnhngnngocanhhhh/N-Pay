// A row without a fixed quantity is shared equally by everyone who claims it.
export function claimedUnits(bill, person, itemId) {
  if (!bill.choices[person]?.includes(itemId)) return 0;
  return bill.counts?.[person]?.[itemId] ?? 1;
}

export function totalClaimed(bill, itemId, except) {
  return bill.people.reduce(
    (sum, person) =>
      sum + (person === except ? 0 : claimedUnits(bill, person, itemId)),
    0,
  );
}

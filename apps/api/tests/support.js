export const heldTotal = (g) =>
  Object.values(g.activities)
    .flatMap((a) => Object.values(a.parts))
    .reduce((s, p) => s + p.held, 0);

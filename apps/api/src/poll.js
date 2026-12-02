import { syncChain } from "./chain.js";
export function startReconciliation(pool) {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const { rows } = await pool.query(
        "select id,member from npay.orders where status='pending' and signature is not null order by random() limit 8",
      );
      for (const o of rows) {
        try {
          await syncChain(pool, { id: o.member }, o.id);
        } catch (e) {
          console.warn("Devnet order pending", o.id, e.code || e.name);
        }
      }
    } catch (e) {
      console.warn("Reconciliation unavailable", e.code || e.name);
    } finally {
      busy = false;
    }
  }, 60000);
  timer.unref();
  return () => clearInterval(timer);
}

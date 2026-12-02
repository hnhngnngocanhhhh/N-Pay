import { connect, transaction, check, uuid } from "./db.js";
import { reconcile } from "./orders.js";
const [order, outcome, amount, reference] = process.argv.slice(2);
if (!uuid(order) || (!reference && outcome !== "inspect")) {
  console.error(
    "npm run reconcile -- <UUID> inspect\nnpm run reconcile -- <UUID> <confirmed|failed> <số-đồng> <mã-sao-kê>",
  );
  process.exitCode = 2;
} else {
  const pool = connect();
  try {
    check(
      process.env.BANK_OPERATOR,
      "Cần đặt BANK_OPERATOR cho người đối soát.",
    );
    const result =
      outcome === "inspect"
        ? (
            await pool.query(
              `select o.id,o.kind,o.status,o.amount,o.terms,o.bank_reference,o.created_at,
   g.state->>'name' as group_name,g.state->'bank' as treasury, g.state->'members'->(o.member::text)->>'name' as member_name
   from npay.orders o join npay.groups g on g.id=o.group_id where o.id=$1 and o.terms->>'currency'='VND'`,
              [order],
            )
          ).rows[0]
        : await transaction(pool, (db) =>
            reconcile(db, {
              order,
              outcome,
              amount: Number(amount),
              reference,
              actor: "bank:" + process.env.BANK_OPERATOR,
              channel: "VND",
            }),
          );
    check(result, "Không tìm thấy lệnh ngân hàng.");
    console.log(JSON.stringify(result, null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

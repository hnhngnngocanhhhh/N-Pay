import { connect, transaction, check } from "./db.js";
import { setBankAccess } from "./bank.js";

const [action, group, member] = process.argv.slice(2);
let pool;
try {
  check(
    process.env.BANK_OPERATOR &&
      group &&
      member &&
      ["grant", "revoke"].includes(action),
    "Đặt BANK_OPERATOR và dùng npm run bank-access -- <grant|revoke> <group-uuid> <member-uuid>.",
  );
  pool = connect();
  await transaction(pool, (db) =>
    setBankAccess(db, group, member, action, process.env.BANK_OPERATOR),
  );
  console.log("Đã cập nhật quyền đối soát của thành viên trong nhóm.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool?.end();
}

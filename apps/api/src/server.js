import { connect } from "./db.js";
import { configuredApp } from "./configured-app.js";
import { startReconciliation } from "./poll.js";
const pool = connect();
const app = configuredApp(pool);
const stopPolling = startReconciliation(pool);
const server = app.listen(Number(process.env.PORT || 3001), "0.0.0.0", () =>
  console.log("N-Pay API ready"),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopPolling();
    server.close(() => pool.end());
  });

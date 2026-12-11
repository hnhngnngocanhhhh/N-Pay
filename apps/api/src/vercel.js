import { attachDatabasePool, waitUntil } from "@vercel/functions";
import { configuredApp } from "./configured-app.js";
import { connect } from "./db.js";

const pool = connect();
attachDatabasePool(pool);
export default configuredApp(pool, { defer: waitUntil });

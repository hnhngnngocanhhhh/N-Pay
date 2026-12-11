import { createHmac, randomUUID } from "node:crypto";
import { sepayConnections } from "../src/sepay.js";

export function testReceiver(owner) {
  return sepayConnections(
    JSON.stringify([
      {
        id: "test-an",
        owner,
        bin: "970436",
        account: "0012345679",
        gateway: "Vietcombank",
        secret: randomUUID(),
      },
    ]),
  )[0];
}
export async function sendReceipt(
  api,
  receiver,
  code,
  id,
  n,
  overrides = {},
  opts = {},
) {
  const body = JSON.stringify({
    id,
    gateway: receiver.gateway,
    accountNumber: receiver.account,
    subAccount: "",
    transferType: "in",
    transferAmount: n,
    code: null,
    content: "CK " + code + " thanh toan",
    ...overrides,
  });
  const stamp = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", opts.secret ?? receiver.secret)
    .update(stamp + "." + body)
    .digest("hex");
  return fetch(api + "/api/webhooks/sepay/" + receiver.id, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SePay-Timestamp": stamp,
      "X-SePay-Signature": "sha256=" + signature,
    },
    body: opts.body ?? body,
  });
}

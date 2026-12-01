// Signs a fake Resend webhook the way Svix does and checks the inbound route accepts it and rejects a forgery.
import { createHmac, randomBytes } from "node:crypto";
const secretRaw = randomBytes(24);
process.env.RESEND_WEBHOOK_SECRET = "whsec_" + secretRaw.toString("base64");
const { POST } = await import("../app/api/resend/inbound/route");
const body = JSON.stringify({ type: "email.sent", data: {} });
const id = "msg_test", ts = String(Math.floor(Date.now() / 1000));
const sig = "v1," + createHmac("sha256", secretRaw).update(`${id}.${ts}.${body}`).digest("base64");
const good = await POST(new Request("http://x", { method: "POST", body, headers: { "svix-id": id, "svix-timestamp": ts, "svix-signature": sig } }));
const bad = await POST(new Request("http://x", { method: "POST", body, headers: { "svix-id": id, "svix-timestamp": ts, "svix-signature": "v1,AAAA" } }));
console.log("signed →", good.status, await good.text(), "| forged →", bad.status);
process.exit(good.status === 200 && bad.status === 401 ? 0 : 1);

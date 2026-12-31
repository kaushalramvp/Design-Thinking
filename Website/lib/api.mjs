import { env } from "./local-context.mjs";
import { shouldAlert, waterStatus, validateSettings } from "./tank.mjs";
const dynamic = "force-dynamic";
function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
function emailReady() {
  return Boolean(env.RESEND_API_KEY && env.ALERT_FROM);
}
async function readBody(request) {
  const value = await request.text();
  if (value.length > 8e3) throw new SyntaxError("Request too large");
  const input = JSON.parse(value);
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new SyntaxError("Expected a JSON object");
  return input;
}
async function deliver(db, id, message, subject, selectedId) {
  const query = db.prepare("SELECT email FROM recipients WHERE enabled = 1" + (selectedId ? " AND id = ?" : ""));
  const rows = await (selectedId ? query.bind(selectedId) : query).all();
  const addresses = rows.results.map((r) => r.email);
  let status = !addresses.length ? "no_recipients" : !emailReady() ? "not_configured" : "accepted", count = 0;
  if (status === "accepted") {
    try {
      const response = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json", "Idempotency-Key": id },
        body: JSON.stringify(addresses.map((to) => ({ from: env.ALERT_FROM, to: [to], subject, text: message + "\n\nAquaWatch water-tank monitor\nThis monitor does not control the pump. Check the tank before taking action." }))),
        signal: AbortSignal.timeout(1e4)
      });
      if (response.ok) count = addresses.length;
      else status = "failed";
    } catch {
      status = "failed";
    }
  }
  await db.prepare("UPDATE events SET email_status = ?, recipient_count = ? WHERE id = ?").bind(status, count, id).run();
  return { status, count };
}
async function handle(request) {
  const user = { userId: "local-owner" };
  if (!user) return json({ error: "Sign in to access this dashboard." }, 401);
  const db = env.DB;
  if (!db) return json({ error: "The tank database is unavailable." }, 503);
  const url = new URL(request.url), action = url.pathname.slice(5), now = Date.now();
  if (request.method !== "GET" && request.headers.get("origin") !== url.origin)
    return json({ error: "Use the dashboard to make this change." }, 403);
  try {
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO tank_settings (id,owner_id,name,location,low,high,cooldown,created_at) VALUES (1,?,'Overhead tank','Apartment rooftop',20,90,30,?)").bind(user.userId, now),
      db.prepare("INSERT OR IGNORE INTO tank_runtime (id,last_status,last_alert_at,last_alert_status,last_test_at) VALUES (1,'waiting',0,'',0)")
    ]);
    const settings = await db.prepare("SELECT * FROM tank_settings WHERE id = 1").first();
    const isOwner = settings.owner_id === user.userId;
    if (request.method !== "GET" && !isOwner) return json({ error: "Only the tank administrator can make changes." }, 403);
    if (action === "state" && request.method === "GET") {
      const [latest, history, events, team] = await Promise.all([
        db.prepare("SELECT * FROM readings ORDER BY recorded_at DESC LIMIT 1").first(),
        db.prepare("SELECT MAX(recorded_at) AS timestamp, ROUND(AVG(percent),1) AS percent FROM readings WHERE quality = 'valid' AND recorded_at > ? GROUP BY CAST(recorded_at / 900000 AS INTEGER) ORDER BY timestamp").bind(now - 864e5).all(),
        db.prepare("SELECT * FROM events ORDER BY created_at DESC LIMIT 50").all(),
        isOwner ? db.prepare("SELECT * FROM recipients ORDER BY created_at").all() : Promise.resolve({ results: [] })
      ]);
      const { owner_id, ...publicSettings } = settings;
      return json({ settings: publicSettings, latest, history: history.results, events: events.results, recipients: team.results, isOwner, emailReady: emailReady(), serverTime: now });
    }
    if (action === "settings" && request.method === "POST") {
      const input = await readBody(request), error = validateSettings(input);
      if (error) return json({ error }, 400);
      await db.prepare("UPDATE tank_settings SET name = ?, location = ?, low = ?, high = ?, cooldown = ? WHERE id = 1").bind(input.name.trim(), input.location.trim(), input.low, input.high, input.cooldown).run();
      return json({ ok: true });
    }
    if (action === "recipients" && request.method === "POST") {
      const input = await readBody(request);
      if (typeof input.name !== "string" || !input.name.trim() || input.name.length > 80) return json({ error: "Enter the employee's name." }, 400);
      if (typeof input.email !== "string" || input.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return json({ error: "Enter a valid email address." }, 400);
      if (typeof input.role !== "string" || input.role.length > 80) return json({ error: "Enter a shorter role." }, 400);
      const count = await db.prepare("SELECT COUNT(*) AS n FROM recipients").first();
      if ((count?.n ?? 0) >= 25) return json({ error: "This prototype supports up to 25 recipients." }, 400);
      try {
        await db.prepare("INSERT INTO recipients (id,name,email,role,enabled,created_at) VALUES (?,?,?,?,1,?)").bind(crypto.randomUUID(), input.name.trim(), input.email.trim().toLowerCase(), input.role.trim() || "Maintenance", now).run();
      } catch {
        return json({ error: "This email may already be on the team. Please check and try again." }, 409);
      }
      return json({ ok: true });
    }
    if (action.startsWith("recipients/")) {
      const id = action.split("/")[1];
      if (request.method === "DELETE") {
        await db.prepare("DELETE FROM recipients WHERE id = ?").bind(id).run();
        return json({ ok: true });
      }
      if (request.method === "PATCH") {
        const input = await readBody(request);
        if (typeof input.enabled !== "boolean") return json({ error: "Invalid recipient setting." }, 400);
        await db.prepare("UPDATE recipients SET enabled = ? WHERE id = ?").bind(input.enabled ? 1 : 0, id).run();
        return json({ ok: true });
      }
    }
    if (action === "readings" && request.method === "POST") {
      const input = await readBody(request);
      if (!["valid", "invalid", "disconnected"].includes(input.quality)) return json({ error: "Invalid reading." }, 400);
      if (input.quality === "valid" && (!Number.isFinite(input.distance) || input.distance < 2 || input.distance > 400 || !Number.isInteger(input.percent) || input.percent < 0 || input.percent > 100))
        return json({ error: "Reading is outside the sensor range." }, 400);
      const previous = await db.prepare("SELECT * FROM tank_runtime WHERE id = 1").first();
      const last = await db.prepare("SELECT recorded_at FROM readings ORDER BY recorded_at DESC LIMIT 1").first();
      if (last && now - last.recorded_at < 800 && input.quality !== "disconnected") return json({ ok: true, throttled: true });
      const status = input.quality === "valid" ? waterStatus(input.percent, settings.low, settings.high) : input.quality === "invalid" ? "sensor_error" : "offline";
      await db.prepare("INSERT INTO readings (id,distance,percent,quality,recorded_at) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(), input.quality === "valid" ? input.distance : null, input.quality === "valid" ? input.percent : null, input.quality, now).run();
      const alert = shouldAlert(previous, status, now, settings.cooldown);
      const message = status === "low" ? settings.name + " is low at " + input.percent + "%. Please check the water supply." : status === "high" ? settings.name + " is near full at " + input.percent + "%. Please check the pump." : status === "sensor_error" ? "The sensor did not return a valid reading. Check its position and wiring." : status === "offline" ? "The laptop disconnected from the Arduino." : "Water level is within the configured range.";
      if (alert || status !== previous.last_status) {
        const claim = await db.prepare("UPDATE tank_runtime SET last_status = ?, last_alert_at = ?, last_alert_status = ? WHERE id = 1 AND last_status = ? AND last_alert_at = ? RETURNING id").bind(status, alert ? now : previous.last_alert_at, alert ? status : previous.last_alert_status, previous.last_status, previous.last_alert_at).first();
        if (claim) {
          const id = crypto.randomUUID();
          await db.prepare("INSERT INTO events (id,kind,message,percent,email_status,recipient_count,created_at) VALUES (?,?,?,?,?,0,?)").bind(id, status, message, input.quality === "valid" ? input.percent : null, alert ? "pending" : "not_applicable", now).run();
          if (alert) await deliver(db, id, message, "AquaWatch: " + (status === "low" ? "low water" : "tank near full"));
        }
      }
      await db.batch([
        db.prepare("DELETE FROM readings WHERE recorded_at < ?").bind(now - 7 * 864e5),
        db.prepare("DELETE FROM events WHERE created_at < ?").bind(now - 30 * 864e5)
      ]);
      return json({ ok: true, status });
    }
    if (action === "test-email" && request.method === "POST") {
      if (!emailReady()) return json({ error: "Email delivery is not configured. Set RESEND_API_KEY and ALERT_FROM in your local .env file, then restart AquaWatch." }, 409);
      const input = await readBody(request);
      const recipient = await db.prepare("SELECT * FROM recipients WHERE id = ? AND enabled = 1").bind(String(input.id)).first();
      if (!recipient) return json({ error: "Choose an active recipient." }, 400);
      const claim = await db.prepare("UPDATE tank_runtime SET last_test_at = ? WHERE id = 1 AND last_test_at < ? RETURNING id").bind(now, now - 6e4).first();
      if (!claim) return json({ error: "Wait one minute before sending another test." }, 429);
      const id = crypto.randomUUID(), message = "Hello " + recipient.name + ", this is a test alert for " + settings.name + ". No water-level warning is active in this test.";
      await db.prepare("INSERT INTO events (id,kind,message,percent,email_status,recipient_count,created_at) VALUES (?,'test',?,NULL,'pending',0,?)").bind(id, message, now).run();
      return json(await deliver(db, id, message, "AquaWatch: test notification", recipient.id));
    }
    if (action === "export" && request.method === "GET") {
      const rows = await db.prepare("SELECT recorded_at,distance,percent,quality FROM readings ORDER BY recorded_at DESC LIMIT 20000").all();
      const csv = "timestamp_utc,distance_cm,water_percent,quality\r\n" + rows.results.map((r) => new Date(r.recorded_at).toISOString() + "," + (r.distance ?? "") + "," + (r.percent ?? "") + "," + r.quality).join("\r\n");
      return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="aquawatch-readings.csv"', "Cache-Control": "no-store" } });
    }
    return json({ error: "This action is unavailable." }, 404);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "The submitted data is invalid." }, 400);
    console.error("AquaWatch request failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "Couldn't complete the request. Please try again." }, 500);
  }
}
const GET = handle;
const POST = handle;
const PATCH = handle;
const DELETE = handle;
export {
  DELETE,
  GET,
  PATCH,
  POST,
  dynamic
};

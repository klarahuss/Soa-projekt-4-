// Schemasynk: webbserver med eget REST-API. Serverar kursansvarigs webbsida och är mellanhand mot
// TimeEdit, Canvas och databasen. Webbläsaren anropar bara den här servern.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { db, must } from "./db.js";
import * as timeedit from "./timeedit-adapter.js";
import { CanvasError } from "./canvas-adapter.js";
import * as sync from "./sync.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

async function getCourse(id) {
  const data = must(await db().from("courses").select("*").eq("id", id).maybeSingle());
  if (!data) throw new HttpError(404, "Kursen finns inte");
  return data;
}
async function getEvent(id) {
  const data = must(await db().from("events").select("*").eq("id", id).maybeSingle());
  if (!data) throw new HttpError(404, "Händelsen finns inte");
  return data;
}

// --- Kurser ---
app.get("/api/health", (req, res) => res.json({ ok: true }));

app.get("/api/courses", wrap(async (req, res) => {
  res.json(must(await db().from("courses").select("*").order("course_code")));
}));

app.post("/api/courses", wrap(async (req, res) => {
  const { course_code, name, timeedit_url, canvas_context_code } = req.body ?? {};
  if (!course_code || !timeedit_url || !canvas_context_code) {
    throw new HttpError(400, "course_code, timeedit_url och canvas_context_code krävs");
  }
  if (!/^(course|user|group|account)_\d+$/.test(canvas_context_code)) {
    throw new HttpError(400, "canvas_context_code ska se ut som course_123 eller user_1234");
  }
  const row = must(await db().from("courses")
    .insert({ course_code: course_code.trim(), name: name?.trim() || null, timeedit_url: timeedit_url.trim(), canvas_context_code })
    .select().single());
  res.status(201).json(row);
}));

// Hjälp vid utveckling: visar rubriker, vald kolumnmappning och de första tolkade händelserna.
app.get("/api/courses/:id/timeedit-preview", wrap(async (req, res) => {
  const course = await getCourse(req.params.id);
  const raw = await timeedit.fetchRaw(course.timeedit_url);
  const columnMap = timeedit.resolveColumnMap(raw.columnheaders);
  res.json({
    columnheaders: raw.columnheaders ?? null,
    columnMap,
    sampleReservation: raw.reservations?.[0] ?? null,
    parsed: timeedit.parseReservations(raw, { columnMap }).slice(0, 3),
  });
}));

// --- Tjänst 1: Hämta schema (TimeEdit -> databas) ---
app.post("/api/courses/:id/import", wrap(async (req, res) => {
  res.json(await sync.importCourse(await getCourse(req.params.id)));
}));

app.get("/api/courses/:id/events", wrap(async (req, res) => {
  let q = db().from("events").select("*").eq("course_id", req.params.id).order("start_at");
  if (req.query.status) q = q.eq("status", req.query.status);
  res.json(must(await q));
}));

// --- Tjänst 2: Komplettera händelse (plats och detaljer) ---
app.patch("/api/events/:id", wrap(async (req, res) => {
  const event = await getEvent(req.params.id);
  const patch = {};
  for (const key of ["custom_location", "custom_description"]) {
    if (key in (req.body ?? {})) {
      const v = req.body[key];
      if (v !== null && typeof v !== "string") throw new HttpError(400, `${key} måste vara text`);
      patch[key] = v ? v.slice(0, 4000) : null;
    }
  }
  if (!Object.keys(patch).length) throw new HttpError(400, "Inget att uppdatera");
  // Redan publicerad -> måste publiceras om (PUT). Annars är den kompletterad.
  if (event.status !== "removed") patch.status = event.canvas_event_id ? "changed" : "completed";
  patch.updated_at = new Date().toISOString();
  res.json(must(await db().from("events").update(patch).eq("id", event.id).select().single()));
}));

// --- Tjänst 3: Publicera till Canvas ---
app.post("/api/events/:id/publish", wrap(async (req, res) => {
  const event = await getEvent(req.params.id);
  const course = await getCourse(event.course_id);
  const result = await sync.publishEvent(event, course);
  res.status(result.ok ? 200 : 502).json(result);
}));

app.post("/api/courses/:id/publish", wrap(async (req, res) => {
  res.json(await sync.publishCourse(await getCourse(req.params.id), "all"));
}));

// --- Synka ändringar (steg 8, valfritt/utökning): hämta igen och uppdatera Canvas ---
app.post("/api/courses/:id/sync", wrap(async (req, res) => {
  res.json(await sync.syncCourse(await getCourse(req.params.id)));
}));

app.get("/api/courses/:id/sync-log", wrap(async (req, res) => {
  res.json(must(await db().from("sync_log").select("*").eq("course_id", req.params.id).order("created_at", { ascending: false }).limit(50)));
}));

// --- Felhantering ---
app.use((err, req, res, next) => {
  if (err instanceof CanvasError) {
    return res.status(502).json({ error: err.message, canvas_status: err.status, details: err.body });
  }
  const status = err.status ?? (err.code === "22P02" ? 404 : 500);
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message });
});

app.listen(config.port, () => console.log(`Schemasynk kör på http://localhost:${config.port}`));

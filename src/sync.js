// Synkroniseringslogik: jämför TimeEdit mot databasen och för över händelser till Canvas.
import { db, must } from "./db.js";
import * as timeedit from "./timeedit-adapter.js";
import * as canvas from "./canvas-adapter.js";

const now = () => new Date().toISOString();

// Ren funktion (ingen databas, enkel att testa): vad har hänt sedan sist?
export function diffEvents(existing, fetched, now = new Date()) {
  const byId = new Map(existing.map((e) => [e.timeedit_id, e]));
  const seen = new Set();
  const toInsert = [];
  const toUpdate = [];
  const toRemove = [];
  let unchanged = 0;

  for (const f of fetched) {
    seen.add(f.timeedit_id);
    const e = byId.get(f.timeedit_id);
    if (!e) {
      toInsert.push({ ...f, status: "fetched" });
    } else if (e.source_hash === f.source_hash && e.status !== "removed") {
      unchanged++;
    } else {
      // Redan publicerad i Canvas -> måste uppdateras där. Annars behåller vi nuvarande status.
      const status = e.canvas_event_id
        ? "changed"
        : e.status === "removed"
          ? "fetched"
          : e.status;
      toUpdate.push({ id: e.id, fields: { ...f, status } });
    }
  }
  for (const e of existing) {
    // Passerade händelser faller ur TimeEdit-länkar med rörligt datumintervall. Det är ingen borttagning.
    if (
      !seen.has(e.timeedit_id) &&
      e.status !== "removed" &&
      new Date(e.start_at) > now
    )
      toRemove.push(e.id);
  }
  return { toInsert, toUpdate, toRemove, unchanged };
}

async function log(entry) {
  try {
    must(await db().from("sync_log").insert(entry));
  } catch (err) {
    console.error("Kunde inte skriva till sync_log:", err.message);
  }
}

export async function importCourse(course) {
  let fetched;
  try {
    fetched = await timeedit.fetchSchedule(course.timeedit_url);
  } catch (err) {
    await log({
      course_id: course.id,
      action: "IMPORT",
      ok: false,
      message: err.message,
    });
    throw err;
  }
  const existing = must(
    await db().from("events").select("*").eq("course_id", course.id),
  );
  const d = diffEvents(existing, fetched);

  if (d.toInsert.length) {
    must(
      await db()
        .from("events")
        .insert(d.toInsert.map((e) => ({ ...e, course_id: course.id }))),
    );
  }
  for (const u of d.toUpdate) {
    must(
      await db()
        .from("events")
        .update({ ...u.fields, updated_at: now() })
        .eq("id", u.id),
    );
  }
  if (d.toRemove.length) {
    must(
      await db()
        .from("events")
        .update({ status: "removed", updated_at: now() })
        .in("id", d.toRemove),
    );
  }

  const result = {
    total: fetched.length,
    added: d.toInsert.length,
    changed: d.toUpdate.length,
    removed: d.toRemove.length,
    unchanged: d.unchanged,
  };
  await log({
    course_id: course.id,
    action: "IMPORT",
    ok: true,
    message: JSON.stringify(result),
  });
  return result;
}

// Skickar EN händelse till Canvas. Returnerar vad som hände.
export async function publishEvent(event, course) {
  let action = "POST";
  try {
    if (event.status === "removed") {
      action = "DELETE";
      if (!event.canvas_event_id)
        return { id: event.id, ok: true, action: "none" };
      try {
        await canvas.deleteEvent(event.canvas_event_id);
      } catch (err) {
        if (err.status !== 404) throw err; // 404 = redan borta i Canvas
      }
      must(
        await db()
          .from("events")
          .update({ canvas_event_id: null, updated_at: now() })
          .eq("id", event.id),
      );
    } else {
      const fields = canvas.buildEventFields(event, course);
      let canvasId = event.canvas_event_id;
      if (canvasId) {
        action = "PUT";
        await canvas.updateEvent(canvasId, fields);
      } else {
        const created = await canvas.createEvent(
          course.canvas_context_code,
          fields,
        );
        canvasId = created.id; // sparas, så att vi kan uppdatera/ta bort senare (inga dubbletter)
      }
      must(
        await db()
          .from("events")
          .update({
            canvas_event_id: canvasId,
            status: "published",
            last_published_at: now(),
            updated_at: now(),
          })
          .eq("id", event.id),
      );
    }
    await log({ course_id: course.id, event_id: event.id, action, ok: true });
    return { id: event.id, ok: true, action };
  } catch (err) {
    await log({
      course_id: course.id,
      event_id: event.id,
      action,
      ok: false,
      http_status: err.status ?? null,
      message: err.message,
    });
    return { id: event.id, ok: false, action, error: err.message };
  }
}

// mode "all": allt som väntar på publicering. mode "updates": bara redan publicerade händelser som ändrats/tagits bort.
export async function publishCourse(course, mode = "all") {
  const events = must(
    await db()
      .from("events")
      .select("*")
      .eq("course_id", course.id)
      .in("status", ["fetched", "completed", "changed", "removed"])
      .order("start_at"),
  );
  const pending = events.filter((e) =>
    mode === "updates"
      ? e.canvas_event_id && ["changed", "removed"].includes(e.status)
      : e.status !== "removed" || e.canvas_event_id,
  );
  const results = [];
  for (const e of pending) results.push(await publishEvent(e, course)); // en i taget (snällt mot Canvas)
  return {
    attempted: results.length,
    ok: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  };
}

// Synka = hämta från TimeEdit igen + uppdatera Canvas för det som ändrats.
export async function syncCourse(course) {
  const imported = await importCourse(course);
  const published = await publishCourse(course, "updates");
  return { imported, published };
}

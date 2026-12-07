import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

process.env.CANVAS_TOKEN = "test-token";
process.env.CANVAS_BASE_URL = "https://canvas.example.se";
const canvas = await import("../src/canvas-adapter.js");

let calls, realFetch;
beforeEach(() => {
  calls = [];
  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, ...opts });
    return new Response(JSON.stringify({ id: 4711 }), { status: 200 });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("toHtml gör säker HTML med länkar och radbrytningar", () => {
  assert.equal(
    canvas.toHtml("Se https://zoom.us/j/1?a=1&b=2\n<script>x</script>"),
    'Se <a href="https://zoom.us/j/1?a=1&amp;b=2">https://zoom.us/j/1?a=1&amp;b=2</a><br>&lt;script&gt;x&lt;/script&gt;',
  );
});

test("buildEventFields använder egen plats före TimeEdits plats", () => {
  const course = { course_code: "D0031N" };
  const base = {
    event_type: "Lesson",
    start_at: "2024-12-05T12:00:00Z",
    end_at: "2024-12-05T13:30:00Z",
    timeedit_location: "Zoom",
    teachers: "Ingemar",
  };
  assert.equal(canvas.buildEventFields(base, course).location_name, "Zoom");
  assert.equal(
    canvas.buildEventFields({ ...base, custom_location: "A1301" }, course)
      .location_name,
    "A1301",
  );
  assert.equal(canvas.buildEventFields(base, course).title, "D0031N Lesson");
});

test("möteslänken från TimeEdit hamnar i beskrivningen, men inte två gånger", () => {
  const course = { course_code: "D0031N" };
  const base = {
    event_type: "Lektion",
    start_at: "x",
    end_at: "y",
    meeting_link: "https://ltu-se.zoom.us/j/1",
  };
  const html = canvas.buildEventFields(base, course).description;
  assert.match(html, /Möteslänk: <a href="https:\/\/ltu-se\.zoom\.us\/j\/1">/);
  const own = canvas.buildEventFields(
    { ...base, custom_description: "Zoom: https://ltu-se.zoom.us/j/1" },
    course,
  ).description;
  assert.equal(own.match(/zoom\.us\/j\/1/g).length, 2); // bara kursansvarigs text (href + länktext), ingen extra rad
  assert.doesNotMatch(own, /Möteslänk:/);
});

test("createEvent: POST med Bearer-token och calendar_event[...]-fält", async () => {
  const r = await canvas.createEvent("user_1234", {
    title: "T",
    start_at: "2024-12-05T12:00:00Z",
  });
  assert.equal(r.id, 4711);
  assert.equal(calls[0].method, "POST");
  assert.equal(
    calls[0].url,
    "https://canvas.example.se/api/v1/calendar_events.json",
  );
  assert.equal(calls[0].headers.Authorization, "Bearer test-token");
  assert.equal(calls[0].body.get("calendar_event[context_code]"), "user_1234");
  assert.equal(calls[0].body.get("calendar_event[title]"), "T");
});

test("updateEvent och deleteEvent använder rätt metod och id", async () => {
  await canvas.updateEvent(4711, { title: "Ny" });
  await canvas.deleteEvent(4711);
  assert.equal(calls[0].method, "PUT");
  assert.equal(
    calls[0].url,
    "https://canvas.example.se/api/v1/calendar_events/4711",
  );
  assert.equal(calls[0].body.get("calendar_event[context_code]"), null);
  assert.equal(calls[1].method, "DELETE");
});

test("fel från Canvas blir CanvasError med status", async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ errors: [{ message: "unauthorized" }] }), {
      status: 401,
    });
  await assert.rejects(
    () => canvas.createEvent("user_1", {}),
    (e) => e instanceof canvas.CanvasError && e.status === 401,
  );
});

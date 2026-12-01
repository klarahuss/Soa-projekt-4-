import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toJsonUrl, toUtc, parseReservations, resolveColumnMap } from "../src/timeedit-adapter.js";

const sample = JSON.parse(readFileSync(new URL("./fixtures/timeedit-sample.json", import.meta.url)));

test("toJsonUrl byter .html/.xml mot .json", () => {
  assert.equal(toJsonUrl("https://x/y/ri123.html"), "https://x/y/ri123.json");
  assert.equal(toJsonUrl("https://x/y/ri123.xml?a=1"), "https://x/y/ri123.json?a=1");
  assert.equal(toJsonUrl("https://x/y/ri123.json"), "https://x/y/ri123.json");
});

test("svensk vintertid (CET) blir UTC-1 timme", () => {
  assert.equal(toUtc("2024-12-05", "13:00", "Europe/Stockholm"), "2024-12-05T12:00:00Z");
});

test("svensk sommartid (CEST) blir UTC-2 timmar", () => {
  assert.equal(toUtc("2025-06-05", "13:00", "Europe/Stockholm"), "2025-06-05T11:00:00Z");
});

test("ogiltig tid ger tydligt fel", () => {
  assert.throws(() => toUtc("2024-13-45", "99:99"), /Ogiltig tid/);
});

test("kolumner hittas via rubriker", () => {
  assert.deepEqual(resolveColumnMap(sample.columnheaders, {}), { type: 1, location: 2, teachers: 3, course: 7 });
});

test("parseReservations tolkar bilaga 2-exemplet", () => {
  const events = parseReservations(sample, { zone: "Europe/Stockholm" });
  assert.equal(events.length, 3);
  assert.equal(events[0].timeedit_id, "1055388");
  assert.equal(events[0].start_at, "2024-12-05T12:00:00Z");
  assert.equal(events[0].end_at, "2024-12-05T13:30:00Z");
  assert.equal(events[0].event_type, "Lesson");
  assert.equal(events[0].timeedit_location, "Zoom, A1301*");
  assert.equal(events[0].teachers, "Ingemar Andersson");
  assert.equal(events[2].timeedit_location, null);
});

test("samma indata ger samma hash, ändrad tid ger annan hash", () => {
  const a = parseReservations(sample)[0];
  const b = parseReservations(sample)[0];
  assert.equal(a.source_hash, b.source_hash);
  const changed = structuredClone(sample);
  changed.reservations[0].starttime = "14:00";
  assert.notEqual(parseReservations(changed)[0].source_hash, a.source_hash);
});

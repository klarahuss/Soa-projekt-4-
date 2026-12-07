import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  toJsonUrl,
  toUtc,
  parseReservations,
  resolveColumnMap,
} from "../src/timeedit-adapter.js";

const sample = JSON.parse(
  readFileSync(new URL("./fixtures/timeedit-sample.json", import.meta.url)),
);

test("toJsonUrl byter .html/.xml mot .json", () => {
  assert.equal(toJsonUrl("https://x/y/ri123.html"), "https://x/y/ri123.json");
  assert.equal(
    toJsonUrl("https://x/y/ri123.xml?a=1"),
    "https://x/y/ri123.json?a=1",
  );
  assert.equal(toJsonUrl("https://x/y/ri123.json"), "https://x/y/ri123.json");
});

test("svensk vintertid (CET) blir UTC-1 timme", () => {
  assert.equal(
    toUtc("2024-12-05", "13:00", "Europe/Stockholm"),
    "2024-12-05T12:00:00Z",
  );
});

test("svensk sommartid (CEST) blir UTC-2 timmar", () => {
  assert.equal(
    toUtc("2025-06-05", "13:00", "Europe/Stockholm"),
    "2025-06-05T11:00:00Z",
  );
});

test("ogiltig tid ger tydligt fel", () => {
  assert.throws(() => toUtc("2024-13-45", "99:99"), /Ogiltig tid/);
});

test("kolumner hittas via rubriker", () => {
  assert.deepEqual(resolveColumnMap(sample.columnheaders, {}), {
    type: 1,
    location: 2,
    teachers: 3,
    course: 7,
  });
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

test("LTU:s rubriker: lärare och möteslänk hittas", () => {
  const headers = [
    "Plats, Lokal",
    "Aktivitet",
    "Anställd, Student",
    "Kurskod, Kursnamn",
    "Grupp/Grupper",
    "Studentförening",
    "Kommentar, Kommentar",
    "Möteslänk",
    "Campus",
    "Syfte",
    "Utrustning",
    "Text, Text",
  ];
  assert.deepEqual(resolveColumnMap(headers, {}), {
    type: 1,
    location: 0,
    teachers: 2,
    course: 3,
    meeting_link: 7,
  });
  const [e] = parseReservations(
    {
      columnheaders: headers,
      reservations: [
        {
          id: "1241539",
          startdate: "2026-12-03",
          starttime: "13:00",
          enddate: "2026-12-03",
          endtime: "14:30",
          columns: [
            "A211",
            "Lektion",
            "Lärare A",
            "D0031N",
            "",
            "",
            "",
            "https://ltu-se.zoom.us/j/123",
            "Luleå",
            "",
            "",
            "",
          ],
        },
      ],
    },
    { zone: "Europe/Stockholm" },
  );
  assert.equal(e.teachers, "Lärare A");
  assert.equal(e.meeting_link, "https://ltu-se.zoom.us/j/123");
});

test("utan möteslänk-kolumn blir meeting_link null", () => {
  assert.equal(parseReservations(sample)[0].meeting_link, null);
});

test("helgdagar (heldagar eller utan kurskod) hoppas över", () => {
  const json = {
    columnheaders: sample.columnheaders,
    reservations: [
      ...sample.reservations,
      {
        id: "9",
        startdate: "2026-12-24",
        starttime: "00:00",
        enddate: "2026-12-24",
        endtime: "00:00",
        columns: ["Julafton"],
      },
      {
        id: "10",
        startdate: "2026-12-25",
        starttime: "00:00",
        enddate: "2026-12-26",
        endtime: "00:00",
        columns: ["Juldagen"],
      },
      {
        id: "11",
        startdate: "2027-03-26",
        starttime: "07:00",
        enddate: "2027-03-27",
        endtime: "00:00",
        columns: ["", "", "Långfredagen"],
      },
    ],
  };
  assert.equal(parseReservations(json).length, sample.reservations.length);
});

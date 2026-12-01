import { test } from "node:test";
import assert from "node:assert/strict";
import { diffEvents } from "../src/sync.js";

const ev = (id, hash, extra = {}) => ({ timeedit_id: id, source_hash: hash, ...extra });

test("ny reservation läggs till med status fetched", () => {
  const d = diffEvents([], [ev("1", "a")]);
  assert.equal(d.toInsert.length, 1);
  assert.equal(d.toInsert[0].status, "fetched");
});

test("oförändrad reservation rörs inte", () => {
  const d = diffEvents([{ id: "u1", ...ev("1", "a"), status: "published", canvas_event_id: 5 }], [ev("1", "a")]);
  assert.equal(d.unchanged, 1);
  assert.equal(d.toUpdate.length + d.toInsert.length + d.toRemove.length, 0);
});

test("ändrad reservation som redan finns i Canvas blir changed", () => {
  const d = diffEvents([{ id: "u1", ...ev("1", "a"), status: "published", canvas_event_id: 5 }], [ev("1", "b")]);
  assert.equal(d.toUpdate[0].fields.status, "changed");
  assert.equal(d.toUpdate[0].fields.source_hash, "b");
});

test("ändrad reservation som inte är publicerad behåller sin status", () => {
  const d = diffEvents([{ id: "u1", ...ev("1", "a"), status: "completed", canvas_event_id: null }], [ev("1", "b")]);
  assert.equal(d.toUpdate[0].fields.status, "completed");
});

test("reservation som försvunnit i TimeEdit markeras för borttagning (en gång)", () => {
  const existing = [
    { id: "u1", ...ev("1", "a"), status: "published", canvas_event_id: 5 },
    { id: "u2", ...ev("2", "b"), status: "removed", canvas_event_id: null },
  ];
  const d = diffEvents(existing, []);
  assert.deepEqual(d.toRemove, ["u1"]);
});

test("borttagen reservation som dyker upp igen väcks till liv", () => {
  const d = diffEvents([{ id: "u1", ...ev("1", "a"), status: "removed", canvas_event_id: null }], [ev("1", "a")]);
  assert.equal(d.toUpdate[0].fields.status, "fetched");
});

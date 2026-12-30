import assert from "node:assert/strict";
import { test } from "node:test";
import { BracketSlotSchema, type BracketSlot } from "../src/utils/bracketUtils.ts";
import { buildMatchupRows } from "../src/utils/tournamentReport.ts";

const players = [{ id: "a", name: "Ari" }, { id: "b", name: "Bo" }];
const order = [7, 8, 9, 10, 11, 12, 13, 14, 3, 4, 5, 6, 1, 2, 0];

function bracket(decisions: number) {
  const slots: (BracketSlot | null)[] = Array(31).fill(null);
  for (let i = 15; i <= 30; i++) {
    // Identical catalog IDs and titles on both sides of every first-round match.
    const track = Math.floor((i - 15) / 2) + 1;
    slots[i] = {
      songId: String(i), deezerId: String(track), title: "Track " + track,
      artist: "Artist", albumArt: "", duration: 180, previewUrl: null,
      submittedBy: i % 2 ? "a" : "b", role: i % 2 ? "player_a" : "player_b", seed: track,
    };
  }
  for (const [index, parent] of order.slice(0, decisions).entries()) {
    slots[parent] = { ...slots[2 * parent + 1 + index % 2]! };
  }
  return slots;
}

for (let count = 0; count <= 15; count++) {
  test(`renders only the ${count} saved decisions in round order`, () => {
    const slots = bracket(count);
    const original = structuredClone(slots);
    const rows = buildMatchupRows(slots, players);
    assert.equal(rows.length, count);
    assert.deepEqual(rows.map((row) => row.parentIndex), order.slice(0, count));
    for (const [i, row] of rows.entries()) {
      const parent = order[i];
      assert.equal(row.match, i + 1);
      assert.equal(row.round, i < 8 ? "Round of 16" : i < 12 ? "Quarterfinals" : i < 14 ? "Semifinals" : "Final");
      assert.deepEqual(row.left, original[2 * parent + 1]);
      assert.deepEqual(row.right, original[2 * parent + 2]);
      assert.deepEqual(row.winner, original[parent]);
      assert.equal(row.player, original[parent]?.submittedBy === "a" ? "Ari" : "Bo");
    }
    assert.deepEqual(slots, original);
  });
}

test("attributes matching catalog tracks by submission and keeps repeat winners", () => {
  const slots = bracket(15);
  for (const parent of order) slots[parent] = slots[2 * parent + 2];
  const rows = buildMatchupRows(slots, players);
  assert.equal(rows[0].left.deezerId, rows[0].right.deezerId);
  assert.equal(rows[0].player, "Bo");
  assert.equal(rows.at(-1)?.winner.songId, "30");
  assert.equal(rows.filter((r) => r.winner.songId === "30").length, 4);
});

test("falls back to the winner's seat when the name is unavailable", () => {
  assert.deepEqual(buildMatchupRows(bracket(2), []).map((row) => row.player), ["Player A", "Player B"]);
});

test("skips unresolved slots without renumbering a later match", () => {
  const slots = bracket(3);
  slots[8] = null;
  assert.deepEqual(buildMatchupRows(slots, players).map((row) => row.match), [1, 3]);
});

test("rejects truncated brackets and missing entrants", () => {
  const slots = bracket(1);
  assert.throws(() => buildMatchupRows(slots.slice(1), players), /incomplete/);
  slots[30] = null;
  assert.throws(() => buildMatchupRows(slots, players), /incomplete/);
});

test("rejects a winner from another match or a mismatched owner", () => {
  const slots = bracket(2);
  slots[7] = slots[17];
  assert.throws(() => buildMatchupRows(slots, players), /winner/);
  slots[7] = { ...slots[15]!, submittedBy: "b" };
  assert.throws(() => buildMatchupRows(slots, players), /winner/);
});

test("rejects a later decision with an unresolved competitor", () => {
  const slots = bracket(9);
  slots[8] = null;
  assert.throws(() => buildMatchupRows(slots, players), /winner/);
});

test("validates the saved metadata before reporting it", () => {
  const song = bracket(1)[7]!;
  assert.equal(BracketSlotSchema.safeParse(song).success, true);
  assert.equal(BracketSlotSchema.safeParse({ ...song, songId: "" }).success, false);
  assert.equal(BracketSlotSchema.safeParse({ ...song, role: "judge" }).success, false);
});

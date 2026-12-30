import { getChildren, ROUNDS, type BracketSlot } from "./bracketUtils.ts";

export interface MatchupRow {
  parentIndex: number;
  match: number;
  round: (typeof ROUNDS)[number]["name"];
  left: BracketSlot;
  right: BracketSlot;
  winner: BracketSlot;
  player: string;
}

export function buildMatchupRows(
  slots: readonly (BracketSlot | null)[],
  players: readonly { id: string; name: string }[],
): MatchupRow[] {
  if (slots.length !== 31 || slots.slice(15).some((song) => !song)) {
    throw new Error("The initial bracket is incomplete.");
  }

  const names = new Map(players.map(({ id, name }) => [id, name]));
  const rows: MatchupRow[] = [];
  let match = 0;
  for (const { name: round, parentIndices } of ROUNDS) {
    for (const parentIndex of parentIndices) {
      match++;
      const decision = slots[parentIndex];
      if (!decision) continue;

      const [first, second] = getChildren(parentIndex);
      const left = slots[first];
      const right = slots[second];
      // Both players can submit the same Deezer track. Match the persisted submission.
      const winner = [left, right].find((song) => song?.songId === decision.songId);
      if (!left || !right || !winner || winner.submittedBy !== decision.submittedBy) {
        throw new Error("The recorded winner does not match the competitors.");
      }
      const fallback = winner.role === "player_a" ? "Player A" : "Player B";
      const player = names.get(winner.submittedBy) || fallback;
      rows.push({ parentIndex, match, round, left, right, winner, player });
    }
  }
  return rows;
}

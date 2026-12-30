import { z } from "zod";

export const BracketSlotSchema = z.object({
  songId: z.string().min(1),
  deezerId: z.string(),
  title: z.string(),
  artist: z.string(),
  albumArt: z.string(),
  duration: z.number(),
  previewUrl: z.string().nullable(),
  submittedBy: z.string(),
  role: z.enum(["player_a", "player_b"]),
  seed: z.number(),
});
export type BracketSlot = z.infer<typeof BracketSlotSchema>;

// Slots 15–30 hold the original songs. Each parent holds one decision.
export const ROUNDS = [
  { name: "Round of 16", parentIndices: [7, 8, 9, 10, 11, 12, 13, 14] },
  { name: "Quarterfinals", parentIndices: [3, 4, 5, 6] },
  { name: "Semifinals", parentIndices: [1, 2] },
  { name: "Final", parentIndices: [0] },
] as const;

function getMatchups(round: number) {
    const start = 2**(5 - round) - 1;
    const count = 2**(4 - round) // Number of pairs
    const pairArr = []
    for (let i = 0; i < count; i++) {
        const numPair = [start + i * 2, start + i * 2 + 1];
        pairArr.push(numPair);
    }

    return pairArr
}

function getParent(index: number) {
    return Math.floor((index - 1) / 2);
}

function getChildren(parentIndex: number) {
    return [2 * parentIndex + 1, 2 * parentIndex + 2];
}

export { getMatchups, getParent, getChildren }

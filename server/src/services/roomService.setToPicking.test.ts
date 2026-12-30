import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  pickRandomTheme: vi.fn(() => "midnight"),
}));

vi.mock("../utils/prisma.js", () => ({
  prisma: { $transaction: mocks.transaction },
}));

vi.mock("../utils/authUtils.js", () => ({
  generateToken: vi.fn(),
}));

vi.mock("./bracketService.js", () => ({
  seedSongs: vi.fn(),
}));

vi.mock("../data/themeWords.js", () => ({
  pickRandomTheme: mocks.pickRandomTheme,
}));

import { changeRole, removeParticipant, setToPicking } from "./roomService.js";

const user = {
  userId: "host",
  name: "Host",
  role: "player_a",
  roomId: "room-1",
};

function player(id: string, role: string) {
  return {
    id,
    name: id,
    role,
    connected: true,
    lastSeenAt: new Date(),
  };
}

function room(players: ReturnType<typeof player>[], overrides = {}) {
  return {
    id: user.roomId,
    code: "ABC123",
    hostId: user.userId,
    mode: "favorites",
    themeWord: null,
    status: "lobby",
    createdAt: new Date(),
    players,
    ...overrides,
  };
}

function transactionClient(currentRoom: ReturnType<typeof room>) {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: currentRoom.id }]),
    room: {
      findUnique: vi.fn().mockResolvedValue(currentRoom),
      update: vi.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          ...currentRoom,
          ...data,
        }),
      ),
    },
    player: {
      delete: vi.fn(),
      update: vi.fn().mockResolvedValue(undefined),
    },
  };

  mocks.transaction.mockImplementation(
    (callback: (client: typeof tx) => unknown) => callback(tx),
  );
  return tx;
}

describe("setToPicking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a host and two spectators", async () => {
    const tx = transactionClient(
      room([
        player("host", "player_a"),
        player("guest-1", "spectator"),
        player("guest-2", "spectator"),
      ]),
    );

    await expect(setToPicking("ABC123", user)).rejects.toThrow(
      "one Player A, one Player B, and one judge",
    );
    expect(tx.room.update).not.toHaveBeenCalled();
  });

  it("rejects two players when no judge is present", async () => {
    const tx = transactionClient(
      room([player("host", "player_a"), player("guest", "player_b")]),
    );

    await expect(setToPicking("ABC123", user)).rejects.toThrow(
      "one judge",
    );
    expect(tx.room.update).not.toHaveBeenCalled();
  });

  it("rejects malformed duplicate player roles", async () => {
    const tx = transactionClient(
      room([
        player("host", "player_a"),
        player("guest-1", "player_a"),
        player("guest-2", "player_b"),
        player("guest-3", "judge"),
      ]),
    );

    await expect(setToPicking("ABC123", user)).rejects.toThrow(
      "one Player A, one Player B",
    );
    expect(tx.room.update).not.toHaveBeenCalled();
  });

  it("starts with one player per side, one judge and an offline spectator", async () => {
    const tx = transactionClient(
      room([
        player("host", "player_a"),
        player("guest-1", "player_b"),
        player("guest-2", "judge"),
        { ...player("guest-4", "spectator"), connected: false },
      ]),
    );

    const result = await setToPicking("ABC123", user);

    expect(result.status).toBe("picking");
    expect(tx.room.update).toHaveBeenCalledWith({
      where: { id: user.roomId },
      data: { status: "picking" },
    });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.room.findUnique.mock.invocationCallOrder[0]!,
    );
  });

  it("rejects two judges even if one is offline", async () => {
    const tx = transactionClient(room([
      player("host", "player_a"), player("b", "player_b"), player("j", "judge"),
      { ...player("extra", "judge"), connected: false },
    ]));
    await expect(setToPicking("ABC123", user)).rejects.toThrow("one judge");
    expect(tx.room.update).not.toHaveBeenCalled();
  });

  it.each(["player_a", "player_b", "judge"])("waits for offline %s", async (role) => {
    const players = [player("host", "player_a"), player("b", "player_b"), player("j", "judge")];
    const tx = transactionClient(room(players.map((p) => ({ ...p, connected: p.role !== role }))));
    await expect(setToPicking("ABC123", user)).rejects.toThrow("Connect exactly");
    expect(tx.room.update).not.toHaveBeenCalled();
  });

  it("assigns a theme inside the same transaction", async () => {
    const tx = transactionClient(
      room(
        [
          player("host", "player_a"),
          player("guest-1", "player_b"),
          player("guest-2", "judge"),
        ],
        { mode: "theme" },
      ),
    );

    await setToPicking("ABC123", user);

    expect(tx.room.update).toHaveBeenCalledWith({
      where: { id: user.roomId },
      data: { status: "picking", themeWord: "midnight" },
    });
  });
});

describe("changeRole", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("locks the room before checking and changing a role", async () => {
    const tx = transactionClient(
      room([
        player("host", "player_a"),
        player("guest-1", "player_b"),
        player("guest-2", "judge"),
      ]),
    );

    await changeRole("host", "ABC123", "guest-2", "spectator");

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.room.findUnique.mock.invocationCallOrder[0]!,
    );
    expect(tx.player.update).toHaveBeenCalledWith({
      where: { id: "guest-2" },
      data: { role: "spectator" },
    });
  });

  it("rejects the role change if starting won the room lock", async () => {
    const tx = transactionClient(
      room(
        [
          player("host", "player_a"),
          player("guest-1", "player_b"),
          player("guest-2", "judge"),
        ],
        { status: "picking" },
      ),
    );

    await expect(
      changeRole("host", "ABC123", "guest-2", "spectator"),
    ).rejects.toThrow("roster is locked");
    expect(tx.player.update).not.toHaveBeenCalled();
  });

  it("swaps the two seats when the host assigns an occupied role", async () => {
    const tx = transactionClient(room([player("host", "player_a"), player("guest", "judge")]));
    await changeRole("host", "ABC123", "guest", "player_a");
    expect(tx.player.update.mock.calls).toEqual([
      [{ where: { id: "host" }, data: { role: "judge" } }],
      [{ where: { id: "guest" }, data: { role: "player_a" } }],
    ]);
  });

  it.each([
    ["guest", "guest", "judge", "Only the host"],
    ["host", "other-room", "judge", "not found"],
    ["host", "guest", "admin", "Invalid role"],
  ])("rejects an unauthorized or invalid assignment by %s to %s", async (actor, target, role, message) => {
    const tx = transactionClient(room([player("host", "player_a"), player("guest", "spectator")]));
    await expect(changeRole(actor, "ABC123", target, role)).rejects.toThrow(message);
    expect(tx.player.update).not.toHaveBeenCalled();
  });
});

describe("removeParticipant", () => {
  it("deletes only the targeted membership in the locked room", async () => {
    const tx = transactionClient(room([player("host", "player_a"), player("guest", "judge")]));
    await removeParticipant("host", "ABC123", "guest");
    expect(tx.player.delete).toHaveBeenCalledExactlyOnceWith({
      where: { id: "guest", roomId: user.roomId },
    });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.player.delete.mock.invocationCallOrder[0]!,
    );
  });

  it.each([
    ["guest", "host", "lobby", "Only the host"],
    ["host", "host", "lobby", "cannot be removed"],
    ["host", "outsider", "lobby", "not found"],
    ["host", "guest", "picking", "locked"],
    ["host", "guest", "battling", "locked"],
    ["host", "guest", "complete", "locked"],
  ])("prevents %s removing %s during %s", async (actor, target, status, message) => {
    const tx = transactionClient(room([player("host", "player_a"), player("guest", "judge")], { status }));
    await expect(removeParticipant(actor, "ABC123", target)).rejects.toThrow(message);
    expect(tx.player.delete).not.toHaveBeenCalled();
  });
});

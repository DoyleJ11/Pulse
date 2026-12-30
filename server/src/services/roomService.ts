import { nanoid } from "nanoid";
import { prisma } from "../utils/prisma.js";
import type { PrismaTransactionalClient } from "../utils/prisma.js";
import crypto from "crypto";
import { generateToken } from "../utils/authUtils.js";
import type { Room } from "../../generated/prisma/client.js";
import { RoomError } from "../utils/customErrors.js";
import type { Song } from "../schemas/songSubmission.js";
import type { Payload } from "../utils/authUtils.js";
import { seedSongs } from "./bracketService.js";
import { pickRandomTheme } from "../data/themeWords.js";
import type { RoomUpdateInput } from "../../generated/prisma/models/Room.js";
const INCOMPLETE_ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const COMPLETE_ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function createRoom(name: string) {
  const roomCode = generateCode();
  const hostId = crypto.randomUUID();

  const result = await prisma.$transaction(async (tx) => {
    const room = await tx.room.create({
      data: {
        code: roomCode,
        hostId: hostId,
      },
    });

    const host = await tx.player.create({
      data: {
        id: hostId,
        name: name,
        connected: false,
        role: "player_a",
        roomId: room.id,
      },
    });

    const payload = {
      userId: host.id,
      name: host.name,
      role: host.role,
      roomId: host.roomId,
    };

    const token = generateToken(payload);

    return { room, host, token };
  });
  return result;
}

async function joinRoom(name: string, code: string) {
  const result = await prisma.$transaction(async (tx) => {
    // Serialize seat allocation with other joins, assignments and game start.
    await tx.$queryRaw`SELECT "id" FROM "Room" WHERE "code" = ${code} FOR UPDATE`;
    const room = await tx.room.findUnique({
      where: { code: code },
    });
    if (!room) {
      throw new RoomError("Room not found. Check the code and capitalization with your host.", code, "join");
    }
    if (isRoomStale(room)) {
      throw new RoomError(
        "This room has expired. Please create a new room.",
        code,
        "join",
      );
    }
    if (room.status !== "lobby") {
      throw new RoomError(
        room.status === "complete"
          ? "This game has ended. Create a new room to play again."
          : "This game has already started. You can only join before it starts.",
        code, "join", 409,
      );
    }

    const playerRole = await determineRole(room, tx);

    const user = await tx.player.create({
      data: {
        name: name,
        connected: false,
        role: playerRole,
        roomId: room.id,
      },
    });

    const payload = {
      userId: user.id,
      name: user.name,
      role: user.role,
      roomId: user.roomId,
    };

    const token = generateToken(payload);

    return { room, user, token };
  });

  return result;
}

async function getRoomState(code: string, user: Payload) {
  const room = await prisma.room.findUnique({
    where: { id: user.roomId },
    include: {
      players: {
        omit: { roomId: true },
      },
      bracket: true,
    },
  });

  if (!room) {
    throw new RoomError(
      `Cannot find room with id: ${user.roomId}`,
      code,
      "state",
    );
  }
  if (room.code !== code) {
    throw new RoomError(
      `Provided code does not match user's room code: ${code}`,
      code,
      "state",
    );
  }
  if (isRoomStale(room)) {
    throw new RoomError(
      "This room has expired. Please create a new room.",
      code,
      "state",
    );
  }

  const currentUser = room.players.find((player) => player.id === user.userId);
  if (!currentUser) {
    throw new RoomError(
      "Your session no longer belongs to this room.",
      code,
      "state",
    );
  }

  return {
    code: room.code,
    status: room.status,
    hostId: room.hostId,
    currentUser: {
      id: currentUser.id,
      name: currentUser.name,
      role: currentUser.role,
    },
    players: room.players,
    mode: room.mode,
    themeWord: room.themeWord,
    bracket: room.bracket,
  };
}

async function setToPicking(code: string, user: Payload) {
  return await prisma.$transaction(async (tx) => {
    const lockedRooms = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Room" WHERE "id" = ${user.roomId} FOR UPDATE
    `;
    if (lockedRooms.length === 0) {
      throw new RoomError(
        `Cannot find room with id: ${user.roomId}`,
        code,
        "lobby",
      );
    }

    const room = await tx.room.findUnique({
      where: { id: user.roomId },
      include: {
        players: {
          omit: { roomId: true },
        },
      },
    });
    if (!room) {
      throw new RoomError(
        `Cannot find room with id: ${user.roomId}`,
        code,
        "lobby",
      );
    }
    if (isRoomStale(room)) {
      throw new RoomError("This room has expired.", code, "lobby");
    }
    if (room.status !== "lobby") {
      throw new RoomError(
        `Must be in the lobby phase to start picking`,
        room.code,
        "lobby",
      );
    }
    if (room.code !== code) {
      throw new RoomError(
        `Provided code does not match user's room code: ${code}`,
        code,
        "lobby",
      );
    }
    if (room.hostId !== user.userId) {
      throw new RoomError("Only the host can start the game.", code, "lobby", 403);
    }

    const ready = ["player_a", "player_b", "judge"].every((role) => {
      const seats = room.players.filter((player) => player.role === role);
      return seats.length === 1 && seats[0]?.connected;
    });
    if (!ready) {
      throw new RoomError(
        "Connect exactly one Player A, one Player B, and one judge to start.",
        code,
        "lobby",
        409,
      );
    }

    const data: RoomUpdateInput = { status: "picking" };
    if (room.mode === "theme") {
      data.themeWord = pickRandomTheme();
    }

    return await tx.room.update({
      where: { id: room.id },
      data,
    });
  });
}

async function submitPicks(songs: Song[], user: Payload, code: string) {
  // Zod already verified the shape & size of array for us.
  return await prisma.$transaction(async (tx) => {
    // PostgreSQL row locks serialize both players' submissions for this room.
    // A concurrent retry cannot inspect or mutate the room until the first
    // transaction has either committed or rolled back.
    const lockedRooms = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Room" WHERE "id" = ${user.roomId} FOR UPDATE
    `;
    if (lockedRooms.length === 0) {
      throw new RoomError(
        `Cannot find room with id: ${user.roomId}`,
        code,
        "picking",
      );
    }

    const room = await tx.room.findUnique({
      where: { id: user.roomId },
    });
    if (!room) {
      throw new RoomError(
        `Cannot find room with id: ${user.roomId}`,
        code,
        "picking",
      );
    }
    if (room.code !== code) {
      throw new RoomError(
        `Provided code does not match user's room code: ${code}`,
        code,
        "picking",
      );
    }

    const player = await tx.player.findUnique({
      where: { id: user.userId },
      include: { songs: true },
    });
    if (!player || player.roomId !== room.id) {
      throw new Error(`Could not find player with id ${user.userId} in room`);
    }
    if (player.role !== "player_a" && player.role !== "player_b") {
      throw new RoomError("Only players can submit songs.", code, "picking", 403);
    }

    // Treat a complete previous submission as a successful retry. Returning
    // readiness for a battling room lets the route repeat the socket event if
    // the original HTTP response or event was lost.
    if (player.songs.length === 8) {
      if (room.status === "picking" || room.status === "battling") {
        return {
          newSongs: player.songs,
          bothPlayersReady: room.status === "battling",
        };
      }
      throw new RoomError(
        `Cannot submit songs to a room outside of picking phase`,
        room.code,
        "picking",
      );
    }
    if (player.songs.length !== 0) {
      throw new Error(
        `Player has an incomplete submission (${player.songs.length}/8 songs).`,
      );
    }
    if (room.status !== "picking") {
      throw new RoomError(
        `Cannot submit songs to a room outside of picking phase`,
        room.code,
        "picking",
      );
    }

    const newSongs = await Promise.all(
      songs.map((song) =>
        tx.song.create({
          data: {
            playerId: user.userId,
            deezerId: song.deezerId,
            deezerRank: song.deezerRank,
            title: song.title,
            artist: song.artist,
            albumArt: song.albumArt,
            previewUrl: song.preview,
            duration: song.duration,
            seed: null,
          },
        }),
      ),
    );

    const bothPlayersReady = await checkPlayersSubmitted(room.id, tx);
    if (bothPlayersReady) {
      await seedSongs(code, room.id, tx);
      await tx.room.update({
        data: { status: "battling" },
        where: { id: room.id },
      });
    }

    return { newSongs, bothPlayersReady };
  });
}

async function checkPlayersSubmitted(
  roomId: string,
  tx: PrismaTransactionalClient,
) {
  // Get all players in given room, including songs.
  const players = await tx.player.findMany({
    where: { roomId: roomId, OR: [{ role: "player_a" }, { role: "player_b" }] },
    include: { songs: true },
  });

  if (players.length === 0) {
    throw new Error(`No players were found in room ${roomId}`);
  }

  if (players.length !== 2) {
    throw new Error(`There must be 2 players before submitting.`);
  }

  const allSubmitted = players.every((player) => player.songs.length === 8);

  return allSubmitted;
}

const VALID_ROLES = ["player_a", "player_b", "judge", "spectator"] as const;
type ValidRole = (typeof VALID_ROLES)[number];

async function lockHostLobby(
  tx: PrismaTransactionalClient,
  code: string,
  hostId: string,
  action: string,
) {
  await tx.$queryRaw`SELECT "id" FROM "Room" WHERE "code" = ${code} FOR UPDATE`;
  const room = await tx.room.findUnique({
    where: { code },
    include: { players: true },
  });
  if (!room || isRoomStale(room)) {
    throw new RoomError("This room is unavailable.", code, action);
  }
  if (room.hostId !== hostId || !room.players.some((p) => p.id === hostId)) {
    throw new RoomError("Only the host can manage participants.", code, action, 403);
  }
  if (room.status !== "lobby") {
    throw new RoomError("The roster is locked once the game has started.", code, action, 409);
  }
  return room;
}

async function changeRole(hostId: string, code: string, targetId: string, newRole: string) {
  if (!VALID_ROLES.includes(newRole as ValidRole)) {
    throw new RoomError("Invalid role.", code, "changeRole", 400);
  }

  await prisma.$transaction(async (tx) => {
    const room = await lockHostLobby(tx, code, hostId, "changeRole");
    const target = room.players.find((p) => p.id === targetId);
    if (!target) {
      throw new RoomError("Participant not found in this room.", code, "changeRole");
    }
    if (target.role === newRole) return;

    // Swap occupied seats in one transaction. Spectators share a role.
    const occupant = room.players.find((p) => p.role === newRole && newRole !== "spectator");
    if (occupant) {
      await tx.player.update({
        where: { id: occupant.id },
        data: { role: target.role },
      });
    }
    await tx.player.update({
      where: { id: target.id },
      data: { role: newRole },
    });
  });
}

async function removeParticipant(hostId: string, code: string, targetId: string) {
  await prisma.$transaction(async (tx) => {
    const room = await lockHostLobby(tx, code, hostId, "removeParticipant");
    if (targetId === room.hostId) {
      throw new RoomError("The host cannot be removed.", code, "removeParticipant", 403);
    }
    if (!room.players.some((p) => p.id === targetId)) {
      throw new RoomError("Participant not found in this room.", code, "removeParticipant");
    }
    await tx.player.delete({ where: { id: targetId, roomId: room.id } });
  });
}

const VALID_MODES = ["favorites", "theme"] as const;
type ValidMode = (typeof VALID_MODES)[number];
async function changeMode(userId: string, code: string, newMode: unknown) {
  if (
    typeof newMode !== "string" ||
    !VALID_MODES.includes(newMode as ValidMode)
  ) {
    throw new RoomError("Invalid mode.", code, "changeMode");
  }

  await prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { code: code },
      include: { players: true },
    });
    if (!room) {
      throw new RoomError(
        `Cannot find room with code: ${code}`,
        code,
        "changeMode",
      );
    }
    if (room.status !== "lobby") {
      throw new RoomError(
        "Mode locked once the game has started.",
        code,
        "changeMode",
      );
    }
    const me = room.players.find((p) => p.id === userId);
    if (!me) {
      throw new RoomError("You're not in this room.", code, "changeMode");
    }
    if (me.id !== room.hostId) {
      throw new RoomError(
        "Only the host can change the mode",
        code,
        "changeMode",
      );
    }

    const data: RoomUpdateInput = { mode: newMode };
    if (newMode === "favorites") {
      data.themeWord = null;
    }

    await tx.room.update({
      where: { code: code },
      data,
    });
  });
}

async function determineRole(room: Room, tx: PrismaTransactionalClient) {
  const players = await tx.player.findMany({
    where: { roomId: room.id },
  });

  const takenRoles = new Set(players.map((p) => p.role));

  if (!takenRoles.has("player_a")) return "player_a";
  if (!takenRoles.has("player_b")) return "player_b";
  if (!takenRoles.has("judge")) return "judge";
  return "spectator";
}

function generateCode() {
  return nanoid(6);
}

function isRoomStale(room: Pick<Room, "createdAt" | "status">) {
  const ageMs = Date.now() - room.createdAt.getTime();
  const ttlMs =
    room.status === "complete" ? COMPLETE_ROOM_TTL_MS : INCOMPLETE_ROOM_TTL_MS;

  return ageMs > ttlMs;
}

async function cleanupExpiredRooms() {
  const rooms = await prisma.room.findMany({
    select: {
      id: true,
      createdAt: true,
      status: true,
    },
  });
  const expiredRoomIds = rooms.filter(isRoomStale).map((room) => room.id);

  if (expiredRoomIds.length === 0) {
    return { deletedRooms: 0 };
  }

  await prisma.$transaction(async (tx) => {
    await tx.bracket.deleteMany({
      where: { roomId: { in: expiredRoomIds } },
    });
    await tx.song.deleteMany({
      where: { player: { roomId: { in: expiredRoomIds } } },
    });
    await tx.player.deleteMany({
      where: { roomId: { in: expiredRoomIds } },
    });
    await tx.room.deleteMany({
      where: { id: { in: expiredRoomIds } },
    });
  });

  return { deletedRooms: expiredRoomIds.length };
}

export {
  createRoom,
  joinRoom,
  submitPicks,
  setToPicking,
  changeRole,
  removeParticipant,
  isRoomStale,
  getRoomState,
  cleanupExpiredRooms,
  changeMode,
};

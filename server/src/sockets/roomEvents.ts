import type { Server, Socket } from "socket.io";
import { z, ZodError } from "zod";
import {
  getAllUsers,
  setPlayerConnected,
  getUserSessionById,
} from "../utils/dbUtils.js";
import { getIo } from "../utils/socket.js";
import {
  SessionExpiredError,
  verifyToken,
} from "../utils/authUtils.js";
import { resolveMatchup, endGame } from "../services/bracketService.js";
import { changeMode, changeRole, isRoomStale, removeParticipant } from "../services/roomService.js";

const CodeSchema = z
  .string()
  .trim()
  .length(6, "Room code must be 6 characters");

const JoinRoomSchema = z.object({
  code: CodeSchema,
  token: z.string().min(1, "Session token is required"),
});

const PickUpdateSchema = z.object({
  songCount: z.number().int().min(0).max(8),
  lockedIn: z.boolean(),
});

const JudgePickSchema = z.object({
  matchupIndex: z.number().int().min(0).max(14),
  winnerSongId: z.string().min(1),
});

const TargetSchema = z.object({ targetId: z.string().min(1) });
const ChangeRoleSchema = TargetSchema.extend({
  newRole: z.string().min(1),
});

const ChangeModeSchema = z.object({ mode: z.enum(["favorites", "theme"]) });
type Mode = z.infer<typeof ChangeModeSchema>["mode"];

interface SocketSession {
  userId: string;
  roomId: string;
  code: string;
  name: string;
  expiresAt: number;
}

function participantChannel(userId: string) {
  return `participant:${userId}`;
}

function registerRoomEvents(io: Server, socket: Socket) {
  socket.on("joinRoom", async (data) => {
    try {
      const { code, token } = JoinRoomSchema.parse(data);
      let payload;
      try {
        payload = verifyToken(token);
      } catch (error) {
        socket.emit("sessionExpired", {
          message: error instanceof SessionExpiredError
            ? error.message
            : "Your room session is invalid. Please join again.",
        });
        socket.disconnect(true);
        return;
      }
      const user = await getUserSessionById(payload.userId);

      if (!user) {
        socket.emit("participantRemoved");
        socket.disconnect(true);
        return;
      }
      if (isRoomStale(user.room)) {
        socket.emit("sessionExpired", { message: "This room has expired. Please create a new room." });
        socket.disconnect(true);
        return;
      }
      const existing = getSocketSession(socket);
      if (existing && existing.userId !== user.id) {
        throw new Error("Disconnect before joining a different session.");
      }
      if (user.roomId !== payload.roomId || user.room.code !== code) {
        throw new Error("Session does not match this room");
      }

      if (!socket.connected) return;
      socket.data.session = {
        expiresAt: payload.exp * 1000,
        userId: user.id,
        roomId: user.roomId,
        code: user.room.code,
        name: user.name,
      } satisfies SocketSession;

      socket.join([user.room.code, participantChannel(user.id)]);
      const updated = await setPlayerConnected(user.id, true);
      if (!updated.count) {
        socket.emit("participantRemoved");
        socket.disconnect(true);
        return;
      }

      const room = await getAllUsers(user.room.code);
      io.to(user.room.code).emit("roomState", {
        users: room.players,
        hostId: room.hostId,
        mode: room.mode,
        themeWord: room.themeWord,
      });
    } catch (err) {
      console.error("Failed to join room", err);

      emitSocketError(socket, err, "Could not join room");
    }
  });

  socket.on("disconnect", async () => {
    try {
      const session = getSocketSession(socket);
      if (!session) return;

      // Another tab or a replacement socket can still be connected.
      if (io.sockets.adapter.rooms.has(participantChannel(session.userId))) return;
      const updated = await setPlayerConnected(session.userId, false);
      if (!updated.count) return; // The host already deleted the membership.

      const room = await getAllUsers(session.code);
      io.to(session.code).emit("roomState", {
        users: room.players,
        hostId: room.hostId,
        mode: room.mode,
        themeWord: room.themeWord,
      });
    } catch (err) {
      console.error("Failed to remove user", err);
    }
  });

  socket.on("changeRole", async (data) => {
    try {
      const session = await getActiveSession(socket);
      if (!session) return;

      const { targetId, newRole } = ChangeRoleSchema.parse(data);
      await changeRole(session.userId, session.code, targetId, newRole);
      const room = await getAllUsers(session.code);
      io.to(session.code).emit("roomState", {
        users: room.players,
        hostId: room.hostId,
        mode: room.mode,
        themeWord: room.themeWord,
      });
    } catch (err) {
      emitSocketError(socket, err, "Could not change role");
    }
  });

  socket.on("removeParticipant", async (data) => {
    try {
      const session = await getActiveSession(socket);
      if (!session) return;
      const { targetId } = TargetSchema.parse(data);
      await removeParticipant(session.userId, session.code, targetId);

      // Evict every tab for the removed participant before broadcasting the roster.
      const channel = participantChannel(targetId);
      io.to(channel).emit("participantRemoved");
      io.in(channel).disconnectSockets(true);
      const room = await getAllUsers(session.code);
      io.to(session.code).emit("roomState", {
        users: room.players,
        hostId: room.hostId,
        mode: room.mode,
        themeWord: room.themeWord,
      });
    } catch (err) {
      emitSocketError(socket, err, "Could not remove participant");
    }
  });

  socket.on("changeMode", async (data) => {
    try {
      const session = await getActiveSession(socket);
      if (!session) return;
      const { mode } = ChangeModeSchema.parse(data);

      await changeMode(session.userId, session.code, mode);
      const room = await getAllUsers(session.code);
      io.to(session.code).emit("roomState", {
        users: room.players,
        hostId: room.hostId,
        mode: room.mode,
        themeWord: room.themeWord,
      });
    } catch (err) {
      emitSocketError(socket, err, "Could not change mode");
    }
  });

  socket.on("pickUpdate", async (data) => {
    try {
      const session = await getActiveSession(socket);
      if (!session) return;
      const { songCount, lockedIn } = PickUpdateSchema.parse(data);
      const { role } = session;
      if (role !== "player_a" && role !== "player_b") {
        throw new Error("Only players can update pick status");
      }

      io.to(session.code).emit("pickUpdate", {
        songCount,
        userId: session.userId,
        name: session.name,
        role,
        lockedIn,
      });
    } catch (err) {
      console.error("Failed to emit pickUpdate event", err);
      emitSocketError(socket, err, "Could not update pick status");
    }
  });

  socket.on("judgePick", async (data) => {
    try {
      const session = await getActiveSession(socket);
      if (!session) return;
      const { matchupIndex, winnerSongId } = JudgePickSchema.parse(data);
      const { role } = session;
      if (role === "judge") {
        const { state, currentMatchup } = await resolveMatchup(
          session.code,
          matchupIndex,
          winnerSongId,
        );
        io.to(session.code).emit("bracketUpdated", { state, currentMatchup });

        if (currentMatchup === null) {
          io.to(session.code).emit("bracketComplete", { champion: state[0] });
        }
      } else {
        throw new Error("Only judges can submit picks");
      }
    } catch (err) {
      emitSocketError(socket, err, "Failed to submit judge pick");
    }
  });

  socket.on("endGame", async () => {
    try {
      const session = await getActiveSession(socket);
      if (!session) return;
      const { role } = session;
      if (role === "spectator") {
        throw new Error("Spectators cannot end game");
      }

      const state = await endGame(session.code);
      io.to(session.code).emit("roomEnded", { state });
    } catch (err) {
      emitSocketError(socket, err, "Failed to end game");
    }
  });
}

function getSocketSession(socket: Socket): SocketSession | null {
  const session = socket.data.session as SocketSession | undefined;
  return session ?? null;
}

async function getActiveSession(socket: Socket) {
  const session = getSocketSession(socket);
  if (!session) {
    throw new Error("Socket has not joined a room");
  }

  // A socket may stay open past the token or room lifetime. Check the
  // current membership and role before allowing a live action.
  if (Date.now() >= session.expiresAt) {
    socket.emit("sessionExpired", { message: new SessionExpiredError().message });
    socket.disconnect(true);
    return null;
  }
  const user = await getUserSessionById(session.userId);
  if (!user || user.roomId !== session.roomId || user.room.code !== session.code) {
    socket.emit("participantRemoved");
    socket.disconnect(true);
    return null;
  }
  if (isRoomStale(user.room)) {
    socket.emit("sessionExpired", { message: "This room has expired. Please create a new room." });
    socket.disconnect(true);
    return null;
  }
  return { ...session, role: user.role };
}

function getSocketErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ZodError) {
    return error.issues[0]?.message ?? fallback;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}

function emitSocketError(socket: Socket, error: unknown, fallback: string) {
  socket.emit("error", { message: getSocketErrorMessage(error, fallback) });
}

function submissionComplete(code: string) {
  try {
    const io = getIo();
    io.to(code).emit("submissionComplete");
  } catch (err) {
    console.error("Failed to emit submission event");
  }
}

function startPicking(
  code: string,
  status: string,
  mode: Mode,
  themeWord: string | null,
) {
  try {
    const io = getIo();
    io.to(code).emit("startPicking", { status, mode, themeWord });
  } catch (err) {
    console.error("Failed to emit startPicking event");
  }
}

export { registerRoomEvents, submissionComplete, startPicking };

import { prisma } from "../utils/prisma.js";
import { RoomError } from "../utils/customErrors.js";

async function getAllUsers(code: string) {
  const roomData = await prisma.room.findUnique({
    where: { code: code },
    include: {
      players: {
        omit: { roomId: true },
      },
    },
  });
  if (!roomData) {
    throw new RoomError(`Cannot find users in room: ${code}`, code, "getUsers");
  }

  return {
    players: roomData.players,
    hostId: roomData.hostId,
    mode: roomData.mode,
    themeWord: roomData.themeWord,
  };
}

async function setPlayerConnected(userId: string, connected: boolean) {
  return prisma.player.updateMany({
    where: { id: userId },
    data: { connected: connected },
  });
}

async function getUserSessionById(userId: string) {
  return await prisma.player.findUnique({
    where: { id: userId },
    include: {
      room: {
        select: {
          code: true,
          createdAt: true,
          status: true,
        },
      },
    },
  });
}

export {
  getAllUsers,
  getUserSessionById,
  setPlayerConnected,
};

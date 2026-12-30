import { useAuthStore } from "../stores/authStore";
import { useRoomStore } from "../stores/roomStore";
import { useSongStore } from "../stores/songStore";
import { useTokenStore } from "../stores/tokenStore";
import { socket } from "./socket";
import { markIntentionalDisconnect } from "./socketIntent";
import { ApiError } from "../services/api";
import { useToastStore } from "../stores/toastStore";
import { useAudioStore } from "../stores/audioStore";

function leaveCurrentRoom() {
  if (socket.connected) markIntentionalDisconnect();
  socket.disconnect(); // Also cancel a pending reconnect.
  useAudioStore.getState().stop();

  useAuthStore.getState().clearSession();
  useRoomStore.getState().clearRoom();
  useTokenStore.getState().clearToken();
  useSongStore.getState().clearSongs();
}

// Ignore late responses from a previous room, including a second failure
// after the socket has already reported a removal or expiry.
function handleSessionError(error: unknown, token: string) {
  if (useTokenStore.getState().token !== token) return true;
  if (!(error instanceof ApiError && error.sessionEnded)) return false;
  leaveCurrentRoom();
  useToastStore.getState().addError(error);
  return true;
}

export { leaveCurrentRoom, handleSessionError };

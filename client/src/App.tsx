import { Navigate, Routes, Route, useNavigate } from "react-router";
import { HomePage } from "./components/lobby/HomePage";
import { LobbyCreation } from "./components/lobby/LobbyCreation";
import { Lobby } from "./components/lobby/Lobby";
import { PickingFilterPage } from "./components/picking/PickingFilterPage";
import { useEffect, useRef, useState } from "react";
import { socket } from "./utils/socket";
import { useRoomStore } from "./stores/roomStore";
import { useAuthStore } from "./stores/authStore";
import type { Mode, Role } from "./types/sharedTypes";
import { useTokenStore } from "./stores/tokenStore";
import { BracketView } from "./components/bracket/BracketView";
import { PostGame } from "./components/postgame/PostGame";
import { useToastStore } from "./stores/toastStore";
import { useAudioStore } from "./stores/audioStore";
import { ApiError, fetchRoomState } from "./services/api";
import { useSongStore } from "./stores/songStore";
import type { Status } from "./types/sharedTypes";
import { handleSessionError, leaveCurrentRoom } from "./utils/leaveRoom";
import { consumeIntentionalDisconnect } from "./utils/socketIntent";

function App() {
  const navigate = useNavigate();
  const lobbyCode = useRoomStore((state) => state.code);
  const setCode = useRoomStore((state) => state.setCode);
  const setPlayers = useRoomStore((state) => state.setPlayers);
  const setHostId = useRoomStore((state) => state.setHostId);
  const setStatus = useRoomStore((state) => state.setStatus);
  const setMode = useRoomStore((state) => state.setMode);
  const setThemeWord = useRoomStore((state) => state.setThemeWord);
  const token = useTokenStore((state) => state.token);
  const userId = useAuthStore((state) => state.userId);
  const setAuth = useAuthStore((state) => state.setAuth);
  const setRole = useAuthStore((state) => state.setRole);
  const clearSongs = useSongStore((state) => state.clearSongs);
  const addToast = useToastStore((state) => state.addToast);
  const addError = useToastStore((state) => state.addError);
  const audioError = useAudioStore((state) => state.error);
  const disconnectNotice = useRef<string | null>(null);
  // A roomState event can arrive while HTTP recovery still holds an older roster.
  const rosterRevision = useRef(0);
  const [reconnect, setReconnect] = useState(0);
  // Recover on refresh and reconnect, not on every effect
  // re-run (navigate's identity changes with the location, so the dep array
  // alone can't guarantee that).
  const recoveryKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (audioError) {
      addToast(audioError, "error");
    }
  }, [audioError, addToast]);

  useEffect(() => {
    if (!lobbyCode || !token) return;

    const recoveryKey = `${lobbyCode}:${token}:${reconnect}`;
    if (recoveryKeyRef.current === recoveryKey) return;
    recoveryKeyRef.current = recoveryKey;

    let cancelled = false;
    let attemptFinished = false;

    (async () => {
      try {
        const revision = rosterRevision.current;
        const roomState = await fetchRoomState(lobbyCode, token);
        attemptFinished = true;
        if (cancelled || useTokenStore.getState().token !== token) return;

        setCode(roomState.code);
        if (revision === rosterRevision.current) {
          setAuth(
            roomState.currentUser.name,
            roomState.currentUser.role,
            roomState.currentUser.id,
          );
          setPlayers(roomState.players);
          setHostId(roomState.hostId);
          setMode(roomState.mode);
          setThemeWord(roomState.themeWord);
        }
        if (roomState.status !== "picking") clearSongs();
        setStatus(roomState.status);
        navigate(
          getRoomPath(roomState.code, roomState.status, window.location.pathname),
          { replace: true },
        );
      } catch (error) {
        attemptFinished = true;
        if (cancelled || useTokenStore.getState().token !== token) return;

        if (handleSessionError(error, token)) return;
        if (error instanceof ApiError && [403, 404].includes(error.status)) {
          leaveCurrentRoom();
          addError(error, "Your saved room session could not be restored. Please join again.");
          navigate("/", { replace: true });
        } else {
          // Transient (network, 5xx, schema drift): stay put — the reconnect
          // resync and a manual refresh are the retry paths.
          addToast(
            "Couldn't restore the game state. Refresh to try again.",
            "warning",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      // If this run was torn down before its fetch resolved (StrictMode
      // double-mount), release the guard so the replacement run recovers.
      if (!attemptFinished) recoveryKeyRef.current = null;
    };
  }, [
    lobbyCode,
    token,
    reconnect,
    setCode,
    setAuth,
    setPlayers,
    setHostId,
    setStatus,
    setMode,
    setThemeWord,
    clearSongs,
    addError,
    addToast,
    navigate,
  ]);

  useEffect(() => {
    const clearDisconnectNotice = () => {
      if (disconnectNotice.current) {
        useToastStore.getState().removeToast(disconnectNotice.current);
        disconnectNotice.current = null;
      }
    };
    if (!lobbyCode || !token || !userId) {
      clearDisconnectNotice();
      return;
    }
    const onConnect = () => {
      socket.emit("joinRoom", { code: lobbyCode, token });
    };

    const onDisconnect = () => {
      if (consumeIntentionalDisconnect()) {
        clearDisconnectNotice();
        return;
      }

      disconnectNotice.current ??= addToast("Connection lost. Trying to reconnect...", "warning");
    };

    const onConnectError = () => {
      disconnectNotice.current ??= addToast("Could not connect to the game server. Retrying…", "warning");
    };

    const onSocketError = (error: unknown) => {
      addError(error, "Something went wrong with the live room connection.");
    };

    const onSessionExpired = ({ message }: { message?: string }) => {
      if (useTokenStore.getState().token !== token) return;
      leaveCurrentRoom();
      addToast(
        message ?? "Your room session has expired. Please join again.",
        "error",
      );
    };

    const onParticipantRemoved = () => {
      if (useTokenStore.getState().token !== token) return;
      leaveCurrentRoom();
      addToast("You are no longer in this room.", "warning");
    };

    const onRoomState = ({
      users,
      hostId,
      mode,
      themeWord,
    }: {
      users: Parameters<typeof setPlayers>[0];
      hostId: string;
      mode: Mode;
      themeWord: string | null;
    }) => {
      if (disconnectNotice.current) {
        clearDisconnectNotice();
        setReconnect((value) => value + 1);
        addToast("Connection restored.", "success");
      }
      rosterRevision.current++;
      setPlayers(users);
      setHostId(hostId);
      setMode(mode);
      setThemeWord(themeWord);
      const me = users.find((u) => u.id === userId);
      if (me) setRole(me.role as Role);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("error", onSocketError);
    socket.on("sessionExpired", onSessionExpired);
    socket.on("participantRemoved", onParticipantRemoved);
    socket.on("roomState", onRoomState);

    if (socket.connected) onConnect();
    else socket.connect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("error", onSocketError);
      socket.off("sessionExpired", onSessionExpired);
      socket.off("participantRemoved", onParticipantRemoved);
      socket.off("roomState", onRoomState);
    };
  }, [
    lobbyCode,
    userId,
    token,
    setPlayers,
    setHostId,
    setRole,
    setMode,
    setThemeWord,
    addToast,
    addError,
  ]);

  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/play" element={<LobbyCreation />} />
      {!token || !lobbyCode ? (
        <Route path="/lobby/*" element={<Navigate to="/" replace />} />
      ) : (
        <>
          <Route path="/lobby/:code" element={<Lobby />} />
          <Route path="/lobby/:code/picking" element={<PickingFilterPage />} />
          <Route path="/lobby/:code/bracket" element={<BracketView />} />
          <Route path="/lobby/:code/postgame" element={<PostGame />} />
        </>
      )}
    </Routes>
  );
}

function getRoomPath(code: string, status: Status, currentPath: string) {
  if (status === "complete") {
    const bracketPath = `/lobby/${code}/bracket`;
    const postgamePath = `/lobby/${code}/postgame`;

    if (currentPath === bracketPath || currentPath === postgamePath) {
      return currentPath;
    }

    return postgamePath;
  }

  if (status === "picking") return `/lobby/${code}/picking`;
  if (status === "battling") return `/lobby/${code}/bracket`;

  return `/lobby/${code}`;
}

export default App;

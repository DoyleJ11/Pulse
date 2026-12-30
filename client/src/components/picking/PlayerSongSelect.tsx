import { handleSessionError } from "../../utils/leaveRoom";
import { SearchContainer } from "./SearchContainer";
import { SongContainer } from "./SongContainer";
import { useSongStore } from "../../stores/songStore";
import { useRoomStore } from "../../stores/roomStore";
import { useTokenStore } from "../../stores/tokenStore";
import { submitPicks } from "../../services/api";
import { useToastStore } from "../../stores/toastStore";
import { useEffect, useState, useRef } from "react";
import { WaitingOverlay } from "./WaitingOverlay";
import { socket } from "../../utils/socket";
import { ThemePill } from "../ui/ThemePill";

export function PlayerSongSelect({
  themeWord,
}: {
  themeWord: string | null;
}) {
  const selectedSongs = useSongStore((state) => state.selectedSongs);
  const removeSong = useSongStore((state) => state.removeSong);
  const addSong = useSongStore((state) => state.addSong);
  const setLockIn = useSongStore((state) => state.setLockIn);
  const isLockedIn = useSongStore((state) => state.isLockedIn);
  const roomCode = useRoomStore((state) => state.code);
  const token = useTokenStore((state) => state.token);
  const [isLoading, setIsLoading] = useState(false);
  const pickRef = useRef({
    songCount: selectedSongs.length,
    isLockedIn: isLockedIn,
  });

  useEffect(() => {
    pickRef.current = {
      songCount: selectedSongs.length,
      isLockedIn: isLockedIn,
    };

    // Do not queue pick state before App has restored the authenticated
    // socket session. The roomState response will publish the latest state.
    if (!socket.connected) return;

    socket.emit("pickUpdate", {
      songCount: selectedSongs.length,
      lockedIn: isLockedIn,
    });
  }, [selectedSongs.length, isLockedIn]);

  useEffect(() => {
    const onRoomState = () => {
      socket.emit("pickUpdate", {
        songCount: pickRef.current.songCount,
        lockedIn: pickRef.current.isLockedIn,
      });
    }
    socket.on("roomState", onRoomState);

    return () => {
      socket.off("roomState", onRoomState);
    };
  }, []);

  const onLockIn = async () => {
    setIsLoading(true);
    try {
      await submitPicks(selectedSongs, roomCode, token);
      // The bracket event can clear these picks before the HTTP reply arrives.
      if (useSongStore.getState().selectedSongs === selectedSongs) setLockIn(true);
    } catch (err) {
      if (handleSessionError(err, token)) return;
      useToastStore
        .getState()
        .addError(err, "Error locking in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-cream p-4 sm:p-6 lg:p-8 md:h-dvh md:min-h-[44rem]">
      {isLockedIn && <WaitingOverlay />}
      <div className="max-w-[1000px] mx-auto md:flex md:h-full md:flex-col">
        {/* Page header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-5xl sm:text-7xl font-black text-text-primary tracking-tighter uppercase">
              PULSE
            </h1>
            <p className="text-base sm:text-xl font-bold text-text-secondary">
              Room:{" "}
              <span className="text-text-primary font-black">
                {roomCode || "------"}
              </span>
            </p>
          </div>

          {/* Song counter pill */}
          <div
            className="shrink-0 bg-section-teal border-border-heavy rounded-pill px-3 py-2 sm:px-6 sm:py-3"
            style={{ borderWidth: "var(--border-weight-heavy)" }}
          >
            <span className="text-sm sm:text-2xl font-black text-text-primary tracking-tight">
              {selectedSongs.length}/8 SONGS
            </span>
          </div>
        </div>

        {themeWord && (
          <div className="mt-3">
            <ThemePill themeWord={themeWord} />
          </div>
        )}

        {/* Use normal page scrolling on phones and scroll each list on larger screens. */}
        <div inert={isLoading || isLockedIn} className="mt-5 grid grid-cols-1 gap-4 md:mt-8 md:min-h-0 md:flex-1 md:grid-cols-2 md:grid-rows-1 md:gap-6">
          <SearchContainer onAddSong={addSong} isLockedIn={isLockedIn} />
          <SongContainer
            selectedSongs={selectedSongs}
            onRemoveSong={removeSong}
            onLockIn={onLockIn}
            isLoading={isLoading}
            isLockedIn={isLockedIn}
          />
        </div>
      </div>
    </div>
  );
}

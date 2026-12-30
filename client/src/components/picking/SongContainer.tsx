import { Lock } from "lucide-react";
import { SongCard } from "./SongCard";
import { EmptySlot } from "./EmptySlot";
import type { SongSelection } from "../../types/sharedTypes";

interface SongContainerProps {
  selectedSongs: SongSelection[];
  onRemoveSong: (song: SongSelection) => void;
  onLockIn: () => void;
  isLoading: boolean;
  isLockedIn: boolean;
}

export function SongContainer({
  selectedSongs,
  onRemoveSong,
  onLockIn,
  isLoading,
  isLockedIn,
}: SongContainerProps) {
  const maxSongs = 8;
  const emptySlots = maxSongs - selectedSongs.length;
  const isComplete = selectedSongs.length === maxSongs;
  const needsReplacement = selectedSongs.some((song) => !song.preview);

  const seedColors = [
    "#FFD952", // 1 — yellow
    "#F59E0B", // 2 — amber
    "#95e615", // 3 — lime
    "#75a8fa", // 4 — sky blue
    "#8183fc", // 5 — indigo
    "#b164fa", // 6 — violet
    "#e75bfc", // 7 — magenta
    "#f55ba7", // 8 — pink
  ];

  return (
    <div
      className={`min-h-0 flex flex-col rounded-3xl bg-section-golden p-3 sm:p-4 lg:p-6 border-text-primary border-4 ${isLockedIn ? "opacity-50 pointer-events-none" : ""}`}
    >
      <div className="mb-3 lg:mb-4 max-lg:flex max-lg:items-center max-lg:justify-between">
        <h2
          className="text-3xl lg:text-5xl font-black uppercase tracking-tight"
          style={{ fontStretch: "condensed" }}
        >
          YOUR PICKS
        </h2>
        <div className="text-xl lg:text-3xl font-black text-text-secondary">
          {selectedSongs.length}/{maxSongs}
        </div>
      </div>

      <div className="md:flex-1 md:overflow-y-auto space-y-2 mb-3 lg:space-y-3 lg:mb-6">
        {selectedSongs.map((song, index) => (
          <SongCard
            key={song.deezerId}
            deezerId={song.deezerId}
            title={song.title}
            artist={song.artist}
            albumArt={song.albumArt}
            preview={song.preview}
            seed={index + 1}
            seedColor={seedColors[index]}
            duration={song.duration}
            deezerRank={song.deezerRank}
            onRemove={() => onRemoveSong(song)}
            isLockedIn={isLockedIn}
          />
        ))}

        {Array.from({ length: emptySlots }).map((_, index) => (
          <EmptySlot key={`empty-${index}`} />
        ))}
      </div>

      <button
        className={`w-full py-3 lg:py-5 rounded-pill font-black border-border-heavy text-xl lg:text-2xl transition-all duration-200
            ${
              isComplete && !needsReplacement
                ? "bg-section-teal text-black hover:shadow-heavy active:shadow-active active:translate-x-1 active:translate-y-1 cursor-pointer"
                : "bg-bg-card text-text-muted cursor-not-allowed"
            }`}
        style={{
          borderWidth: "var(--border-weight-heavy)",
        }}
        disabled={!isComplete || needsReplacement || isLockedIn || isLoading}
        onClick={onLockIn}
      >
        {isLoading ? (
          "LOADING..."
        ) : isLockedIn ? (
          <span className="flex items-center justify-center gap-2">
            <Lock className="w-6 h-6" strokeWidth={3} />
            LOCKED IN
          </span>
        ) : isComplete ? (
          <span className="flex items-center justify-center gap-2">
            <Lock className="w-6 h-6" strokeWidth={3} />
            LOCK IN
          </span>
        ) : (
          `LOCK IN (${selectedSongs.length}/${maxSongs})`
        )}
      </button>
    </div>
  );
}

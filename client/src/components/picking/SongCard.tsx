import { type SongSelection } from "../../types/sharedTypes";
import { X } from "lucide-react";
import { formatDuration } from "../../utils/formatDuration";
import { PreviewAlbumArt } from "../ui/PreviewAlbumArt";

interface SongCardProps extends SongSelection {
  seed: number;
  seedColor: string;
  onRemove: () => void;
  isLockedIn: boolean;
}

export function SongCard({
  deezerId,
  title,
  artist,
  albumArt,
  seed,
  seedColor,
  onRemove,
  preview,
  duration,
  isLockedIn,
}: SongCardProps) {
  return (
    <main
      className="bg-bg-card border-border-heavy rounded-card flex items-center gap-1.5 p-2 lg:gap-3 lg:p-4 hover:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] transition-shadow"
      style={{
        borderWidth: "var(--border-weight-heavy)",
      }}
    >
      {/* Album Art */}
      <PreviewAlbumArt
        songId={deezerId}
        previewUrl={preview}
        albumArt={albumArt}
        title={title}
        className="size-12 lg:size-16 rounded-thumb border-[3px] border-black"
      />

      {/* Song info */}
      <div className="flex-1 min-w-0 max-lg:text-sm max-lg:[overflow-wrap:anywhere]">
        <p className="font-black text-text-primary lg:truncate">{title}</p>
        <p className="font-medium text-text-secondary lg:truncate">{artist}</p>
        {!preview && <p className="text-xs font-bold">No preview. Replace this song.</p>}
        <p className="text-xs text-text-muted font-bold tabular-nums">
          {formatDuration(duration)}
        </p>
      </div>

      {/* Seed badge */}
      <div
        className="size-7 lg:size-10 shrink-0 text-xs lg:text-base rounded-pill border-border-heavy flex items-center justify-center font-black text-text-primary"
        style={{
          backgroundColor: seedColor,
          borderWidth: "var(--border-weight-heavy)",
        }}
      >
        {seed}
      </div>

      {/* Remove Button */}
      <button
        onClick={onRemove}
        disabled={isLockedIn}
        className={`size-11 lg:size-8 shrink-0 flex items-center justify-center ${isLockedIn ? "cursor-not-allowed" : "hover:scale-110 transition-transform active:scale-95 cursor-pointer"}`}
        aria-label="Remove song"
      >
        <X className="w-6 h-6 text-text-primary" strokeWidth={3} />
      </button>
    </main>
  );
}

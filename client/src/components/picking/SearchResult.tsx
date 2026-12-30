import { Check, Plus } from "lucide-react";
import { type DeezerSong } from "../../services/api";
import { formatDuration } from "../../utils/formatDuration";
import { PreviewAlbumArt } from "../ui/PreviewAlbumArt";
import { useSongStore } from "../../stores/songStore";

interface SearchResultProps {
  song: DeezerSong;
  onAdd: () => void;
  isLockedIn: boolean;
}

export function SearchResult({ song, onAdd, isLockedIn }: SearchResultProps) {
  const selectedSongs = useSongStore((state) => state.selectedSongs);
  const songId = song.id.toString();
  const isSelected = selectedSongs.some((selected) => selected.deezerId === songId);
  const unavailable = !song.preview || selectedSongs.length >= 8;

  return (
    <div className="flex items-center gap-2 py-2 lg:gap-3 lg:py-3 group">
      <PreviewAlbumArt
        songId={songId}
        previewUrl={song.preview}
        albumArt={song.album.cover_medium}
        title={song.title}
        className="size-12 lg:size-16 rounded-thumb border-[3px] border-black"
      />

      <div className="flex-1 min-w-0 max-lg:text-sm max-lg:[overflow-wrap:anywhere]">
        <p className="font-black text-text-primary lg:truncate">{song.title}</p>
        <p className="font-medium text-text-secondary lg:truncate">
          {song.artist.name}
        </p>
        {!song.preview && <p className="text-xs font-bold">No preview available</p>}
      </div>

      <span className="text-xs lg:text-sm text-text-secondary font-bold lg:mr-2 tabular-nums">
        {formatDuration(song.duration)}
      </span>

      <button
        type="button"
        disabled={isLockedIn || isSelected || unavailable}
        onClick={onAdd}
        className={`size-11 lg:size-10 shrink-0 rounded-pill border-border-heavy flex items-center justify-center transition-transform ${
          isSelected
            ? "bg-section-mint cursor-default"
            : unavailable
            ? "bg-bg-card opacity-50 cursor-not-allowed"
            : "bg-section-teal hover:scale-110 active:scale-95 cursor-pointer"
        }`}
        style={{ borderWidth: "var(--border-weight-heavy)" }}
        aria-label={isSelected ? `${song.title} added` : `Add ${song.title}`}
      >
        {isSelected ? (
          <Check className="w-5 h-5 text-text-primary" strokeWidth={3} />
        ) : (
          <Plus className="w-5 h-5 text-text-primary" strokeWidth={3} />
        )}
      </button>
    </div>
  );
}

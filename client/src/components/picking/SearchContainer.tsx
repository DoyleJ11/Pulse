import { handleSessionError } from "../../utils/leaveRoom";
import { ApiError, searchSong, type DeezerSong } from "../../services/api";
import { useDebounce } from "../../hooks/useDebounce";
import { type SongSelection } from "../../types/sharedTypes";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { SearchResult } from "./SearchResult";
import { useTokenStore } from "../../stores/tokenStore";

interface SearchContainerProps {
  onAddSong: (song: SongSelection) => void;
  isLockedIn: boolean;
}

export function SearchContainer({
  onAddSong,
  isLockedIn,
}: SearchContainerProps) {
  const [results, setResults] = useState<DeezerSong[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const token = useTokenStore((state) => state.token);
  const term = query.trim();
  const debouncedQuery = useDebounce(term, 300);
  const tooLong = term.length > 32;

  useEffect(() => {
    if (!term || tooLong || term !== debouncedQuery) return;

    let cancelled = false;
    (async () => {
      try {
        const searchResults = await searchSong(term, token);
        if (!cancelled) setResults(searchResults);
      } catch (error) {
        if (!cancelled && !handleSessionError(error, token)) {
          setError(error instanceof ApiError
            ? error.message
            : "Couldn’t search songs. Check your connection.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [term, tooLong, debouncedQuery, token, attempt]);

  const handleQueryChange = (value: string) => {
    if (value.trim() !== term) {
      setError("");
      setResults(null);
    }
    setQuery(value);
  };

  const selectSong = (result: DeezerSong): void => {
    const song: SongSelection = {
      deezerId: result.id.toString(),
      deezerRank: result.rank,
      title: result.title,
      artist: result.artist.name,
      albumArt: result.album.cover_medium,
      duration: result.duration,
      preview: result.preview,
    };

    onAddSong(song);
  };

  return (
    <div
      className={`min-h-0 flex flex-col rounded-3xl bg-section-coral p-3 sm:p-4 lg:p-6 border-text-primary border-4 ${isLockedIn ? "opacity-50 pointer-events-none" : ""}`}
    >
      {/* Search input */}
      <div className="relative md:mb-4">
        <input
          type="text"
          aria-label="Search for a song"
          aria-invalid={tooLong}
          aria-describedby="search-status"
          placeholder="Search for a song..."
          disabled={isLockedIn}
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          className="w-full px-3 py-3 pl-11 sm:px-5 sm:py-4 sm:pl-14 rounded-pill bg-bg-card text-text-primary
                     placeholder:text-text-muted font-bold border-border-heavy
                     focus:outline-none focus:ring-4 focus:ring-black/20"
          style={{ borderWidth: "var(--border-weight-heavy)" }}
        />
        <Search
          className="pointer-events-none absolute left-4 sm:left-5 top-1/2 -translate-y-1/2 size-5 sm:size-6 text-text-primary"
          strokeWidth={3}
        />
      </div>

      <div id="search-status" role="status" className="text-sm font-bold text-center not-empty:py-3">
        {tooLong ? "Use 32 characters or fewer to search." : error ? (
          <>
            <p>{error}</p>
            <button
              type="button"
              className="mt-2 rounded-full border-2 bg-bg-card px-4 py-2 font-black cursor-pointer"
              onClick={() => {
                setError("");
                setAttempt((value) => value + 1);
              }}
            >
              Try again
            </button>
          </>
        ) : term && !results ? "Searching…" : results?.length === 0
          ? "No songs found. Try another title or artist."
          : null}
      </div>

      <div className="md:flex-1 md:overflow-y-auto space-y-1 max-md:not-empty:mt-2">
        {results?.map((result) => (
          <SearchResult
            key={result.id}
            song={result}
            onAdd={() => selectSong(result)}
            isLockedIn={isLockedIn}
          />
        ))}
      </div>
    </div>
  );
}

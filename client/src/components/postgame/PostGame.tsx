import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Crown, Flag, GitFork, House, Sparkle } from "lucide-react";
import { fetchRoomState } from "../../services/api";
import { useAudioStore } from "../../stores/audioStore";
import { useRoomStore } from "../../stores/roomStore";
import { useTokenStore } from "../../stores/tokenStore";
import { formatDuration } from "../../utils/formatDuration";
import { handleSessionError, leaveCurrentRoom } from "../../utils/leaveRoom";
import {
  buildMatchupRows,
  type MatchupRow,
} from "../../utils/tournamentReport";
import { Vinyl } from "../home/Vinyl";
import { Nav } from "../ui/Nav";
import { PreviewAlbumArt } from "../ui/PreviewAlbumArt";
import { TournamentReport } from "./TournamentReport";

async function loadResults(code: string, token: string) {
  const room = await fetchRoomState(code, token);
  if (room.status !== "complete" || !room.bracket) {
    throw new Error("Tournament results are unavailable.");
  }
  const rows = buildMatchupRows(room.bracket.state, room.players);
  return {
    rows,
    code: room.code,
    themeWord: room.themeWord,
    generatedAt: new Date(),
  };
}

const buttonStyle =
  "inline-flex items-center justify-center gap-2 rounded-xl border-ink px-3 py-2 text-sm font-black shadow-small transition hover:-translate-y-0.5 active:translate-y-0.5 cursor-pointer";

export function PostGame() {
  const navigate = useNavigate();
  const code = useRoomStore((state) => state.code);
  const token = useTokenStore((state) => state.token);
  const stop = useAudioStore((state) => state.stop);
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<
    Awaited<ReturnType<typeof loadResults>> | "error" | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    if (code && token) {
      loadResults(code, token).then(
        (report) => {
          if (!cancelled) setResults(report);
        },
        (error) => {
          if (!cancelled && !handleSessionError(error, token)) setResults("error");
        },
      );
    }
    return () => {
      cancelled = true;
      stop();
    };
  }, [code, token, attempt, stop]);

  const goHome = () => {
    leaveCurrentRoom();
    navigate("/");
  };

  const final =
    results && results !== "error"
      ? results.rows.find((row) => row.parentIndex === 0)
      : null;

  return (
    <>
      <Nav
        onHome={goHome}
        rightSlot={
          <div className="flex gap-2 sm:gap-4">
            {code && token && (
              <button
                className={`${buttonStyle} bg-white`}
                onClick={() => navigate(`/lobby/${code}/bracket`)}
                aria-label="Back to bracket"
              >
                <GitFork
                  className="size-4 rotate-90 max-[350px]:hidden"
                  strokeWidth={3}
                />
                <span>
                  <span className="hidden sm:inline">Back to </span>Bracket
                </span>
              </button>
            )}
            <button
              className={`${buttonStyle} bg-golden`}
              onClick={goHome}
              aria-label="Back to home"
            >
              <House className="size-4" strokeWidth={3} />
              <span className="hidden sm:inline">Home</span>
            </button>
          </div>
        }
      />
      <main className="mx-auto max-w-6xl px-5 pt-2 pb-14 sm:px-8 [overflow-wrap:anywhere]">
        {!code || !token || results === "error" ? (
          <section
            role="alert"
            className="mx-auto mt-16 max-w-lg rounded-3xl border-[3px] bg-white p-8 text-center shadow-heavy"
          >
            <h1 className="display text-3xl uppercase">Results unavailable</h1>
            <p className="my-5 font-semibold">
              {code && token
                ? "We couldn’t load this bracket. Try again or return home."
                : "Rejoin the room to view its results."}
            </p>
            {code && token ? (
              <button
                className={`${buttonStyle} bg-golden`}
                onClick={() => {
                  setResults(null);
                  setAttempt((value) => value + 1);
                }}
              >
                Try again
              </button>
            ) : (
              <button className={`${buttonStyle} bg-golden`} onClick={goHome}>
                Back to home
              </button>
            )}
          </section>
        ) : !results ? (
          <p role="status" className="mt-16 text-center font-bold">
            Loading results…
          </p>
        ) : (
          <>
            {final ? (
              <ChampionHero final={final} />
            ) : (
              <EarlyEndCard count={results.rows.length} />
            )}
            <TournamentReport {...results} />
          </>
        )}
      </main>
    </>
  );
}

function ChampionHero({ final }: { final: MatchupRow }) {
  const { winner, player } = final;
  const isA = winner.role === "player_a";
  return (
    <section className="flex items-center justify-between gap-3 rounded-3xl border-[3px] bg-golden p-5 shadow-heavy sm:px-10 sm:py-8">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-xs font-black uppercase tracking-widest sm:text-base">
          <Crown className="size-5 fill-current sm:size-6" /> Champion
        </h1>
        <h2 className="display mt-3 text-3xl uppercase sm:text-5xl lg:text-6xl">
          {winner.title}
        </h2>
        <p className="mt-2 font-bold text-text-secondary sm:text-xl">
          {winner.artist}{" "}
          <span className="text-sm tabular-nums">
            · {formatDuration(winner.duration)}
          </span>
        </p>
        <div
          className={`mt-4 inline-flex items-center gap-2 rounded-full border-ink py-1 pr-4 pl-1 text-sm font-black shadow-small sm:text-base ${isA ? "bg-player-a" : "bg-player-b"}`}
        >
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-xs text-white">
            {isA ? "A" : "B"}
          </span>
          {player} wins
        </div>
      </div>
      <div className="relative mr-1 shrink-0 sm:mr-16 lg:mr-28">
        <div
          aria-hidden="true"
          className="absolute top-0 left-1/2 hidden sm:block"
        >
          <Vinyl color="var(--color-coral)" size={160} />
        </div>
        <Sparkle
          aria-hidden="true"
          className="absolute -top-6 -right-2 size-6 fill-white sm:-right-24 sm:size-10"
        />
        <Sparkle
          aria-hidden="true"
          className="absolute -bottom-6 -left-2 size-5 fill-white sm:-left-14 sm:size-8"
        />
        <PreviewAlbumArt
          songId={winner.songId}
          previewUrl={winner.previewUrl}
          albumArt={winner.albumArt}
          title={winner.title}
          showOverlayByDefault
          className="size-20 -rotate-6 rounded-xl border-[3px] bg-white shadow-small sm:size-40"
        />
      </div>
    </section>
  );
}

function EarlyEndCard({ count }: { count: number }) {
  return (
    <section className="rounded-3xl border-[3px] bg-lavender p-6 shadow-heavy sm:px-10 sm:py-8">
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest sm:text-base">
        <Flag className="size-5 fill-current" /> No champion crowned
      </p>
      <h1 className="display mt-3 text-4xl uppercase sm:text-5xl">
        Game ended early
      </h1>
      <p className="mt-3 font-bold">{count} of 15 matchups decided</p>
    </section>
  );
}

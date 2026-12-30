import { Clock3, Crown } from "lucide-react";
import type { BracketSlot } from "../../utils/bracketUtils";
import type { MatchupRow } from "../../utils/tournamentReport";

const roundColors = {
  "Round of 16": "bg-golden",
  Quarterfinals: "bg-lavender",
  Semifinals: "bg-teal",
  Final: "bg-[#95e615]",
};

interface ReportProps {
  code: string;
  generatedAt: Date;
  themeWord: string | null;
  rows: MatchupRow[];
}

export function TournamentReport({
  code,
  generatedAt,
  themeWord,
  rows,
}: ReportProps) {
  return (
    <section aria-labelledby="report-title" className="mt-10 sm:mt-12">
      <h2
        id="report-title"
        className="display text-3xl uppercase sm:text-4xl lg:text-5xl"
      >
        Tournament Results Report
      </h2>
      <div className="mt-4 mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-bold">
        <span className="rounded-lg border-ink bg-white px-2 py-1">
          Room <strong className="ml-1 font-mono tracking-wider">{code}</strong>
        </span>
        {themeWord && (
          <span className="rounded-lg border-ink bg-lavender px-2 py-1">
            Theme: {themeWord}
          </span>
        )}
        <span className="flex items-center gap-2 text-text-secondary">
          <Clock3 aria-hidden="true" className="size-4 shrink-0" />
          <time dateTime={generatedAt.toISOString()}>
            Generated{" "}
            {generatedAt.toLocaleString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
              second: "2-digit",
              timeZoneName: "short",
            })}
          </time>
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-2xl border-[3px] bg-white p-8 text-center font-bold shadow-heavy">
          No matchups were decided before the game ended.
        </p>
      ) : (
        <div className="overflow-hidden rounded-2xl border-[3px] bg-white shadow-heavy">
          <table
            aria-labelledby="report-title"
            className="w-full table-fixed text-left text-sm"
          >
            <thead className="bg-ink text-xs font-black tracking-wider text-white uppercase max-lg:sr-only">
              <tr>
                <th scope="col" className="w-[6%] py-4 text-center">
                  #
                </th>
                <th scope="col" className="w-[16%]">
                  Round
                </th>
                <th scope="col" className="w-[20%]">
                  Song 1
                </th>
                <th scope="col" className="w-[20%]">
                  Song 2
                </th>
                <th scope="col" className="w-[21%]">
                  Winning song
                </th>
                <th scope="col">Submitted by</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-ink">
              {rows.map(
                ({
                  parentIndex,
                  match,
                  round,
                  left,
                  right,
                  winner,
                  player,
                }) => (
                  <tr
                    key={parentIndex}
                    className="max-lg:grid max-lg:grid-cols-2 max-lg:items-center max-lg:gap-3 max-lg:p-4"
                  >
                    <th
                      scope="row"
                      className="font-mono font-black text-text-secondary lg:text-center"
                    >
                      <span className="lg:hidden">Match </span>
                      {String(match).padStart(2, "0")}
                    </th>
                    <td className="max-lg:text-right">
                      <span
                        className={`inline-block rounded-full border-ink px-2.5 py-1 text-xs font-black ${roundColors[round]}`}
                      >
                        {round}
                      </span>
                    </td>
                    <td className="max-sm:col-span-2 lg:py-4 lg:pr-3">
                      <Song song={left} />
                    </td>
                    <td className="max-sm:col-span-2 lg:py-4 lg:pr-3">
                      <Song song={right} />
                    </td>
                    <td className="lg:pr-3">
                      <span className="mb-1 block text-xs font-bold text-text-secondary lg:hidden">
                        Winning song
                      </span>
                      <div className="flex items-start gap-2 font-black">
                        <Crown
                          aria-hidden="true"
                          className="size-5 shrink-0 fill-golden"
                        />
                        <span>
                          {winner.title}
                          <span className="block text-xs font-semibold text-text-secondary">
                            {winner.artist}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="max-lg:text-right lg:pr-3">
                      <span className="mb-1 block text-xs font-bold text-text-secondary lg:hidden">
                        Submitted by
                      </span>
                      <span
                        className={`inline-flex max-w-full items-center gap-1.5 rounded-full border-ink py-1 pr-3 pl-1 font-extrabold ${winner.role === "player_a" ? "bg-player-a" : "bg-player-b"}`}
                      >
                        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-xs text-white">
                          {winner.role === "player_a" ? "A" : "B"}
                        </span>
                        {player}
                      </span>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Song({ song }: { song: BracketSlot }) {
  return (
    <div className="flex items-center gap-2.5">
      <img
        src={song.albumArt}
        alt=""
        className="size-10 shrink-0 rounded-lg border-ink object-cover"
      />
      <div className="font-extrabold leading-snug">
        {song.title}
        <span className="block text-xs font-semibold text-text-secondary">
          {song.artist}
        </span>
      </div>
    </div>
  );
}

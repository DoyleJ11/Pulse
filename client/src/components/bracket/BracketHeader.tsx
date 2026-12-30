import { type BracketSlot } from "./BracketView";
import { PlayerChip } from "./PlayerChip";
import { usePresence } from "../../hooks/usePresence";
import type { Player } from "../../stores/roomStore";
import { Crown } from "lucide-react";

interface BracketHeaderProps {
  endedEarly: boolean;
  matchupSongs: [BracketSlot, BracketSlot] | null;
  champion: BracketSlot | null;
  judge: Player;
  playerA: Player;
  playerB: Player;
}

export function BracketHeader({
  endedEarly,
  matchupSongs,
  champion,
  judge,
  playerA,
  playerB,
}: BracketHeaderProps) {
  const isSoftDisconnected = usePresence();
  return (
    <div className="px-5 pt-3 pb-4 sm:px-10 sm:pt-6 sm:pb-8">
      <div className="max-w-[1600px] flex justify-between items-end gap-4 sm:gap-10 flex-wrap my-0 mx-auto">
        <div className="min-w-0">
          <h1 className="text-[clamp(30px,10vw,48px)] sm:text-[clamp(48px,6vw,88px)] m-0 uppercase font-black">
            THE BRACKET
          </h1>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 sm:ml-4">
            <PlayerChip
              role="player_a"
              name={playerA.name}
              connected={!isSoftDisconnected(playerA.id)}
            />
            <span className="text-text-primary/40 text-xl sm:text-2xl my-0 sm:mx-2.5 font-black tracking-tight">
              vs
            </span>
            <PlayerChip
              role="player_b"
              name={playerB.name}
              connected={!isSoftDisconnected(playerB.id)}
            />
            <span className="text-xs font-bold tracking-widest text-text-primary/60 font-mono max-sm:basis-full">
              · JUDGE: {judge.name}{isSoftDisconnected(judge.id) && " (OFFLINE)"}
            </span>
          </div>
        </div>

        {endedEarly ? (
          <span className="bg-section-lavender border-ink rounded-full px-4 py-2 font-black uppercase">
            Game ended early
          </span>
        ) : champion ? (
          <div className="flex min-w-0 max-w-full max-sm:w-full sm:min-w-[320px] items-center gap-3 rounded-[20px] border-2 border-solid border-text-primary bg-[#FFD952] px-4 py-3 sm:px-[22px] sm:py-4 shadow-[3px_3px_0_0_#0A0A0A]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-black bg-black">
              <Crown
                className="h-5 w-5 fill-[#FFD952] text-[#FFD952]"
                strokeWidth={0}
              />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-widest text-text-primary/60 font-mono uppercase">
                CHAMPION CROWNED
              </div>
              <div className="mt-1 max-w-[320px] max-sm:line-clamp-2 max-sm:[overflow-wrap:anywhere] sm:truncate text-base sm:text-xl font-black">
                {champion.title}
              </div>
            </div>
          </div>
        ) : matchupSongs ? (
          <div className="min-w-0 max-w-full max-sm:w-full sm:min-w-[320px] flex items-center gap-3 bg-white border-2 border-solid border-text-primary rounded-[20px] px-4 py-3 sm:px-[22px] sm:py-4 shadow-[3px_3px_0_0_#0A0A0A]">
            <span className="w-3 h-3 rounded-full bg-[#FF7B6B] border-[1.5px] border-solid border-text-primary animate-pulse-dot shrink-0"></span>
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-widest text-text-primary/60 font-mono uppercase">
                NOW JUDGING
              </div>
              <div className="mt-1 text-sm sm:text-xl font-black max-sm:grid max-sm:grid-cols-[1fr_auto_1fr] max-sm:items-center max-sm:[overflow-wrap:anywhere]">
                <span className="max-sm:line-clamp-2 sm:inline-block sm:max-w-[180px] sm:truncate sm:align-middle">
                  {matchupSongs[0].title}
                </span>
                <span className="text-text-primary/40 my-0 mx-2 sm:mx-2.5 sm:align-middle">
                  vs
                </span>
                <span className="max-sm:line-clamp-2 sm:inline-block sm:max-w-[180px] sm:truncate sm:align-middle">
                  {matchupSongs[1].title}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface PlayerChipProps {
  role: "player_a" | "player_b" | null;
  name: string | null;
  connected?: boolean;
}

export function PlayerChip({ role, name, connected }: PlayerChipProps) {
  return (
    <div
      className={`inline-flex max-w-full items-center gap-1.5 sm:gap-2.5 border-2 border-solid border-text-primary rounded-full py-[5px] pl-[5px] pr-3 sm:pr-4
                    ${connected === false ? "opacity-50" : ""}
                `}
      style={{ backgroundColor: role === "player_a" ? "#FF7B6B" : "#2DD4BF" }}
    >
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-text-primary text-white font-black text-sm shrink-0">
        {role === "player_a" ? "A" : "B"}
      </span>
      <div className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
        <span className="font-black text-sm sm:text-base text-text-primary">{name}</span>
        {connected === false && (
          <span className="font-semibold text-xs text-text-muted">
            RECONNECTING...
          </span>
        )}
      </div>
    </div>
  );
}

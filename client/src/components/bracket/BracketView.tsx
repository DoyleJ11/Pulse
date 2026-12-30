import { handleSessionError } from "../../utils/leaveRoom";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { fetchBracket } from "../../services/api";
import { useRoomStore } from "../../stores/roomStore";
import { socket } from "../../utils/socket";
import { useAudioStore } from "../../stores/audioStore";
import { Matchup } from "./Matchup";
import { ROUNDS, type BracketSlot } from "../../utils/bracketUtils";
import { CARD_H, CARD_W, MATCHUP_H } from "./bracketLayout";
import { Crown, Crosshair } from "lucide-react";
import { Nav } from "../ui/Nav";
import { BracketProgress } from "./BracketProgress";
import { BracketHeader } from "./BracketHeader";
import { EndGameBtn } from "./EndGameBtn";
import { ViewChampionBtn } from "./ViewChampionBtn";
import { PermissionGuard } from "../util/PermissionGuard";
import { usePresence } from "../../hooks/usePresence";
import { useNavigate } from "react-router";
import { useToastStore } from "../../stores/toastStore";
import { useTokenStore } from "../../stores/tokenStore";
import { PreviewAlbumArt } from "../ui/PreviewAlbumArt";
import { ThemePill } from "../ui/ThemePill";
import { useBracketCamera } from "../../hooks/useBracketCamera";

interface Bracket {
  id: string;
  roomId: string;
  currentMatchup: number | null;
}

export type { BracketSlot } from "../../utils/bracketUtils";

/* ============ Layout constants ============ */
const R1_GAP = 100; // vertical gap between R1 matchups (also fits active card B's pick button)
const ROW_H = MATCHUP_H + R1_GAP;
const TOP_PAD = 20;
const BOTTOM_PAD = 60;

function subscribeToResize(onResize: () => void) {
  window.addEventListener("resize", onResize);
  return () => window.removeEventListener("resize", onResize);
}

const getViewportWidth = () => document.documentElement.clientWidth;

/* ============ Round Headers ============ */
const HEADERS = [
  { title: "ROUND OF 16", subtitle: "8 MATCHUPS", bg: "#FFD952" },
  { title: "QUARTERS", subtitle: "4 MATCHUPS", bg: "#C4B5FD" },
  { title: "SEMIS", subtitle: "2 MATCHUPS", bg: "#2DD4BF" },
  { title: "FINALS", subtitle: "CHAMPIONSHIP", bg: "#95e615" },
  {
    title: "CHAMPION",
    subtitle: (
      <Crown className="w-8 h-8 text-black fill-black" strokeWidth={0} />
    ),
    bg: "#f55ba7",
  },
];

export function BracketView() {
  const navigate = useNavigate();
  const lobbyCode = useRoomStore((state) => state.code);
  const token = useTokenStore((state) => state.token);
  const themeWord = useRoomStore((state) => state.themeWord);
  const players = useRoomStore((state) => state.players);
  const playerA = players.find((p) => p.role === "player_a");
  const playerB = players.find((p) => p.role === "player_b");
  const judge = players.find((p) => p.role === "judge");
  const isSoftDisconnected = usePresence();
  const hasDisconnected = players.some((p) => p.role !== "spectator" && isSoftDisconnected(p.id));
  const [bracket, setBracket] = useState<Bracket>({
    id: "",
    roomId: "",
    currentMatchup: 7,
  });
  const [bracketSlots, setBracketSlots] = useState<(BracketSlot | null)[]>([]);
  const addError = useToastStore((state) => state.addError);

  const stop = useAudioStore((s) => s.stop);

  useEffect(() => {
    return () => stop();
  }, [stop]);

  const getBracket = useCallback(async () => {
    try {
      const resultBracket = await fetchBracket(lobbyCode, token);
      setBracket(resultBracket);
      setBracketSlots(resultBracket.state);
    } catch (error) {
      if (handleSessionError(error, token)) return;
      addError(
        error,
        "Could not load the bracket. Please refresh and try again.",
      );
    }
  }, [lobbyCode, token, addError]);

  useEffect(() => {
    const onBracketUpdated = ({
      state,
      currentMatchup,
    }: {
      state: (BracketSlot | null)[];
      currentMatchup: number | null;
    }) => {
      setBracketSlots(state);
      setBracket((prev) => ({ ...prev, currentMatchup }));
    }

    const onBracketComplete = () => {
      console.log("Bracket complete!");
    }

    socket.on("bracketUpdated", onBracketUpdated);
    socket.on("bracketComplete", onBracketComplete);

    const onConnect = () => {
      getBracket();
    };
    socket.on("connect", onConnect);

    const onRoomEnded = () => {
      navigate(`/lobby/${lobbyCode}/postgame`);
    };
    socket.on("roomEnded", onRoomEnded);

    const initialFetch = setTimeout(() => {
      void getBracket();
    }, 0);

    return () => {
      clearTimeout(initialFetch);
      socket.off("bracketUpdated", onBracketUpdated);
      socket.off("bracketComplete", onBracketComplete);
      socket.off("connect", onConnect);
      socket.off("roomEnded", onRoomEnded);
    };
  }, [getBracket, lobbyCode, navigate]);

  const onPick = (matchupIndex: number, winnerSongId: string) => {
    socket.emit("judgePick", {
      matchupIndex: matchupIndex,
      winnerSongId: winnerSongId,
    });
  };

  const decidedCount = bracketSlots
    .slice(0, 15)
    .filter((s) => s !== null).length;

  // Defensive: even if currentMatchup is set, the slots may be undefined
  // before the server response lands. Cast-free derivation so the null branch
  // catches both "no matchup" and "matchup pointer is ahead of loaded data".
  const matchupSongs: [BracketSlot, BracketSlot] | null = (() => {
    const idx = bracket.currentMatchup;
    if (idx === null) return null;
    const a = bracketSlots[2 * idx + 1];
    const b = bracketSlots[2 * idx + 2];
    return a && b ? [a, b] : null;
  })();

  /* ============ Layout math ============ */
  // R1 centers come from constants; later rounds are midpoints of their two children.
  const r1Centers = Array.from(
    { length: 8 },
    (_, i) => TOP_PAD + i * ROW_H + MATCHUP_H / 2,
  );
  const r2Centers = [0, 1, 2, 3].map(
    (i) => (r1Centers[i * 2] + r1Centers[i * 2 + 1]) / 2,
  );
  const sfCenters = [0, 1].map(
    (i) => (r2Centers[i * 2] + r2Centers[i * 2 + 1]) / 2,
  );
  const fCenters = [(sfCenters[0] + sfCenters[1]) / 2];
  const roundCenters = [r1Centers, r2Centers, sfCenters, fCenters];

  // Use the same geometry for the headers, cards, connectors and camera targets.
  const viewportWidth = useSyncExternalStore(subscribeToResize, getViewportWidth);
  const inset = viewportWidth < 480 ? 20 : 40;
  const columnWidth = Math.min(CARD_W, viewportWidth - inset * 2);
  const championWidth = Math.min(420, viewportWidth - inset * 2);
  const columnGap = viewportWidth < 640 ? 96 : 400;
  const xs: number[] = [inset];
  for (let i = 0; i < 3; i++) {
    xs.push(xs[i] + columnWidth + columnGap);
  }
  const championX = xs[3] + columnWidth + columnGap;
  const totalW = championX + championWidth + inset;
  const totalH = TOP_PAD + 8 * ROW_H - R1_GAP + BOTTOM_PAD;

  // Connector layers — pair → parent for the bracket bends, plus a straight line F → champion.
  const connectorLayers = [
    { from: r1Centers, to: r2Centers, x1: xs[0] + columnWidth, x2: xs[1] },
    { from: r2Centers, to: sfCenters, x1: xs[1] + columnWidth, x2: xs[2] },
    { from: sfCenters, to: fCenters, x1: xs[2] + columnWidth, x2: xs[3] },
  ];

  const champion = bracketSlots[0];
  const finished = bracket.currentMatchup === null;
  const endedEarly = finished && !champion;

  // Higher-level guard: don't render anything until both data sources have loaded.
  // After this point, downstream code can assume players + bracket exist.
  const isReady = bracketSlots.length > 0 && !!playerA && !!playerB && !!judge;

  const {
    scrollContainerRef,
    championRef,
    registerMatchupRef,
    recenter,
    showRecenter,
  } = useBracketCamera({
    viewportWidth,
    currentMatchup: bracket.currentMatchup,
    isReady,
  });

  if (!isReady) {
    return (
      <div className="flex flex-col">
        <Nav rightSlot={null} />
        <div className="p-10 text-center text-text-primary/60 font-mono uppercase tracking-widest text-sm">
          Loading bracket…
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <Nav rightSlot={<BracketProgress decided={decidedCount} total={15} />} />
      {themeWord && (
        <div className="self-center lg:fixed lg:top-4 xl:top-20 lg:left-1/2 lg:-translate-x-1/2 z-40 pointer-events-none">
          <ThemePill themeWord={themeWord} />
        </div>
      )}
      <BracketHeader
        matchupSongs={matchupSongs}
        endedEarly={endedEarly}
        champion={champion}
        judge={judge}
        playerA={playerA}
        playerB={playerB}
      />
      <div className="pt-2 sm:pt-10">
        <div ref={scrollContainerRef} className="overflow-x-auto no-scrollbar">
          <div className="relative" style={{ width: totalW }}>
            {/* Round lanes — full-height colored bands at 30% opacity behind everything.
                Boundaries fall at the midpoint of each gap so each column sits centered
                in its lane and adjacent lanes touch with no seam. The wrapper spans both
                the headers row and the canvas, so lanes paint behind both. */}
            {(() => {
              const boundaries = [
                0,
                xs[0] + columnWidth + columnGap / 2, // R16 / QF
                xs[1] + columnWidth + columnGap / 2, // QF / SF
                xs[2] + columnWidth + columnGap / 2, // SF / F
                xs[3] + columnWidth + columnGap / 2, // F / Champion
                totalW, // canvas right edge
              ];
              return HEADERS.map((header, i) => (
                <div
                  key={`lane-${header.title}`}
                  className="absolute inset-y-0"
                  style={{
                    left: boundaries[i],
                    width: boundaries[i + 1] - boundaries[i],
                    backgroundColor: `color-mix(in srgb, ${header.bg} 40%, transparent)`,
                  }}
                />
              ));
            })()}

            {/* Round headers share the matchup column spacing. */}
            <div
              className="relative flex py-5 sm:py-10 border-t-2 border-solid"
              style={{ paddingLeft: inset, gap: columnGap }}
            >
              {HEADERS.map((header) => {
                const isIconSubtitle = typeof header.subtitle !== "string";
                return (
                  <div
                    key={header.title}
                    className="flex justify-between items-baseline h-14 rounded-xl px-3 sm:px-5.5 py-3.5 shadow-[3px_3px_0px_0px_#0A0A0A] border-solid border-2 sm:tracking-widest box-border shrink-0"
                    style={{ backgroundColor: header.bg, width: isIconSubtitle ? championWidth : columnWidth }}
                  >
                    <h1 className="text-sm sm:text-base font-black uppercase">
                      {header.title}
                    </h1>
                    <span
                      className={`text-xs text-text-muted font-bold uppercase font-mono ${isIconSubtitle ? "self-center" : ""}`}
                    >
                      {header.subtitle}
                    </span>
                  </div>
                );
              })}
            </div>

            <div
              className="relative"
              style={{ width: totalW, height: totalH, minHeight: totalH }}
            >
              {/* Connector layer (SVG) — sits behind cards, no pointer events */}
              <svg
                width={totalW}
                height={totalH}
                className="absolute inset-0 pointer-events-none"
              >
                {connectorLayers.map((layer, li) =>
                  layer.to.map((c, i) => {
                    const p1 = layer.from[i * 2];
                    const p2 = layer.from[i * 2 + 1];
                    const mx = (layer.x1 + layer.x2) / 2;
                    return (
                      <g
                        key={`${li}-${i}`}
                        stroke="black"
                        strokeWidth={3}
                        fill="none"
                      >
                        <line x1={layer.x1} y1={p1} x2={mx} y2={p1} />
                        <line x1={layer.x1} y1={p2} x2={mx} y2={p2} />
                        <line x1={mx} y1={p1} x2={mx} y2={p2} />
                        <line x1={mx} y1={c} x2={layer.x2} y2={c} />
                      </g>
                    );
                  }),
                )}
                {/* Final → Champion: straight line from right edge of F column to left edge of champion card */}
                <line
                  x1={xs[3] + columnWidth}
                  y1={fCenters[0]}
                  x2={championX}
                  y2={fCenters[0]}
                  stroke="black"
                  strokeWidth={3}
                  fill="none"
                />
              </svg>

              {/* Matchups — absolutely positioned by computed centers */}
              {ROUNDS.map((round, roundIdx) =>
                round.parentIndices.map((parentIndex, i) => (
                  <div
                    key={`${roundIdx}-${parentIndex}`}
                    ref={registerMatchupRef(parentIndex)}
                    className="absolute"
                    style={{
                      left: xs[roundIdx],
                      width: columnWidth,
                      top: roundCenters[roundIdx][i] - MATCHUP_H / 2,
                      height: MATCHUP_H,
                    }}
                  >
                    <Matchup
                      bracketSlots={[
                        bracketSlots[2 * parentIndex + 1],
                        bracketSlots[2 * parentIndex + 2],
                      ]}
                      winnerSlot={bracketSlots[parentIndex]}
                      parentIndex={parentIndex}
                      currentMatchup={bracket.currentMatchup}
                      onPick={onPick}
                    />
                  </div>
                )),
              )}

              {/* Champion card */}
              <div
                className="absolute"
                ref={championRef}
                style={{
                  left: championX,
                  width: championWidth,
                  top: fCenters[0] - CARD_H,
                }}
              >
                {champion ? (
                  <div className="bg-[#FFD952] border-[3px] border-black rounded-3xl p-4 sm:p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                    <div
                      className="mb-4 text-center text-3xl sm:text-4xl font-black uppercase tracking-tight text-black"
                      style={{ fontStretch: "condensed" }}
                    >
                      CHAMPION
                    </div>
                    <div className="flex items-center gap-3 sm:gap-6">
                      <PreviewAlbumArt
                        songId={champion.songId}
                        previewUrl={champion.previewUrl}
                        albumArt={champion.albumArt}
                        title={champion.title}
                        className="size-16 sm:size-24 rounded-2xl border-[3px] border-black"
                      />
                      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <div className="line-clamp-3 text-lg sm:text-2xl font-black text-black mb-1">
                          {champion.title}
                        </div>
                        <div className="line-clamp-2 text-sm sm:text-lg font-bold text-black/70 mb-2">
                          {champion.artist}
                        </div>
                        <div className="inline-block bg-black text-[#FFD952] px-4 py-1 rounded-full border-[3px] border-black">
                          <span className="font-black text-sm">
                            {champion.role === "player_a"
                              ? "PLAYER A"
                              : "PLAYER B"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="h-50 bg-[#FFD952] border-[3px] border-dashed border-black rounded-3xl flex flex-col items-center justify-center">
                    <div className="text-black/40 font-black text-lg">
                      {endedEarly ? "NO CHAMPION" : "AWAITING CHAMPION"}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {(finished || showRecenter || hasDisconnected) && (
        <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex items-center gap-2 sm:gap-3">
          {finished && <ViewChampionBtn endedEarly={endedEarly} />}

          {!finished && hasDisconnected && (
            <PermissionGuard allowedRoles={["player_a", "player_b", "judge"]}>
              <EndGameBtn />
            </PermissionGuard>
          )}

          {showRecenter && (
            <button
              type="button"
              onClick={recenter}
              aria-label="Recenter on current matchup"
              className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-black bg-[#FFD952] text-black shadow-[4px_4px_0_#0A0A0A] cursor-pointer"
            >
              <Crosshair className="h-5 w-5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

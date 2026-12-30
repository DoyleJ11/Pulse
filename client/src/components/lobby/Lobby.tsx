import { Nav } from "../ui/Nav";
import { HomeButton } from "../home/HomeButton";
import { Check, Copy, ArrowRight, ChevronDown, UserMinus } from "lucide-react";
import { Pill } from "../home/Pill";
import { useEffect, useRef, useState } from "react";
import { useAuthStore } from "../../stores/authStore";
import { useRoomStore, type Player } from "../../stores/roomStore";
import { socket } from "../../utils/socket";
import { startPicking } from "../../services/api";
import { useNavigate } from "react-router";
import { useTokenStore } from "../../stores/tokenStore";
import { type Mode, type Role, type Status } from "../../types/sharedTypes";
import { useToastStore } from "../../stores/toastStore";
import { FloatingShape } from "../home/DecorativeShape";
import { handleSessionError, leaveCurrentRoom } from "../../utils/leaveRoom";

const palette = {
  coral: "var(--color-section-coral)",
  teal: "var(--color-section-teal)",
  golden: "var(--color-section-golden)",
  lavender: "var(--color-section-lavender)",
  ink: "var(--color-text-primary)",
  pink: "var(--color-pink)",
};

const smallShadow = "3px_3px_0_0_#0A0A0A";

const SPECTATOR_COLORS = [
  palette.lavender,
  palette.coral,
  palette.golden,
  palette.teal,
];

const MAX_SPECTATOR_CIRCLES = 4;

const ROLE_OPTIONS: { role: Exclude<Role, null>; label: string }[] = [
  { role: "player_a", label: "Player A" },
  { role: "player_b", label: "Player B" },
  { role: "judge", label: "Judge" },
  { role: "spectator", label: "Spectator" },
];

function roleColor(role: string) {
  if (role === "player_b") return palette.teal;
  if (role === "judge") return palette.golden;
  if (role === "spectator") return palette.lavender;
  return palette.coral;
}

function roleLabel(role: string) {
  return (
    ROLE_OPTIONS.find((option) => option.role === role)?.label ?? "Player A"
  );
}

function ModeToggle({
  currentMode,
  isHost,
}: {
  currentMode: Mode;
  isHost: boolean;
}) {
  const handleSelect = (newMode: Mode) => {
    if (!isHost || newMode === currentMode) return;
    socket.emit("changeMode", { mode: newMode });
  };

  const modes: { value: Mode; label: string }[] = [
    { value: "favorites", label: "Favorites" },
    { value: "theme", label: "Theme" },
  ];

  return (
    <div
      className={`inline-flex items-center bg-white border-2 border-text-primary rounded-[14px] overflow-hidden shadow-[${smallShadow}]`}
      role="group"
      aria-label="Game mode"
    >
      {modes.map((m, i) => {
        const isActive = m.value === currentMode;
        return (
          <button
            key={m.value}
            type="button"
            className={`px-3 max-[360px]:px-2 py-1.5 text-xs max-[360px]:text-[11px] font-black tracking-wider uppercase transition-colors ${
              i > 0 ? "border-l-2 border-text-primary" : ""
            } ${
              isActive
                ? "bg-text-primary text-white"
                : "bg-white text-text-primary"
            } ${
              isHost && !isActive ? "cursor-pointer hover:bg-bg-cream" : ""
            } ${!isHost ? "cursor-default" : ""}`}
            onClick={() => handleSelect(m.value)}
            disabled={!isHost}
            aria-pressed={isActive}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

function RoleDropdown({ player }: { player: Player }) {
  const players = useRoomStore((state) => state.players);

  return (
    <div className="relative">
      <select
        aria-label={`Role for ${player.name}`}
        className="appearance-none pointer-coarse:min-h-11 border-ink rounded-full py-1 pl-3 pr-7 font-black text-xs uppercase cursor-pointer text-ink w-32"
        style={{ backgroundColor: roleColor(player.role) }}
        value={player.role}
        onChange={(event) => socket.emit("changeRole", {
          targetId: player.id,
          newRole: event.target.value,
        })}
      >
        {ROLE_OPTIONS.map(({ role, label }) => {
          const occupant = role !== "spectator" &&
            players.find((p) => p.id !== player.id && p.role === role);
          return (
            <option key={role} value={role}>
              {occupant ? `${label} · swap with ${occupant.name}` : label}
            </option>
          );
        })}
      </select>
      <ChevronDown aria-hidden="true" size={14} strokeWidth={3}
        className="pointer-events-none absolute top-1/2 -translate-y-1/2 right-2.5" />
    </div>
  );
}

function RemoveParticipant({ player }: { player: Player }) {
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        aria-label={`Remove ${player.name}`}
        title="Remove participant"
        className="rounded-full p-2 pointer-coarse:p-3.5 cursor-pointer hover:bg-white/60 focus-visible:outline-2"
        onClick={() => dialog.current?.showModal()}
      >
        <UserMinus size={18} strokeWidth={2.5} />
      </button>
      <dialog
        ref={dialog}
        aria-label={`Remove ${player.name} from this room?`}
        className="m-auto w-[min(90vw,400px)] text-center bg-bg-cream text-ink border-ink rounded-2xl p-6 shadow-heavy backdrop:bg-black/50"
      >
        <h2 className="text-xl font-black [overflow-wrap:anywhere]">Remove {player.name} from this room?</h2>
        <p className="my-4 text-sm font-semibold">They will lose their seat and need to join again.</p>
        <form method="dialog" className="flex justify-center gap-3">
          <button className="cursor-pointer font-black border-ink rounded-xl px-4 py-2">Cancel</button>
          <button
            className="cursor-pointer font-black bg-section-coral border-ink rounded-xl px-4 py-2 shadow-small"
            onClick={() => socket.emit("removeParticipant", { targetId: player.id })}
          >
            Remove
          </button>
        </form>
      </dialog>
    </>
  );
}

export function Lobby() {
  const navigate = useNavigate();
  const token = useTokenStore((state) => state.token);
  const userId = useAuthStore((state) => state.userId);
  const playerList = useRoomStore((state) => state.players);
  const hostId = useRoomStore((state) => state.hostId);
  const mode = useRoomStore((state) => state.mode);
  const setStatus = useRoomStore((state) => state.setStatus);
  const setMode = useRoomStore((state) => state.setMode);
  const setThemeWord = useRoomStore((state) => state.setThemeWord);
  const lobbyCode = useRoomStore((state) => state.code);
  const addError = useToastStore((state) => state.addError);

  useEffect(() => {
    const onStartPicking = ({
      status,
      mode,
      themeWord,
    }: {
      status: Status;
      mode: Mode;
      themeWord: string | null;
    }) => {
      setStatus(status);
      setMode(mode);
      setThemeWord(themeWord);
      navigate(`/lobby/${lobbyCode}/picking`);
    };

    socket.on("startPicking", onStartPicking);

    return () => {
      socket.off("startPicking", onStartPicking);
    };
  }, [lobbyCode, navigate, setStatus, setMode, setThemeWord]);

  const handleStartPicking = async () => {
    try {
      await startPicking(lobbyCode, token);
    } catch (error) {
      if (handleSessionError(error, token)) return;
      addError(error, "Could not start the game. Please try again.");
    }
  };

  const [copied, setCopied] = useState(false);
  const copyResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
    };
  }, []);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(lobbyCode);
      setCopied(true);
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
      copyResetTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      addError(error, "Couldn't copy the code. Try selecting it manually.");
    }
  };

  const handleLeaveRoom = () => {
    leaveCurrentRoom();
    navigate("/");
  };

  const activePlayers = playerList.filter((p) => p.role !== "spectator");
  const spectators = playerList.filter((p) => p.role === "spectator");
  const totalSeats = (Math.floor(activePlayers.length / 4) + 1) * 4;
  const emptySeatCount = totalSeats - activePlayers.length;

  const waitingFor = ROLE_OPTIONS.filter(({ role }) => {
    if (role === "spectator") return false;
    const seats = activePlayers.filter((p) => p.role === role);
    return seats.length !== 1 || !seats[0].connected;
  });
  const isReady = waitingFor.length === 0;
  const waitingMessage = waitingFor.map(({ label }) => label).join(", ");

  const isHost = userId === hostId;

  const visibleSpectators = spectators.slice(0, MAX_SPECTATOR_CIRCLES);
  const spectatorNames = visibleSpectators
    .map((s, i) =>
      i === visibleSpectators.length - 1 &&
      spectators.length > MAX_SPECTATOR_CIRCLES
        ? `${s.name}...`
        : s.name,
    )
    .join(", ");

  return (
    <>
      <Nav
        rightSlot={
          <div className="flex flex-col items-center gap-2 md:gap-2.5 md:flex-row">
            <button
              className={`inline-flex items-center gap-2.5 text-text-primary border-2 border-text-primary rounded-[14px] py-2 pr-3 pl-3.5 font-mono font-bold text-lg tracking-[0.18em] cursor-pointer shadow-[${smallShadow}]`}
              style={{ backgroundColor: palette.golden }}
              onClick={handleCopyCode}
            >
              <span className="hidden sm:inline text-xs tracking-[0.15em] font-black opacity-60 uppercase">
                <span>Code</span>
              </span>
              {lobbyCode}
              <span className="inline-flex items-center justify-center w-5.5 h-5.5 rounded-md bg-white border-[1.5px] border-text-primary">
                {copied ? (
                  <Check aria-hidden="true" size={12} strokeWidth={3} />
                ) : (
                  <Copy aria-hidden="true" size={12} strokeWidth={3} />
                )}
              </span>
            </button>
            <ModeToggle currentMode={mode} isHost={userId === hostId} />

            <HomeButton size="medium" variant="light" onClick={handleLeaveRoom}>
              <span className="uppercase text-base">LEAVE</span>
            </HomeButton>
          </div>
        }
      />

      <section className="pt-5 pb-20 px-5 md:px-10 relative min-h-[calc(-92px+100vh)]">
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
          <FloatingShape
            type="star"
            color={palette.pink}
            className="-left-4 top-2 h-14 w-14 md:left-[4%] md:top-[15%] md:h-22.5 md:w-22.5"
          />
          <FloatingShape
            type="circle"
            color={palette.teal}
            className="-right-6 top-6 h-14 w-14 md:right-[6%] md:top-[20%] md:h-20 md:w-20"
          />
          <FloatingShape
            type="diamond"
            color={palette.golden}
            className="hidden md:block md:top-[60%] md:left-[6%] md:h-17.5 md:w-17.5"
          />
          <FloatingShape
            type="star"
            color={palette.coral}
            className="hidden md:block md:top-[75%] md:right-[10%] md:h-12.5 md:w-12.5"
          />
        </div>
        <div className="relative z-2 max-w-[1080px] my-0 mx-auto">
          <div className="mb-7 flex items-end justify-between gap-6 flex-wrap">
            <div>
              <Pill color={palette.coral} className="mb-3.5 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-text-primary animate-pulse-dot"></span>
                <span>Invite your friends</span>
              </Pill>

              <h1 className="display text-[clamp(64px,11vw,128px)] m-0">
                <span>Who's</span>
                <br></br>
                <span>here.</span>
              </h1>
            </div>

            <div
              className={`inline-flex items-center gap-3 bg-white border-ink rounded-2xl py-3 px-4.5 shadow-[${smallShadow}]`}
            >
              <span
                className="relative inline-block w-3.5 h-3.5 rounded-full border-ink"
                style={{
                  backgroundColor: isReady ? palette.teal : palette.coral,
                }}
              >
                <span
                  className="absolute -inset-1.5 rounded-full border-2 wait-ring"
                  style={{
                    borderColor: isReady ? palette.teal : palette.coral,
                  }}
                ></span>
              </span>
              <span className="text-sm font-extrabold tracking-[0.01em]">
                {isReady ? "Ready to go!" : "Waiting on…"}
                <span className="block sm:inline font-semibold text-ink/60 sm:ml-2">
                  {isReady
                    ? "The host may start the lobby."
                    : `Waiting for ${waitingMessage} to connect.`}
                </span>
              </span>
            </div>
          </div>

          {/* Player Grid */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4 mb-5.5">
            {activePlayers.map((player) => (
              <PlayerCard
                key={player.id}
                player={player}
                hostId={hostId}
                userId={userId}
              />
            ))}
            {Array.from({ length: emptySeatCount }, (_, i) => (
              <EmptyPlayerCard key={`empty-${i}`} />
            ))}
          </div>

          {spectators.length > 0 && (
            <div className="bg-white border-ink rounded-2xl py-3.5 px-4.5 flex items-center gap-3.5 flex-wrap mb-5.5">
              <span className="font-bold text-xs tracking-[1.5] text-ink/60 font-mono">
                WATCHING
              </span>
              {isHost ? (
                spectators.map((player) => (
                  <div key={player.id} className="flex flex-wrap items-center gap-2 text-sm font-bold">
                    {player.name}{player.id === hostId && " (you)"}
                    <RoleDropdown player={player} />
                    {player.id !== hostId && <RemoveParticipant player={player} />}
                  </div>
                ))
              ) : (
                <>
                  <div className="flex">
                    {visibleSpectators.map((spectator, index) => (
                      <SpectatorCircle key={spectator.id} index={index} initial={spectator.name[0]} />
                    ))}
                  </div>
                  <span className="text-sm font-bold">
                    {spectators.length} watching · {spectatorNames}
                  </span>
                </>
              )}
            </div>
          )}

          {userId === hostId && (
            <div className="flex justify-stretch sm:justify-end">
              <HomeButton
                size="large"
                variant="dark"
                onClick={handleStartPicking}
                disabled={!isReady}
                className="w-full sm:w-auto"
              >
                <span>Start Game</span>
                <ArrowRight aria-hidden="true" size={18} strokeWidth={3} />
              </HomeButton>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function PlayerCard({
  player,
  hostId,
  userId,
}: {
  player: Player;
  hostId: string;
  userId: string;
}) {
  const bgColor = roleColor(player.role);
  const initial = player.name[0];
  const isMe = player.id === userId;

  return (
    <div
      className="border-ink rounded-[20px] shadow-small p-4.5 flex flex-col gap-3 relative min-h-4"
      style={{ backgroundColor: bgColor }}
    >
      <div className="flex items-start justify-between gap-2">
        <div
          className="w-14 h-14 shrink-0 border-ink rounded-full flex items-center justify-center font-black text-2xl text-ink tracking-tight"
          style={{ backgroundColor: bgColor }}
        >
          {initial}
        </div>
        <div className="flex flex-col items-end gap-1.5">
          {userId === hostId && !isMe && <RemoveParticipant player={player} />}
          {hostId === player.id && (
            <span className="inline-flex items-center gap-1 py-0.5 px-2 bg-ink text-white rounded-md font-black text-[10px] tracking-widest uppercase whitespace-nowrap">
              ★ Host
            </span>
          )}
          {isMe && (
            <span className="py-0.5 px-2 bg-bg-cream text-ink border-1.5 border-ink/20 rounded-md font-black text-[10px] tracking-widest uppercase whitespace-nowrap">
              You
            </span>
          )}
        </div>
      </div>
      <div className="display text-[28px] leading-[1] tracking-tight [overflow-wrap:anywhere]">
        {player.name}
      </div>
      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
        <span aria-hidden="true" className={`size-2 rounded-full border border-black ${player.connected ? "bg-black" : "bg-white"}`} />
        {player.connected ? "Connected" : "Disconnected"}
      </span>
      <div className="flex-1"></div>
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-xs tracking-[0.15em] text-ink/60 uppercase">
          ROLE
        </span>
        {userId === hostId ? (
          <RoleDropdown player={player} />
        ) : (
          <span
            className="inline-flex items-center border-ink rounded-full py-1 px-3 font-black text-xs tracking-wider uppercase text-ink"
            style={{ backgroundColor: bgColor }}
          >
            {roleLabel(player.role)}
          </span>
        )}
      </div>
    </div>
  );
}

function EmptyPlayerCard() {
  return (
    <div className="bg-white border-dashed border-2 border-text-primary/40 rounded-[20px] p-4.5 flex flex-col gap-3 min-h-45 items-center justify-center text-ink/40 text-center">
      <div className="h-14 w-14 rounded-full border-dashed border-2 border-text-primary/40 flex items-center justify-center font-black text-[28px]">
        <span>+</span>
      </div>
      <div className="font-black text-sm">
        <span>OPEN SEAT</span>
      </div>
      <div className="font-semibold text-xs">
        <span>Share the code →</span>
      </div>
    </div>
  );
}

function SpectatorCircle({
  index,
  initial,
}: {
  index: number;
  initial: string;
}) {
  const color = SPECTATOR_COLORS[index % SPECTATOR_COLORS.length];
  return (
    <div style={{ marginLeft: index === 0 ? 0 : -8 }}>
      <div
        className="w-7.5 h-7.5 border-ink rounded-full flex items-center justify-center font-black text-sm text-ink tracking-tight"
        style={{ backgroundColor: color }}
      >
        {initial}
      </div>
    </div>
  );
}

import { useState, useEffect, useRef, useCallback } from "react";
import type { User } from "../App";
import * as sfx from "../sounds";

// SVG gradient shared across all lily pad instances
const SVG_DEFS = (
  <svg width="0" height="0" style={{ position: "absolute" }}>
    <defs>
      <radialGradient id="padGrad" cx="40%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#4ade80" />
        <stop offset="60%" stopColor="#22c55e" />
        <stop offset="100%" stopColor="#15803d" />
      </radialGradient>
    </defs>
  </svg>
);

const STORAGE_KEY = "catchthefrog_scores";

export interface ScoreEntry {
  username: string;
  score: number;
  date: string;
}

function loadScores(): ScoreEntry[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveScore(entry: ScoreEntry) {
  const all = loadScores();
  // Keep only the best score per username
  const idx = all.findIndex(e => e.username.toLowerCase() === entry.username.toLowerCase());
  if (idx >= 0) {
    if (entry.score > all[idx].score) all[idx] = entry;
  } else {
    all.push(entry);
  }
  all.sort((a, b) => b.score - a.score);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all.slice(0, 20)));
}

interface Props {
  user: User;
  onLogout: () => void;
}

interface PlusOne {
  id: number;
  x: number;
  y: number;
}

const GAME_DURATION = 30;
const BASE_SIZE = 88;
const BASE_SPEED = 120;

function getDifficulty(caught: number) {
  return {
    size: Math.round(BASE_SIZE * Math.max(0.35, 1 - caught * 0.09)),
    speed: BASE_SPEED * (1 + caught * 0.22),
    dirInterval: Math.max(0.3, 1.2 - caught * 0.08),
  };
}

function randomInRange(min: number, max: number) {
  return Math.random() * (max - min) + min;
}

type GameState = "waiting" | "playing" | "over";

const MEDALS = ["🥇", "🥈", "🥉"];

export default function GamePage({ user, onLogout }: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const frogRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<number>(0);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [gameState, setGameState] = useState<GameState>("waiting");
  const [score, setScore] = useState(0);
  const [caught, setCaught] = useState(0);
  const [timeLeft, setTimeLeft] = useState(GAME_DURATION);
  const [plusOnes, setPlusOnes] = useState<PlusOne[]>([]);
  const [isCatching, setIsCatching] = useState(false);
  const [leaderboard, setLeaderboard] = useState<ScoreEntry[]>(loadScores);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showTaunt, setShowTaunt] = useState(false);
  const [muted, setMutedState] = useState(sfx.isMuted());

  const posRef = useRef({ x: 200, y: 200 });
  const velRef = useRef({ vx: 1, vy: 1 });
  const caughtRef = useRef(0);
  const gameStateRef = useRef<GameState>("waiting");
  const lastTimeRef = useRef<number>(0);
  const dirTimerCountRef = useRef<number>(0);
  const plusOneIdRef = useRef(0);
  const scoreRef = useRef(0);

  useEffect(() => { caughtRef.current = caught; }, [caught]);
  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);
  useEffect(() => { scoreRef.current = score; }, [score]);

  const placeFrogRandom = useCallback(() => {
    const area = areaRef.current;
    if (!area) return;
    const diff = getDifficulty(caughtRef.current);
    const pad = diff.size / 2 + 8;
    const x = randomInRange(pad, area.clientWidth - pad);
    const y = randomInRange(pad, area.clientHeight - pad);
    posRef.current = { x, y };
    const angle = Math.random() * Math.PI * 2;
    velRef.current = { vx: Math.cos(angle), vy: Math.sin(angle) };
    if (frogRef.current) {
      frogRef.current.style.left = `${x}px`;
      frogRef.current.style.top = `${y}px`;
      frogRef.current.style.fontSize = `${diff.size}px`;
    }
  }, []);

  const randomizeDirection = useCallback(() => {
    const angle = Math.random() * Math.PI * 2;
    velRef.current = { vx: Math.cos(angle), vy: Math.sin(angle) };
  }, []);

  const loop = useCallback((timestamp: number) => {
    if (gameStateRef.current !== "playing") return;
    const dt = lastTimeRef.current ? Math.min((timestamp - lastTimeRef.current) / 1000, 0.05) : 0.016;
    lastTimeRef.current = timestamp;

    const area = areaRef.current;
    const frog = frogRef.current;
    if (!area || !frog) { animRef.current = requestAnimationFrame(loop); return; }

    const diff = getDifficulty(caughtRef.current);
    const pad = diff.size / 2 + 4;
    const maxX = area.clientWidth - pad;
    const maxY = area.clientHeight - pad;

    let { x, y } = posRef.current;
    let { vx, vy } = velRef.current;

    x += vx * diff.speed * dt;
    y += vy * diff.speed * dt;

    if (x < pad)  { x = pad;  vx = Math.abs(vx); }
    if (x > maxX) { x = maxX; vx = -Math.abs(vx); }
    if (y < pad)  { y = pad;  vy = Math.abs(vy); }
    if (y > maxY) { y = maxY; vy = -Math.abs(vy); }

    posRef.current = { x, y };
    velRef.current = { vx, vy };
    frog.style.left = `${x}px`;
    frog.style.top = `${y}px`;

    dirTimerCountRef.current += dt;
    if (dirTimerCountRef.current >= diff.dirInterval) {
      dirTimerCountRef.current = 0;
      randomizeDirection();
    }

    animRef.current = requestAnimationFrame(loop);
  }, [randomizeDirection]);

  const endGame = useCallback(() => {
    setGameState("over");
    gameStateRef.current = "over";
    cancelAnimationFrame(animRef.current);
    // Save score
    const entry: ScoreEntry = {
      username: user.username,
      score: scoreRef.current,
      date: new Date().toLocaleDateString(),
    };
    saveScore(entry);
    const updated = loadScores();
    setLeaderboard(updated);
    // Sound: sad wah-wah + taunt slam, or a fanfare if the player is now #1 with a real score
    sfx.stopAmbient();
    sfx.playGameOver();
    setTimeout(() => sfx.playTaunt(), 150);
    const rank = updated.findIndex(e => e.username.toLowerCase() === user.username.toLowerCase()) + 1;
    if (rank === 1 && scoreRef.current > 0) setTimeout(() => sfx.playVictory(), 2700);
    // Flash taunt message
    setShowTaunt(true);
    setTimeout(() => setShowTaunt(false), 2600);
  }, [user.username]);

  const startGame = useCallback(() => {
    sfx.unlockAudio();
    sfx.playStart();
    sfx.startAmbient();
    setScore(0);
    setCaught(0);
    caughtRef.current = 0;
    scoreRef.current = 0;
    setTimeLeft(GAME_DURATION);
    setGameState("playing");
    gameStateRef.current = "playing";
    lastTimeRef.current = 0;
    dirTimerCountRef.current = 0;
    setShowLeaderboard(false);

    setTimeout(() => placeFrogRandom(), 0);

    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    timerIntervalRef.current = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) {
          clearInterval(timerIntervalRef.current!);
          endGame();
          return 0;
        }
        return t - 1;
      });
    }, 1000);

    cancelAnimationFrame(animRef.current);
    animRef.current = requestAnimationFrame(loop);
  }, [placeFrogRandom, loop, endGame]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(animRef.current);
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      sfx.stopAmbient();
    };
  }, []);

  // Countdown ticks for the last 10 seconds
  useEffect(() => {
    if (gameState === "playing" && timeLeft > 0 && timeLeft <= 10) sfx.playTick(timeLeft);
  }, [timeLeft, gameState]);

  const handleFrogClick = useCallback((e: React.MouseEvent) => {
    if (gameStateRef.current !== "playing") return;
    e.stopPropagation();
    sfx.playCatch(caughtRef.current + 1);

    const area = areaRef.current;
    const frog = frogRef.current;
    if (!area || !frog) return;

    const areaRect = area.getBoundingClientRect();
    const clickX = e.clientX - areaRect.left;
    const clickY = e.clientY - areaRect.top;

    const id = ++plusOneIdRef.current;
    setPlusOnes(prev => [...prev, { id, x: clickX, y: clickY }]);
    setTimeout(() => setPlusOnes(prev => prev.filter(p => p.id !== id)), 700);

    setIsCatching(true);
    setTimeout(() => setIsCatching(false), 350);

    setScore(s => { scoreRef.current = s + 1; return s + 1; });
    setCaught(c => {
      const next = c + 1;
      caughtRef.current = next;
      const diff = getDifficulty(next);
      if (frogRef.current) frogRef.current.style.fontSize = `${diff.size}px`;
      return next;
    });

    dirTimerCountRef.current = 0;
    randomizeDirection();
    placeFrogRandom();
  }, [randomizeDirection, placeFrogRandom]);

  const timeIsLow = timeLeft <= 10 && gameState === "playing";

  // Current user's rank in leaderboard
  const userRank = leaderboard.findIndex(e => e.username.toLowerCase() === user.username.toLowerCase()) + 1;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "linear-gradient(180deg, #bbf7d0 0%, #86efac 30%, #4ade80 60%, #166534 100%)" }}>
      {/* Header */}
      <header className="flex items-center justify-between px-8 py-4" style={{ background: "rgba(255,255,255,0.75)", backdropFilter: "blur(12px)", borderBottom: "2px solid rgba(134,239,172,0.4)" }}>
        <div className="flex items-center gap-3">
          <span className="text-4xl" style={{ filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.12))" }}>🐸</span>
          <h1 className="text-2xl font-black text-green-900 tracking-tight">Catch the Frog</h1>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-sm font-bold text-green-700 px-3 py-1.5 bg-green-100 rounded-xl">
            👤 {user.username}
            {userRank > 0 && <span className="ml-1.5 text-green-500">· #{userRank}</span>}
          </div>
          <StatBadge label="Score" value={score} icon="⭐" />
          <StatBadge label="Caught" value={caught} icon="🐸" />
          <div className={`flex flex-col items-center px-4 py-1.5 rounded-2xl font-black ${timeIsLow ? "timer-danger bg-red-100 text-red-600" : "bg-green-100 text-green-800"}`} style={{ minWidth: 72 }}>
            <span className="text-xs font-bold opacity-70 uppercase tracking-wide">Time</span>
            <span className="text-2xl">{timeLeft}s</span>
          </div>
          <button
            onClick={() => { const next = !muted; sfx.setMuted(next); setMutedState(next); if (!next) sfx.playClick(); }}
            title={muted ? "Unmute sound" : "Mute sound"}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-xl bg-green-100 hover:bg-green-200 cursor-pointer transition-all hover:scale-105 active:scale-95"
          >
            {muted ? "🔇" : "🔊"}
          </button>
          <button
            onClick={() => { sfx.playPanel(!showLeaderboard); setShowLeaderboard(v => !v); }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl font-black text-sm text-white cursor-pointer transition-all hover:scale-105 active:scale-95"
            style={{ background: "linear-gradient(135deg, #f59e0b, #d97706)", boxShadow: "0 4px 12px -2px rgba(217,119,6,0.5)" }}
          >
            🏆 Ranking
          </button>
        </div>
      </header>

      {/* Body */}
      <main className="flex-1 flex gap-5 items-start justify-center p-6">
        {/* Left: game area */}
        <div className="flex flex-col items-center gap-3 flex-1 min-w-0">
          <p className="text-green-800 font-bold text-lg" style={{ textShadow: "0 1px 3px rgba(255,255,255,0.5)" }}>
            {gameState === "waiting" ? "Press START to begin!" : gameState === "playing" ? "Catch the frog before it gets away! 🏃" : ""}
          </p>

          {/* Arena */}
          <div
            ref={areaRef}
            onClick={() => { if (gameStateRef.current === "playing") sfx.playMiss(); }}
            className="relative overflow-hidden rounded-3xl"
            style={{
              width: "min(820px, 100%)",
              height: "500px",
              background: "linear-gradient(180deg, #7dd3fc 0%, #38bdf8 18%, #0ea5e9 38%, #0284c7 58%, #0369a1 80%, #1e5e3a 80%, #166534 100%)",
              border: "3px solid rgba(14,165,233,0.5)",
              boxShadow: "0 20px 60px -10px rgba(0,0,0,0.25), inset 0 2px 0 rgba(255,255,255,0.3)",
              cursor: gameState === "playing" ? "crosshair" : "default",
            }}
          >
            <PondScene />

            {gameState !== "waiting" && (
              <div
                ref={frogRef}
                onClick={handleFrogClick}
                className={`absolute select-none transition-none ${isCatching ? "frog-catch" : "frog-idle"}`}
                style={{ fontSize: `${BASE_SIZE}px`, lineHeight: 1, transform: "translate(-50%, -50%)", cursor: "pointer", zIndex: 10, filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.2))", userSelect: "none" }}
              >
                🐸
              </div>
            )}

            {plusOnes.map(p => (
              <div key={p.id} className="absolute pointer-events-none font-black text-green-600 text-2xl"
                style={{ left: p.x, top: p.y, transform: "translate(-50%, 0)", animation: "plusOne 0.7s ease-out forwards", zIndex: 20, textShadow: "0 2px 8px rgba(0,0,0,0.2)" }}>
                +1!
              </div>
            ))}

            {/* Waiting overlay */}
            {gameState === "waiting" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 z-30" style={{ background: "rgba(240,253,244,0.85)", backdropFilter: "blur(4px)" }}>
                <div className="text-8xl" style={{ animation: "frogIdle 1.5s ease-in-out infinite", filter: "drop-shadow(0 6px 16px rgba(0,0,0,0.15))" }}>🐸</div>
                <div className="text-center">
                  <p className="text-green-800 font-black text-2xl">Ready to catch some frogs?</p>
                  <p className="text-green-600 font-semibold mt-1">The frog gets smaller and faster with every catch!</p>
                </div>
                <button
                  onClick={startGame}
                  className="px-10 py-4 rounded-2xl font-black text-xl text-white transition-all hover:scale-105 active:scale-95 cursor-pointer"
                  style={{ background: "linear-gradient(135deg, #22c55e, #16a34a)", boxShadow: "0 10px 30px -6px rgba(22,163,74,0.6)", animation: "pulseGlow 2s ease-in-out infinite" }}
                >
                  🎮 START GAME
                </button>
              </div>
            )}

            {/* Game Over overlay */}
            {gameState === "over" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 z-30" style={{ background: "rgba(240,253,244,0.93)", backdropFilter: "blur(8px)" }}>
                <div className="anim-game-over text-center">
                  <div className="text-6xl mb-1">🎉</div>
                  <h2 className="text-4xl font-black text-green-900 mb-0.5">GAME OVER!</h2>
                  {userRank > 0 && (
                    <p className="text-green-600 font-bold text-base">
                      {userRank === 1 ? "🥇 You're #1 on the leaderboard!" : userRank === 2 ? "🥈 2nd place — so close!" : userRank === 3 ? "🥉 3rd place!" : `You're ranked #${userRank}`}
                    </p>
                  )}
                </div>
                <div className="anim-game-over flex gap-5 mt-1" style={{ animationDelay: "0.1s" }}>
                  <ResultCard label="Final Score" value={score} icon="⭐" />
                  <ResultCard label="Frogs Caught" value={caught} icon="🐸" />
                  {userRank > 0 && <ResultCard label="Your Rank" value={userRank} icon={MEDALS[userRank - 1] ?? "🏅"} />}
                </div>
                <div className="anim-game-over flex gap-4 mt-1" style={{ animationDelay: "0.2s" }}>
                  <button onClick={startGame} className="px-7 py-3 rounded-2xl font-black text-base text-white transition-all hover:scale-105 active:scale-95 cursor-pointer" style={{ background: "linear-gradient(135deg, #22c55e, #16a34a)", boxShadow: "0 8px 24px -6px rgba(22,163,74,0.5)" }}>
                    🔄 PLAY AGAIN
                  </button>
                  <button onClick={() => { sfx.playPanel(true); setShowLeaderboard(true); }} className="px-7 py-3 rounded-2xl font-black text-base text-amber-700 transition-all hover:scale-105 active:scale-95 cursor-pointer" style={{ background: "rgba(254,243,199,0.95)", border: "2px solid rgba(245,158,11,0.4)", boxShadow: "0 8px 24px -6px rgba(0,0,0,0.1)" }}>
                    🏆 RANKINGS
                  </button>
                  <button onClick={() => { sfx.playClick(); onLogout(); }} className="px-7 py-3 rounded-2xl font-black text-base text-green-700 transition-all hover:scale-105 active:scale-95 cursor-pointer" style={{ background: "rgba(255,255,255,0.9)", border: "2px solid rgba(34,197,94,0.4)", boxShadow: "0 8px 24px -6px rgba(0,0,0,0.1)" }}>
                    🚪 QUIT
                  </button>
                </div>
              </div>
            )}
          </div>

          {gameState === "playing" && caught > 0 && (
            <div className="text-green-700 font-bold text-sm bg-white/50 backdrop-blur-sm px-4 py-2 rounded-full">
              Level {caught + 1} — Size: {Math.round(getDifficulty(caught).size / BASE_SIZE * 100)}% · Speed: {getDifficulty(caught).speed.toFixed(0)}px/s
            </div>
          )}
        </div>

        {/* Right: leaderboard panel */}
        {showLeaderboard && (
          <div className="anim-float-in w-72 shrink-0 rounded-3xl overflow-hidden" style={{ background: "rgba(255,255,255,0.88)", backdropFilter: "blur(16px)", border: "2px solid rgba(245,158,11,0.35)", boxShadow: "0 20px 50px -10px rgba(0,0,0,0.2)" }}>
            <div className="px-5 py-4 flex items-center justify-between" style={{ background: "linear-gradient(135deg, #f59e0b, #d97706)" }}>
              <div>
                <h2 className="text-white font-black text-lg leading-tight">🏆 Rankings</h2>
                <p className="text-amber-100 text-xs font-semibold">Best score per player</p>
              </div>
              <button onClick={() => { sfx.playPanel(false); setShowLeaderboard(false); }} className="text-white/80 hover:text-white font-black text-xl cursor-pointer transition">✕</button>
            </div>

            <div className="p-4 space-y-2 max-h-96 overflow-y-auto">
              {leaderboard.length === 0 && (
                <p className="text-green-600 font-semibold text-center py-6 text-sm">No scores yet — be the first! 🐸</p>
              )}
              {leaderboard.map((entry, i) => {
                const isMe = entry.username.toLowerCase() === user.username.toLowerCase();
                const medal = MEDALS[i];
                return (
                  <div
                    key={i}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all"
                    style={{
                      background: isMe
                        ? "linear-gradient(135deg, rgba(34,197,94,0.15), rgba(22,163,74,0.1))"
                        : i === 0 ? "linear-gradient(135deg, rgba(251,191,36,0.15), rgba(245,158,11,0.08))"
                        : "rgba(0,0,0,0.03)",
                      border: isMe ? "2px solid rgba(34,197,94,0.4)" : i === 0 ? "2px solid rgba(251,191,36,0.4)" : "2px solid transparent",
                    }}
                  >
                    {/* Rank */}
                    <div className="w-8 text-center font-black text-lg shrink-0">
                      {medal ?? <span className="text-sm text-green-600">#{i + 1}</span>}
                    </div>
                    {/* Avatar */}
                    <div className="w-8 h-8 rounded-full flex items-center justify-center font-black text-sm shrink-0"
                      style={{ background: isMe ? "#22c55e" : "#86efac", color: isMe ? "white" : "#166534" }}>
                      {entry.username.charAt(0).toUpperCase()}
                    </div>
                    {/* Name + date */}
                    <div className="flex-1 min-w-0">
                      <div className="font-black text-green-900 text-sm truncate">
                        {entry.username}{isMe && <span className="ml-1 text-green-500 text-xs font-bold">(you)</span>}
                      </div>
                      <div className="text-green-500 text-xs font-semibold">{entry.date}</div>
                    </div>
                    {/* Score */}
                    <div className="font-black text-green-800 text-base shrink-0">⭐{entry.score}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Taunt flash overlay */}
      {showTaunt && (
        <div
          className="fixed inset-0 z-50 pointer-events-none"
          style={{ animation: "tauntBg 2.6s ease-in-out forwards", background: "rgba(0,0,0,0.72)" }}
        >
          <div
            className="absolute top-1/2 left-1/2 text-center px-10 py-8 rounded-3xl"
            style={{
              animation: "tauntFlash 2.6s cubic-bezier(0.34,1.56,0.64,1) forwards",
              background: "linear-gradient(135deg, #dc2626, #b91c1c)",
              boxShadow: "0 0 80px 20px rgba(220,38,38,0.5), 0 30px 60px -12px rgba(0,0,0,0.6)",
              border: "3px solid rgba(255,255,255,0.25)",
              minWidth: 380,
            }}
          >
            <div className="text-5xl mb-3">😤🐸💨</div>
            <p className="text-white font-black leading-tight" style={{ fontSize: "2.2rem", textShadow: "0 3px 12px rgba(0,0,0,0.5)", letterSpacing: "-0.5px" }}>
              TARUNGAG DAKOP
            </p>
            <p className="text-red-200 font-black leading-tight mt-1" style={{ fontSize: "1.85rem", textShadow: "0 3px 12px rgba(0,0,0,0.4)" }}>
              SUNOD BUGOA KA!
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function StatBadge({ label, value, icon }: { label: string; value: number; icon: string }) {
  return (
    <div className="flex flex-col items-center px-4 py-1.5 bg-green-100 rounded-2xl min-w-[76px]">
      <span className="text-xs font-bold text-green-600 uppercase tracking-wide">{label}</span>
      <span className="text-xl font-black text-green-900">{icon} {value}</span>
    </div>
  );
}

function ResultCard({ label, value, icon }: { label: string; value: number; icon: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-4 bg-white rounded-2xl shadow-lg min-w-[120px]" style={{ border: "2px solid rgba(134,239,172,0.5)" }}>
      <span className="text-3xl mb-1">{icon}</span>
      <span className="text-3xl font-black text-green-900">{value}</span>
      <span className="text-xs font-bold text-green-600 mt-0.5">{label}</span>
    </div>
  );
}

function PondScene() {
  const ripples = [
    { cx: "20%", cy: "45%", rx: 38, ry: 12, delay: 0 },
    { cx: "65%", cy: "35%", rx: 28, ry: 9, delay: 1.2 },
    { cx: "80%", cy: "60%", rx: 34, ry: 10, delay: 0.6 },
    { cx: "40%", cy: "70%", rx: 24, ry: 8, delay: 1.8 },
    { cx: "55%", cy: "52%", rx: 20, ry: 6, delay: 2.4 },
  ];

  const lilyPads = [
    { x: "18%", y: "48%", r: 36, rot: 15, flower: true, flowerColor: "#f9a8d4" },
    { x: "62%", y: "38%", r: 28, rot: -20, flower: true, flowerColor: "#fde68a" },
    { x: "78%", y: "62%", r: 32, rot: 40, flower: false, flowerColor: "" },
    { x: "38%", y: "72%", r: 24, rot: -10, flower: true, flowerColor: "#fbcfe8" },
    { x: "52%", y: "55%", r: 20, rot: 60, flower: false, flowerColor: "" },
    { x: "8%",  y: "65%", r: 22, rot: -35, flower: true, flowerColor: "#fde68a" },
    { x: "88%", y: "42%", r: 18, rot: 25, flower: false, flowerColor: "" },
    { x: "72%", y: "75%", r: 26, rot: -50, flower: true, flowerColor: "#f9a8d4" },
  ];

  const reeds = [
    { x: "2%",  h: 90, delay: 0 }, { x: "5%",  h: 70, delay: 0.3 },
    { x: "9%",  h: 80, delay: 0.6 }, { x: "92%", h: 85, delay: 0.1 },
    { x: "95%", h: 65, delay: 0.4 }, { x: "98%", h: 75, delay: 0.7 },
    { x: "14%", h: 55, delay: 0.5 }, { x: "85%", h: 60, delay: 0.2 },
  ];

  return (
    <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
      {SVG_DEFS}
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(186,230,253,0.18) 0%, rgba(14,165,233,0.1) 40%, rgba(2,132,199,0.08) 60%, transparent 80%)" }} />

      <svg className="absolute inset-0 w-full h-full" style={{ opacity: 0.18 }}>
        <defs>
          <pattern id="waterLines" x="0" y="0" width="60" height="18" patternUnits="userSpaceOnUse">
            <path d="M0 9 Q15 3 30 9 Q45 15 60 9" stroke="white" strokeWidth="1.5" fill="none" opacity="0.7" />
          </pattern>
        </defs>
        <rect width="100%" height="80%" y="10%" fill="url(#waterLines)" />
      </svg>

      {ripples.map((r, i) => (
        <div key={i} className="absolute" style={{ left: r.cx, top: r.cy, transform: "translate(-50%,-50%)" }}>
          <div style={{ width: r.rx * 2, height: r.ry * 2, border: "1.5px solid rgba(255,255,255,0.3)", borderRadius: "50%", animation: `rippleExpand 3s ease-out infinite`, animationDelay: `${r.delay}s` }} />
        </div>
      ))}

      {lilyPads.map((p, i) => (
        <div key={i} className="absolute" style={{ left: p.x, top: p.y, transform: `translate(-50%,-50%) rotate(${p.rot}deg)`, animation: `lilyFloat ${3 + i * 0.4}s ease-in-out infinite`, animationDelay: `${i * 0.5}s` }}>
          <svg width={p.r * 2} height={p.r * 2} viewBox={`0 0 ${p.r * 2} ${p.r * 2}`}>
            <path d={`M ${p.r} ${p.r} L ${p.r} 0 A ${p.r} ${p.r} 0 1 1 ${p.r - 1} 0 Z`} fill="url(#padGrad)" stroke="#15803d" strokeWidth="1.2" />
            {[0, 40, 80, 120, 160, 200, 240, 300].map((deg, vi) => (
              <line key={vi} x1={p.r} y1={p.r} x2={p.r + Math.cos(deg * Math.PI / 180) * (p.r - 2)} y2={p.r + Math.sin(deg * Math.PI / 180) * (p.r - 2)} stroke="#15803d" strokeWidth="0.7" opacity="0.5" />
            ))}
          </svg>
          {p.flower && (
            <div className="absolute" style={{ top: "50%", left: "50%", transform: "translate(-55%,-55%)" }}>
              <svg width={p.r * 0.85} height={p.r * 0.85} viewBox="0 0 40 40">
                {[0,60,120,180,240,300].map((deg, pi) => (
                  <ellipse key={pi} cx={20 + Math.cos(deg * Math.PI / 180) * 9} cy={20 + Math.sin(deg * Math.PI / 180) * 9} rx="6" ry="9" fill={p.flowerColor} opacity="0.9" transform={`rotate(${deg},${20 + Math.cos(deg * Math.PI / 180) * 9},${20 + Math.sin(deg * Math.PI / 180) * 9})`} />
                ))}
                <circle cx="20" cy="20" r="5" fill="#fbbf24" />
                <circle cx="20" cy="20" r="3" fill="#f59e0b" />
              </svg>
            </div>
          )}
        </div>
      ))}

      {reeds.map((r, i) => (
        <div key={i} className="absolute bottom-0" style={{ left: r.x, transformOrigin: "bottom center", animation: `grassSway ${2.2 + i * 0.3}s ease-in-out infinite`, animationDelay: `${r.delay}s` }}>
          <div style={{ width: 4, height: r.h, background: "linear-gradient(to top, #166534, #4ade80)", borderRadius: "2px 2px 0 0", opacity: 0.7 }} />
          <div style={{ position: "absolute", top: 0, left: "50%", transform: "translateX(-50%)", width: 9, height: 22, background: "linear-gradient(to bottom, #92400e, #78350f)", borderRadius: 5, marginTop: -16, opacity: 0.85 }} />
        </div>
      ))}

      {[{ x: "30%", y: "25%", delay: 0 }, { x: "70%", y: "30%", delay: 1.5 }].map((d, i) => (
        <div key={i} className="absolute text-sm" style={{ left: d.x, top: d.y, animation: `lilyFloat ${2.5 + i}s ease-in-out infinite`, animationDelay: `${d.delay}s`, opacity: 0.7 }}>🪲</div>
      ))}

      <div className="absolute bottom-0 left-0 right-0" style={{ height: "20%", background: "linear-gradient(to top, #166534 0%, #15803d 50%, transparent 100%)", opacity: 0.55 }} />
    </div>
  );
}

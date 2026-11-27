import { useState } from "react";
import GamePage from "./components/GamePage";
import { unlockAudio, playWelcome } from "./sounds";

export interface User {
  username: string;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) { setError("Please enter your name!"); return; }
    unlockAudio();
    playWelcome();
    setUser({ username: input.trim() });
  };

  if (user) {
    return <GamePage user={user} onLogout={() => { setUser(null); setInput(""); }} />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: "linear-gradient(135deg, #d1fae5 0%, #a7f3d0 35%, #6ee7b7 65%, #34d399 100%)" }}>
      <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
        {["10%,15%","80%,10%","5%,70%","90%,60%","50%,5%","70%,80%","25%,90%"].map((pos, i) => (
          <span key={i} className="absolute opacity-20" style={{ left: pos.split(",")[0], top: pos.split(",")[1], animation: `frogIdle ${2 + i * 0.4}s ease-in-out infinite`, animationDelay: `${i * 0.3}s`, fontSize: `${1.5 + (i % 3) * 0.8}rem` }}>🐸</span>
        ))}
      </div>

      <div className="anim-float-in w-full max-w-sm relative z-10 text-center">
        <div className="text-8xl mb-4" style={{ filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.15))", animation: "frogIdle 1.5s ease-in-out infinite" }}>🐸</div>
        <h1 className="text-4xl font-black text-green-900 tracking-tight mb-1">Catch the Frog</h1>
        <p className="text-green-700 font-semibold mb-8">The ultimate frog-catching challenge!</p>

        <div className="bg-white/90 backdrop-blur-sm rounded-3xl shadow-2xl p-8" style={{ boxShadow: "0 25px 60px -12px rgba(0,0,0,0.2)" }}>
          <p className="text-green-800 font-bold text-lg mb-5">What's your name, frog catcher?</p>
          <form onSubmit={handleStart} className="space-y-4">
            <input
              type="text"
              value={input}
              onChange={e => { setInput(e.target.value); setError(""); }}
              placeholder="Enter your name..."
              autoFocus
              className="w-full px-4 py-3 rounded-xl border-2 border-green-200 bg-green-50/50 text-green-900 font-bold text-lg placeholder-green-300 outline-none transition focus:border-green-500 focus:bg-white focus:ring-4 focus:ring-green-100 text-center"
            />
            {error && <p className="text-red-500 font-bold text-sm">⚠️ {error}</p>}
            <button
              type="submit"
              className="w-full py-3.5 rounded-xl font-black text-xl text-white transition-all hover:scale-105 active:scale-95 cursor-pointer"
              style={{ background: "linear-gradient(135deg, #22c55e, #16a34a)", boxShadow: "0 8px 24px -6px rgba(22, 163, 74, 0.6)" }}
            >
              🎮 LET'S PLAY!
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

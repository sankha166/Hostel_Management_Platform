import { useState } from "react";
import { Pause, Play, Snowflake } from "lucide-react";
import "./christmas.css";

// Keep the campaign on the same calendar across time zones.
export function isChristmasSeason(date = new Date()) {
  return new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", month: "numeric" }).format(date) === "12";
}

// Stagger the starting positions so the hero has snow on first paint.
const flakes = Array.from({ length: 100 }, (_, i) => {
  const duration = 10 + (i * 7) % 9;
  return {
    left: ((i * 37) % 100) + "%",
    width: i % 8 === 0 ? 15 : 3 + (i % 5),
    animationDuration: duration + "s",
    animationDelay: -(duration * ((i * 53) % 101) / 101) + "s",
  };
});

export function HeroSnow() {
  const [paused, setPaused] = useState(false);
  const label = paused ? "Resume snowfall" : "Pause snowfall";
  return (
    <>
      <div aria-hidden="true" hidden={paused}
        className="pointer-events-none absolute inset-0 overflow-hidden [container-type:size] motion-reduce:hidden">
        {flakes.map((style, i) => (
          <span key={i} className="rn-snow" style={style}>
            {i % 8 === 0 && <Snowflake size="100%" />}
          </span>
        ))}
      </div>
      <button type="button" aria-label={label} title={label}
        onClick={() => setPaused(!paused)}
        className="absolute bottom-3 right-4 z-20 flex items-center gap-1 rounded-lg bg-white/85 p-2 text-[#1765C0] shadow-sm hover:bg-white motion-reduce:hidden">
        <Snowflake size={16} aria-hidden="true" />
        {paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
      </button>
    </>
  );
}

function Pine({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path stroke="#86513C" strokeWidth="5" d="M0 0v-14" />
      <path fill="#136454" d="M0-53-23-9Q0-2 23-9Z" />
      <path fill="#23856C" d="M0-64-19-26Q0-19 19-26Z" />
      <path fill="#37A287" d="M0-76-14-43Q0-37 14-43Z" />
      <path stroke="white" strokeWidth="3" strokeLinecap="round" d="M-14-43q14 5 28 0m-33 17q19 6 38 0" />
      <path fill="#FFB32F" d="m0-86 2.5 6 6.5.5-5 4.5 1.5 6.5L0-72l-5.5 3.5L-4-75l-5-4.5 6.5-.5Z" />
      <circle cy="-52" r="3" fill="#FFDC87" />
      <circle cx="-7" cy="-34" r="3" fill="#FF7965" />
      <circle cx="9" cy="-16" r="3" fill="#FFDC87" />
    </g>
  );
}

export function ChristmasArt({ owner }: { owner: boolean }) {
  return (
    <>
      <circle cx="80" cy="76" r="65" fill={owner ? "#C5E7DF" : "#C8E4FF"} />
      <path stroke="white" strokeWidth="3" strokeLinecap="round" d="M29 53h8m-4-4v8m83-24h10m-5-5v10M56 22h.1M12 89h.1M139 60h.1M102 17h.1" />
      <ellipse cx="80" cy="131" rx="76" ry="8" fill="#86A9C9" opacity=".28" />
      <ellipse cx="80" cy="128" rx="76" ry="7" fill="#fff" />
      {owner ? (
        <>
          <Pine x={27} y={129} scale={0.74} />
          <path fill="#426D93" d="M86 66h44v62H86z" />
          <path fill="#FFF5DC" d="M43 62 75 35l31 27v66H43z" />
          <path fill="#AB3541" d="M90 34h10v21H90z" />
          <path stroke="#fff" strokeWidth="6" strokeLinecap="round" d="M89 33h12m4 31h26" />
          <path stroke="#B93545" strokeWidth="10" strokeLinejoin="round" d="m34 67 41-35 40 35" />
          <path stroke="white" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" d="m33 62 42-35 41 35" />
          {[52, 78, 111].map(x => [72, 96].map(y => (
            <g key={x + "-" + y} transform={`translate(${x} ${y})`}>
              <rect width="13" height={x === 78 && y === 96 ? 32 : 16} rx="2" fill="#FFCC69" stroke="#234A69" strokeWidth="3" />
              <path stroke="#234A69" d="M0 8h13M6.5 0v16" />
            </g>
          )))}
          <circle cx="75" cy="55" r="7" stroke="#16715D" strokeWidth="5" />
          <path fill="#DE4050" d="m68 59 7 3 7-3v8l-7-3-7 3z" />
          <Pine x={135} y={131} scale={0.66} />
        </>
      ) : (
        <>
          <Pine x={111} y={123} scale={0.92} />
          {["#194D85", "#258C7C", "#3178C2"].map((color, i) => (
            <g key={color} transform={`translate(${i === 1 ? 22 : 14} ${110 - i * 18})`}>
              <rect width="99" height="18" rx="5" fill={color} />
              <path fill="#FFF" d="M20 4h79q-4 5 0 10H20a5 5 0 0 1 0-10" />
              <path stroke="#BED4E7" d="M24 9h72" />
              <path stroke="#FFF" strokeWidth="2" d="M7 4v10m5-10v10" />
            </g>
          ))}
          <path fill="#D83C4E" d="M56 73h13v55H56z" />
          <path stroke="#E44553" strokeWidth="6" strokeLinejoin="round" d="M62 73C8 72 36 33 62 73c29-42 52-2 0 0Z" />
          <rect x="56" y="65" width="13" height="12" rx="4" fill="#B82D40" />
          <path fill="#E44553" d="M104 101h34v28h-34z" />
          <path fill="#B82D40" d="M101 98h40v9h-40z" />
          <path stroke="#FFD27A" strokeWidth="6" d="M121 98v31" />
          <path stroke="#FFD27A" strokeWidth="3" d="M121 99c-26-4-11-22 0 0 13-22 25-3 0 0" />
        </>
      )}
    </>
  );
}

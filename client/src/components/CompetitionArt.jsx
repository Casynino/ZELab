import { useId } from 'react';
import clsx from 'clsx';

// The look of a sales competition (rep side, 18 Dec 2026: Nino wanted it to feel like Christmas, not a plain
// list). A Christmas one wears hanging baubles and a wrapped gift; any other keeps the same red banner without
// them. Drawn here, so nothing extra is downloaded.

// A Christmas competition, by its name ("Christmas Sales Competition 2026", "Xmas push", "Krismasi").
export const isFestive = (c) => /christmas|x-?mas|krismasi/i.test(String(c?.name || ''));

const BAUBLES = [
  { x: 34, len: 44, r: 14, fill: 'gold', delay: '0s' },
  { x: 86, len: 70, r: 19, fill: 'red', delay: '-1.6s', band: true },
  { x: 146, len: 30, r: 11, fill: 'green', delay: '-3.1s' },
];

// Three baubles on strings (they sway a little; still for anyone who asked their phone for less motion) and,
// unless `small`, a wrapped gift with a gold ribbon.
export function FestiveArt({ small = false, className }) {
  const id = useId().replace(/:/g, '');
  const g = (n) => `url(#${id}-${n})`;
  return (
    <svg viewBox={small ? '0 0 180 116' : '0 0 180 150'} className={clsx('pointer-events-none select-none', className)} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-gold`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff3c8" /><stop offset="0.45" stopColor="#e9c77b" /><stop offset="1" stopColor="#8f6519" />
        </radialGradient>
        <radialGradient id={`${id}-red`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ff9b8c" /><stop offset="0.5" stopColor="#e3291c" /><stop offset="1" stopColor="#6e1009" />
        </radialGradient>
        <radialGradient id={`${id}-green`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#8fe0b5" /><stop offset="0.5" stopColor="#1f8a5b" /><stop offset="1" stopColor="#0b3423" />
        </radialGradient>
        <linearGradient id={`${id}-ribbon`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3dda8" /><stop offset="1" stopColor="#b8862c" />
        </linearGradient>
        <linearGradient id={`${id}-box`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9301f" /><stop offset="1" stopColor="#7f140c" />
        </linearGradient>
      </defs>

      {BAUBLES.map((b) => {
        const cy = b.len + 6 + b.r;
        return (
          <g key={b.x} className="bauble" style={{ transformOrigin: `${b.x}px 0px`, animationDelay: b.delay }}>
            <line x1={b.x} y1="0" x2={b.x} y2={b.len} stroke="rgba(243,221,168,0.55)" strokeWidth="1.2" />
            <rect x={b.x - 4} y={b.len} width="8" height="7" rx="1.6" fill={g('ribbon')} />
            <circle cx={b.x} cy={cy} r={b.r} fill={g(b.fill)} />
            {b.band && <ellipse cx={b.x} cy={cy} rx={b.r} ry={b.r * 0.22} fill="none" stroke="#f3dda8" strokeOpacity="0.75" strokeWidth="2" />}
            <ellipse cx={b.x - b.r * 0.38} cy={cy - b.r * 0.42} rx={b.r * 0.3} ry={b.r * 0.17} fill="#fff" fillOpacity="0.55" transform={`rotate(-30 ${b.x - b.r * 0.38} ${cy - b.r * 0.42})`} />
          </g>
        );
      })}

      {!small && (
        <g>
          <rect x="114" y="113" width="54" height="35" rx="3" fill={g('box')} />
          <rect x="110" y="104" width="62" height="11" rx="2.5" fill="#e8402e" />
          <rect x="137" y="104" width="8" height="44" fill={g('ribbon')} />
          <rect x="114" y="126" width="54" height="6" fill={g('ribbon')} opacity="0.9" />
          <ellipse cx="132" cy="99" rx="8.5" ry="5" fill="none" stroke={g('ribbon')} strokeWidth="3" transform="rotate(-24 132 99)" />
          <ellipse cx="150" cy="99" rx="8.5" ry="5" fill="none" stroke={g('ribbon')} strokeWidth="3" transform="rotate(24 150 99)" />
          <circle cx="141" cy="103" r="3.4" fill={g('ribbon')} />
        </g>
      )}
    </svg>
  );
}

const PARTS = [['days', 86400], ['hours', 3600], ['min', 60], ['sec', 1]];

// The time left as four tiles: days, hours, minutes, seconds (never below zero).
export function CountdownTiles({ ms, label }) {
  let left = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const parts = PARTS.map(([name, size]) => {
    const n = Math.floor(left / size);
    left -= n * size;
    return [name, n];
  });
  return (
    <div>
      <p className="mb-1.5 text-[11.5px] font-medium text-white/60">{label}</p>
      <div className="grid grid-cols-4 gap-2" role="timer" aria-label={`${label}: ${parts.map(([k, n]) => `${n} ${k}`).join(', ')}`}>
        {parts.map(([name, n]) => (
          <div key={name} className="rounded-xl bg-black/30 py-2 text-center ring-1 ring-white/10">
            <p className="text-[22px] font-bold leading-none tabular-nums text-white">{String(n).padStart(2, '0')}</p>
            <p className="mt-1 text-[10px] text-white/50">{name}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

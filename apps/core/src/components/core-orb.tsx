// The Core: Fortitudo's living mark. Its state mirrors the machines behind it:
// online breathes gold, busy spins up, offline goes cold and still.
export type OrbState = "online" | "busy" | "offline" | "checking" | "core";

export function CoreOrb({ state, size = 96, label }: { state: OrbState; size?: number; label?: string }) {
  return (
    <div className="orb" data-state={state} style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 200 200">
        <defs>
          <radialGradient id="orb-core" cx="42%" cy="38%" r="65%">
            <stop offset="0" stopColor="#fff4d6" />
            <stop offset="0.28" stopColor="#e6c98f" />
            <stop offset="0.62" stopColor="#b8975a" />
            <stop offset="1" stopColor="#3a2e18" />
          </radialGradient>
          <radialGradient id="orb-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0.35" stopColor="#b8975a" stopOpacity="0.35" />
            <stop offset="1" stopColor="#b8975a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="orb-arc" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f3dca8" />
            <stop offset="1" stopColor="#b8975a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <circle className="orb-halo" cx="100" cy="100" r="98" fill="url(#orb-halo)" />
        <g className="orb-r1">
          <circle cx="100" cy="100" r="90" fill="none" stroke="#b8975a" strokeOpacity="0.35" strokeWidth="0.8" strokeDasharray="1 5" />
          <circle cx="100" cy="10" r="3" fill="#f3dca8" className="orb-sat" />
        </g>
        <g className="orb-r2">
          <circle cx="100" cy="100" r="74" fill="none" stroke="url(#orb-arc)" strokeWidth="1.6" strokeDasharray="120 345" strokeLinecap="round" />
          <circle cx="100" cy="100" r="74" fill="none" stroke="#b8975a" strokeOpacity="0.18" strokeWidth="0.8" />
        </g>
        <g className="orb-r3">
          <circle cx="100" cy="100" r="58" fill="none" stroke="#b8975a" strokeOpacity="0.55" strokeWidth="1" strokeDasharray="22 14" />
        </g>
        <g className="orb-core">
          <circle cx="100" cy="100" r="38" fill="url(#orb-core)" />
          <circle cx="100" cy="100" r="38" fill="none" stroke="#fff4d6" strokeOpacity="0.5" strokeWidth="0.8" />
          <ellipse cx="88" cy="84" rx="13" ry="7" fill="#fff" fillOpacity="0.35" transform="rotate(-30 88 84)" />
        </g>
      </svg>
    </div>
  );
}

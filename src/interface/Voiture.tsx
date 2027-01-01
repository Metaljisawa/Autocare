const RAYONS = Array.from({ length: 5 }, (_, i) => i * 72);

function Roue({ x, r }: { x: number; r: number }) {
  const passage = r + 7;
  const y = r - 20;
  const demi = Math.sqrt(passage ** 2 - y ** 2);
  return (
    <g transform={`translate(${x} ${215 - r})`}>
      <path d={`M${-demi} ${y} A${passage} ${passage} 0 1 1 ${demi} ${y} Z`} fill="#101114" />
      <circle r={r} fill="#0c0d0f" />
      <circle r={r - 3} fill="none" stroke="#2a2c30" strokeWidth="1.5" />
      <circle r={r * 0.74} fill="#17181b" />
      {RAYONS.map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <path d={`M-5 -5 L-9 ${-r * 0.7} L-2 ${-r * 0.72} L0 -7 Z`} fill="url(#jante)" />
          <path d={`M5 -5 L9 ${-r * 0.7} L2 ${-r * 0.72} L0 -7 Z`} fill="#8b9096" />
        </g>
      ))}
      <circle r={r * 0.74} fill="none" stroke="#c3c8cd" strokeWidth="2.2" />
      <circle r="5.5" fill="#0c0d0f" stroke="#c3c8cd" strokeWidth="1.2" />
    </g>
  );
}

const Degrades = ({ id, tons }: { id: string; tons: [string, string, string] }) => (
  <defs>
    <linearGradient id={`caisse-${id}`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={tons[0]} />
      <stop offset=".48" stopColor={tons[1]} />
      <stop offset="1" stopColor={tons[2]} />
    </linearGradient>
    <linearGradient id="verre" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#4b5661" />
      <stop offset=".45" stopColor="#1a1f25" />
      <stop offset="1" stopColor="#0e1115" />
    </linearGradient>
    <linearGradient id="jante" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#eef0f2" />
      <stop offset="1" stopColor="#9da3a9" />
    </linearGradient>
    <radialGradient id="sol">
      <stop offset="0" stopColor="#000" stopOpacity=".75" />
      <stop offset="1" stopColor="#000" stopOpacity="0" />
    </radialGradient>
  </defs>
);

/** Profils à l'échelle des deux voitures : gris foncé et jaune. */
export function Voiture({ code }: { code: string }) {
  if (code === 'diesel') {
    return (
      <svg className="voiture" viewBox="0 0 640 232" aria-hidden="true">
        <Degrades id="diesel" tons={['#8b929a', '#565c64', '#2e3238']} />
        <ellipse cx="320" cy="214" rx="310" ry="15" fill="url(#sol)" />
        <path d="M112 35 C170 27 250 26 318 33" fill="none" stroke="#c3c8cd" strokeWidth="4" strokeLinecap="round" />
        <path
          fill="url(#caisse-diesel)"
          d="M42 194 C33 192 30 182 30 170 L31 132 C32 120 38 112 45 105 L74 59 C82 47 94 42 110 40 C162 33 232 32 292 35 C334 37 360 45 388 61 L444 95 C494 99 548 109 582 123 C600 131 607 143 608 159 L608 180 C608 190 602 194 592 195 L535.500 195 A47 47 0 1 0 450.500 195 L196.500 195 A47 47 0 1 0 111.500 195 Z"
        />
        <path d="M31 176 L107 176 M201 180 H446 M540 178 L608 174" stroke="#1a1d21" strokeWidth="7" opacity=".7" />
        <path fill="url(#verre)" d="M66 99 L89 62 C95 54 103 51 115 50 C172 44 240 43 290 46 C324 48 346 55 372 70 L420 99 Z" />
        <path d="M66 100 H422" stroke="#d5d9dd" strokeWidth="2.400" />
        <path d="M150 46 L160 99 M270 45 L272 99" stroke="#24282d" strokeWidth="8" />
        <path d="M392 82 L420 99 H396 Z" fill="#24282d" />
        <path d="M398 92 C404 84 420 84 426 91 L424 102 H402 Z" fill="url(#caisse-diesel)" stroke="#24282d" strokeWidth="1.500" />
        <path d="M46 122 C180 112 380 112 560 128" fill="none" stroke="#fff" strokeWidth="2.500" opacity=".28" />
        <path d="M206 160 C300 150 380 152 446 162" fill="none" stroke="#fff" strokeWidth="2" opacity=".14" />
        <path d="M160 102 C162 130 176 150 200 176 M272 102 V188 M410 102 C416 130 412 160 408 188" fill="none" stroke="#14171a" strokeWidth="1.800" opacity=".8" />
        <path d="M226 118 h26 M366 119 h26" stroke="#d5d9dd" strokeWidth="4.500" strokeLinecap="round" />
        <path d="M34 118 C48 110 74 108 96 110 L90 122 C70 121 50 124 32 132 Z" fill="#e0353b" />
        <path d="M44 120 C60 114 76 113 90 114" fill="none" stroke="#ff9a94" strokeWidth="2" />
        <path d="M534 118 C558 120 584 128 598 142 L570 140 C552 136 540 130 534 118 Z" fill="#f4f7fa" />
        <path d="M598 142 C604 152 602 162 590 168" fill="none" stroke="#f4f7fa" strokeWidth="3.500" strokeLinecap="round" />
        <Roue x={154} r={41} />
        <Roue x={493} r={41} />
      </svg>
    );
  }
  return (
    <svg className="voiture" viewBox="0 0 640 232" aria-hidden="true">
      <Degrades id="electrique" tons={['#ffe169', '#ffc81f', '#dc9b00']} />
      <ellipse cx="314" cy="214" rx="280" ry="15" fill="url(#sol)" />
      <path
        fill="url(#caisse-electrique)"
        d="M70 194 C62 192 60 184 60 172 L62 94 C63 84 67 76 73 69 L97 33 C104 23 114 18 128 18 L360 18 C386 18 401 25 413 39 L455 88 L542 97 C558 99 567 108 568 122 L569 178 C569 189 564 194 553 195 L516.700 195 A49 49 0 1 0 427.300 195 L196.700 195 A49 49 0 1 0 107.300 195 Z"
      />
      <path d="M61 168 H100 C104 134 124 116 152 116 C180 116 200 134 204 168 H420 C424 134 444 116 472 116 C500 116 520 134 524 168 H569 L569 178 C569 189 564 194 553 195 L516.700 195 A49 49 0 1 0 427.300 195 L196.700 195 A49 49 0 1 0 107.300 195 L70 195 C62 193 60 184 60 172 Z" fill="#1d1f22" />
      <path fill="url(#verre)" d="M92 86 L115 44 C119 36 125 33 134 33 L356 33 C375 33 385 38 394 49 L427 86 Z" />
      <path d="M150 30 L182 88 L128 88 L112 52 L122 32 Z" fill="url(#caisse-electrique)" />
      <path d="M282 32 V88" stroke="#141619" strokeWidth="9" />
      <path d="M126 19 H356" stroke="#1d1f22" strokeWidth="4" strokeLinecap="round" />
      <path d="M404 80 C410 72 426 72 432 79 L430 92 H408 Z" fill="#1d1f22" />
      <path d="M66 100 H452 L548 108" fill="none" stroke="#fff" strokeWidth="2.500" opacity=".55" />
      <path d="M182 90 C184 110 192 124 206 140 M282 90 V168 M420 90 C424 114 420 134 414 150" fill="none" stroke="#7a5600" strokeWidth="1.800" opacity=".75" />
      <path d="M238 112 h26 M372 112 h26" stroke="#1d1f22" strokeWidth="5" strokeLinecap="round" />
      <path d="M66 84 L78 84 L76 148 L62 148 Z" fill="#1d1f22" />
      <path d="M68 90 V142" stroke="#ff4a4f" strokeWidth="4" />
      <path d="M546 104 H560 L562 154 H550 Z" fill="#1d1f22" />
      <path d="M555 110 V148" stroke="#fff" strokeWidth="4.500" strokeLinecap="round" />
      <path d="M534 110 h8" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <Roue x={152} r={42} />
      <Roue x={472} r={42} />
    </svg>
  );
}

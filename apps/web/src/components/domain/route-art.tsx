/**
 * Decorative line-diagram of a bus network. Purely illustrative: no labels, numbers or
 * positions, so it can never be read as real route or vehicle data. Colours come from the
 * design tokens through the .art-* classes (flat fills and strokes only).
 */
export function RouteArt({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <svg viewBox="0 0 320 120" aria-hidden="true" focusable="false">
        <path className="art-line art-line--alt" d="M16 92 H120 Q150 92 150 62 V40" />
        <path className="art-line" d="M16 40 H200 Q232 40 232 72 V88 H304" />
        <circle className="art-stop art-stop--end" cx="16" cy="40" r="9" />
        <circle className="art-stop" cx="96" cy="40" r="9" />
        <circle className="art-stop" cx="176" cy="40" r="9" />
        <circle className="art-stop" cx="232" cy="88" r="9" />
        <circle className="art-stop art-stop--end" cx="304" cy="88" r="9" />
      </svg>
    );
  }
  const dots = [];
  for (let row = 0; row < 7; row += 1) {
    for (let col = 0; col < 10; col += 1) {
      dots.push(
        <circle
          key={`${row}-${col}`}
          className="art-dot"
          cx={48 + col * 48}
          cy={44 + row * 48}
          r="2.5"
        />,
      );
    }
  }
  return (
    <svg viewBox="0 0 520 380" aria-hidden="true" focusable="false">
      <rect className="art-panel" x="1" y="1" width="518" height="378" rx="22" />
      {dots}
      <rect className="art-block" x="64" y="60" width="96" height="64" rx="10" />
      <rect className="art-block" x="340" y="212" width="120" height="72" rx="10" />
      <rect className="art-block" x="196" y="270" width="80" height="56" rx="10" />
      <path className="art-line art-line--ghost" d="M40 332 H180 Q212 332 212 300 V240" />
      <path
        className="art-line art-line--alt art-line--draw"
        pathLength={1}
        d="M480 76 H324 Q292 76 292 108 V180 Q292 212 260 212 H40"
      />
      <path
        className="art-line art-line--draw"
        pathLength={1}
        d="M40 156 H180 Q212 156 212 188 V208 Q212 240 244 240 H292 Q324 240 324 272 V300 Q324 332 356 332 H480"
      />
      <circle className="art-stop art-stop--end" cx="40" cy="156" r="11" />
      <circle className="art-stop" cx="124" cy="156" r="11" />
      <circle className="art-stop" cx="212" cy="212" r="11" />
      <circle className="art-stop" cx="292" cy="240" r="11" />
      <circle className="art-stop art-stop--end" cx="480" cy="332" r="11" />
      <circle className="art-stop" cx="400" cy="76" r="9" />
      <circle className="art-stop" cx="292" cy="140" r="9" />
      <circle className="art-stop" cx="120" cy="212" r="9" />
      <g className="art-vehicle art-vehicle--alt">
        <circle className="art-bus art-bus--alt" r="9" />
      </g>
      <g className="art-vehicle">
        <circle className="art-ring" r="44" />
        <circle className="art-ring art-ring--inner" r="30" />
        <rect className="art-bus" x="-20" y="-20" width="40" height="40" rx="11" />
        <g className="art-bus-glyph" transform="translate(-12 -12)">
          <rect x="4" y="3" width="16" height="14" rx="3" />
          <path d="M4 11h16M8 17v3M16 17v3" />
        </g>
      </g>
    </svg>
  );
}

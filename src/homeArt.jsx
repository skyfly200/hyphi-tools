// Small line drawings for the home page. Each one is worked out from the
// geometry that its tool makes, so it shows the output and not a symbol.
// Orange = mountain fold or LED, violet = valley fold or panel.

const O = '#ff6b35'
const V = '#8f75ff'
const L = '#a9a9c4'
const pt = p => p.map(n => n.toFixed(2)).join(',')
const poly = ps => ps.map(pt).join(' ')
const ring = (cx, cy, r, n, a0 = -90) =>
  Array.from({ length: n }, (_, i) => {
    const a = (a0 + (360 * i) / n) * Math.PI / 180
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  })
const mid = ps => [0, 1].map(k => ps.reduce((s, p) => s + p[k], 0) / ps.length)
const inset = (ps, f) => {
  const c = mid(ps)
  return ps.map(p => [c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f])
}

// Bird base: the 22.5 degree creases meet the medians at 40 * tan(22.5).
const C = 48
const K = 40 * Math.tan(Math.PI / 8)
const CORNERS = [[8, 8], [88, 8], [88, 88], [8, 88]]
const MIDS = [[C, 8], [88, C], [C, 88], [8, C]]
const STAR = [[C, C - K], [C + K, C], [C, C + K], [C - K, C]]

function FoldStudio() {
  return <>
    <rect x="8" y="8" width="80" height="80" stroke={L} />
    <g stroke={V} strokeDasharray="4 3">
      <path d="M8 8L88 88M88 8L8 88" />
    </g>
    <g stroke={O}>
      {CORNERS.map((c, i) => <polyline key={i} points={poly([STAR[i], c, STAR[(i + 3) % 4]])} />)}
    </g>
    <path d="M48 8V88M8 48H88" stroke={L} opacity=".45" />
  </>
}

function FoldForm() {
  const tris = CORNERS.flatMap((c, i) => [
    [c, MIDS[i], [C, C]],
    [c, MIDS[(i + 3) % 4], [C, C]],
  ])
  return tris.map((t, i) => (
    <polygon key={i} points={poly(inset(t, 0.82))} fill={V} fillOpacity={i % 2 ? 0.18 : 0.42} stroke={V} strokeWidth="1" />
  ))
}

function FoldPress() {
  const plate = y => [[C, y - 20], [88, y], [C, y + 20], [8, y]]
  const sides = y => `M8 ${y}v6L48 ${y + 26}L88 ${y + 6}v-6`
  return <>
    {[62, 28].map((y, i) => (
      <g key={y}>
        <path d={sides(y)} stroke={L} />
        <polygon points={poly(plate(y))} fill="#0a0a0f" stroke={L} />
        <g stroke={i ? O : V}>
          <path d={`M48 ${y - 20}V${y + 20}M8 ${y}H88`} />
          <path d={`M28 ${y - 10}L68 ${y + 10}M68 ${y - 10}L28 ${y + 10}`} />
        </g>
      </g>
    ))}
  </>
}

function FacetFold() {
  // An icosahedron seen along a face, with that face still open on its hinge.
  const out = ring(C, 52, 38, 6)
  const inn = ring(C, 52, 23.5, 3)
  const [a, b, c] = inn
  const web = [[a, out[5]], [a, out[0]], [a, out[1]], [b, out[1]], [b, out[2]], [b, out[3]], [c, out[3]], [c, out[4]], [c, out[5]]]
  return <>
    <polygon points={poly(out)} stroke={V} fill={V} fillOpacity=".14" />
    {web.map(([p, q], i) => <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={V} opacity=".7" />)}
    <polygon points={poly(inn)} fill="#0a0a0f" stroke={V} />
    <polygon points={poly([a, b, [83, 18]])} fill={O} fillOpacity=".22" stroke={O} />
  </>
}

function PolyForge() {
  // Half of a dodecahedron net: inset panels, one bridge per hinge, one LED each.
  const r = 17
  const apothem = r * Math.cos(Math.PI / 5)
  const panels = [[C, 50, -90]]
  for (let i = 0; i < 5; i++) {
    const a = (-54 + 72 * i) * Math.PI / 180
    panels.push([C + 2 * apothem * Math.cos(a), 50 + 2 * apothem * Math.sin(a), 90])
  }
  return <>
    <g stroke={L}>
      {panels.slice(1).map(([x, y], i) => <line key={i} x1={C} y1="50" x2={x} y2={y} />)}
    </g>
    {panels.map(([x, y, a], i) => (
      <g key={i}>
        <polygon points={poly(ring(x, y, r * 0.86, 5, a))} fill="#141226" stroke={V} />
        <rect x={x - 2.6} y={y - 2.6} width="5.2" height="5.2" rx="1" fill={O} stroke="none" />
      </g>
    ))}
  </>
}

function Tessera() {
  const o = ring(C, C, 40, 6)
  const faces = [[o[0], o[1], [C, C], o[5]], [o[1], o[2], o[3], [C, C]], [o[5], [C, C], o[3], o[4]]]
  return <>
    {faces.map((f, i) => (
      <g key={i}>
        <polygon points={poly(f)} stroke={L} />
        <polygon points={poly(inset(f, 0.76))} fill={V} fillOpacity={[0.5, 0.3, 0.16][i]} stroke={V} strokeWidth="1" />
      </g>
    ))}
    {[...o, [C, C]].map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={O} stroke="none" />)}
  </>
}

function Harness() {
  const core = [[48, 90], [48, 74], [40, 57], [54, 41], [46, 26]]
  const tips = [[72, 58], [16, 42], [78, 26], [24, 11], [62, 9]]
  const from = [1, 2, 3, 4, 4]
  return <>
    <g stroke={V}>
      {tips.map((t, i) => <line key={i} x1={core[from[i]][0]} y1={core[from[i]][1]} x2={t[0]} y2={t[1]} />)}
    </g>
    <polyline points={poly(core)} stroke={L} strokeWidth="3.5" strokeLinecap="round" />
    {tips.map((t, i) => <circle key={i} cx={t[0]} cy={t[1]} r="5" fill="#0a0a0f" stroke={O} />)}
  </>
}

// Ordered (Bayer) dither of a soft sphere into four filaments.
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
const INKS = ['#f4f2ee', '#e36bd8', '#8f75ff', '#33265e']

function ColorStack() {
  const cells = []
  const n = 16
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = (x + 0.5) / n * 2 - 1, py = (y + 0.5) / n * 2 - 1
    if (px * px + py * py > 1) continue
    const shade = Math.min(1, Math.hypot(px + 0.38, py + 0.42) / 1.5)
    const i = Math.min(3, Math.floor(shade * 3 + (BAYER[y % 4][x % 4] + 0.5) / 16))
    cells.push(<rect key={`${x}-${y}`} x={8 + x * 5} y={8 + y * 5} width="4.4" height="4.4" fill={INKS[i]} />)
  }
  return <g stroke="none">{cells}</g>
}

const QR = [
  '#######..#.#######', '#.....#.##.#.....#', '#.###.#..#.#.###.#', '#.###.#.#..#.###.#',
  '#.###.#.##.#.###.#', '#.....#..#.#.....#', '#######.#.########', '........##........',
  '##.#..###..#.##..#', '.#..##..#.##..#.##', '#..#.##.##...##.#.', '........#.##.#..##',
  '#######..#..#.##..', '#.....#.##.##...##', '#.###.#..##..##.#.', '#.###.#.#..##..##.',
  '#.....#.#.##.#..#.', '#######..#..##.###',
]

function QRForge() {
  const s = 80 / 18
  return <g stroke="none" fill={L}>
    {QR.flatMap((row, y) => [...row].map((c, x) => c === '#' &&
      <rect key={`${x}-${y}`} x={8 + x * s} y={8 + y * s} width={s + 0.1} height={s + 0.1}
        fill={(x < 7 && y < 7) || (x > 10 && y < 7) || (x < 7 && y > 11) ? V : undefined} />))}
  </g>
}

const ART = { FoldStudio, FoldForm, FoldPress, FacetFold, PolyForge, Tessera, HarnessCalculator: Harness, ColorStack, QRForge }

export default function Art({ tool }) {
  const Drawing = ART[tool]
  return (
    <svg viewBox="0 0 96 96" fill="none" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
      {Drawing && <Drawing />}
    </svg>
  )
}

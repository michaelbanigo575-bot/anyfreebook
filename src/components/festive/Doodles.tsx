/**
 * ANYFREEBOOK holiday doodles: six original designs, drawn in code. Every one is built from
 * books and reading, so it looks like us. Animation is CSS only and stops for reduced motion.
 */
import './doodles.css';

export type DoodleId = 'lights' | 'santa' | 'ankara' | 'story' | 'fireside' | 'lanterns';

export const DOODLES: { id: DoodleId; name: string; idea: string }[] = [
  { id: 'lights', name: '1. Library Lights', idea: 'Twinkling lights over our name, warm glowing dots behind' },
  { id: 'santa', name: '2. Santa’s Reading Night', idea: 'Santa hat, falling snow, a tree made of books' },
  { id: 'ankara', name: '3. Detty December', idea: 'African festive: Ankara bunting, a talking drum and fireworks' },
  { id: 'story', name: '4. The Story Star', idea: 'An open book whose pages lift into stars' },
  { id: 'fireside', name: '5. Fireside Reads', idea: 'A warm fireplace, bookmark stockings and a mug of cocoa' },
  { id: 'lanterns', name: '6. Lanterns of New Chapters', idea: 'Glowing lanterns rise from a stack of books into the new year' },
];

const GOLD = '#ffd166', RED = '#ef476f', GREEN = '#06d6a0', BLUE = '#6ec1ea';
const COLORS = [GOLD, RED, GREEN, BLUE];

/** Fixed positions, so the server and the browser draw the same picture. */
const DOTS = Array.from({ length: 28 }, (_, i) => ({ x: (i * 137) % 600, y: (i * 71) % 200, r: 3 + ((i * 7) % 11), c: COLORS[i % 4], d: (i % 9) * 0.35 }));

const Name = ({ y = 122 }: { y?: number }) => (
  <text x="300" y={y} textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" fontSize="54" fill="#fff">
    ANY<tspan fill={BLUE}>FREE</tspan>BOOK
  </text>
);

const Greeting = ({ text, color, y = 176 }: { text: string; color: string; y?: number }) => (
  <text x="300" y={y} textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="17" fontWeight="600" letterSpacing="2" fill={color}>{text}</text>
);

const Star = ({ x, y, s, c, d }: { x: number; y: number; s: number; c: string; d: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path className="afb-twinkle" style={{ animationDelay: `${d}s` }} d="M0-10 2.6-2.6 10 0 2.6 2.6 0 10-2.6 2.6-10 0-2.6-2.6Z" fill={c} />
  </g>
);

function Lights({ greeting }: { greeting: string }) {
  return (
    <>
      <rect width="600" height="200" fill="#0b1226" />
      {DOTS.map((p, i) => <circle key={i} className="afb-twinkle" style={{ animationDelay: `${p.d}s` }} cx={p.x} cy={p.y} r={p.r} fill={p.c} opacity=".35" />)}
      <path d="M20 30Q90 72 160 40T300 40T440 40T580 30" fill="none" stroke="#5b6b91" strokeWidth="2" />
      {[[55, 47], [100, 54], [145, 45], [195, 33], [245, 52], [300, 40], [350, 28], [405, 50], [455, 44], [500, 52], [548, 42]].map(([x, y], i) => (
        <g key={i}>
          <rect x={x - 3} y={y} width="6" height="6" fill="#8c9bbd" />
          <ellipse className="afb-bulb" style={{ animationDelay: `${(i % 4) * 0.4}s`, color: COLORS[i % 4] }} cx={x} cy={y + 14} rx="6.5" ry="9" fill="currentColor" />
        </g>
      ))}
      <Name />
      <Greeting text={greeting} color={GOLD} />
    </>
  );
}

function Santa({ greeting }: { greeting: string }) {
  const books = [[150, RED], [128, GREEN], [106, GOLD], [84, BLUE], [60, RED], [38, GREEN]] as const;
  return (
    <>
      <rect width="600" height="200" fill="#0a1f3d" />
      <circle cx="540" cy="38" r="22" fill="#fdf3c8" /><circle cx="531" cy="32" r="20" fill="#0a1f3d" />
      <path d="M0 176Q150 152 300 172T600 166V200H0Z" fill="#e8f1fb" />
      {/* a tree made of stacked books */}
      <g transform="translate(40 170) scale(.55) translate(-76 -170)">
      {books.map(([w, c], i) => <rect key={i} x={76 - w / 3} y={156 - i * 17} width={(w * 2) / 3} height="14" rx="3" fill={c} />)}
      <Star x={76} y={56} s={1.5} c={GOLD} d={0} />
      </g>
      <Name y={120} />
      {/* the hat sits on the first letter */}
      <g className="afb-sway" style={{ transformOrigin: '142px 82px' }}>
        <path d="M124 80Q138 38 176 52Q160 58 162 80Z" fill="#d62839" />
        <rect x="119" y="76" width="49" height="11" rx="5.5" fill="#fff" />
        <circle cx="178" cy="54" r="8" fill="#fff" />
      </g>
      {DOTS.map((p, i) => <circle key={i} className="afb-snow" style={{ animationDelay: `${-p.d * 2}s`, animationDuration: `${6 + (i % 5)}s` }} cx={p.x} cy="-8" r={1 + (p.r % 3)} fill="#fff" opacity=".85" />)}
      <Greeting text={greeting} color="#fff" y={147} />
    </>
  );
}

function Ankara({ greeting }: { greeting: string }) {
  const burst = (x: number, y: number, c: string, d: number) => (
    <g transform={`translate(${x} ${y})`}>
      <g className="afb-burst" style={{ animationDelay: `${d}s` }} stroke={c} strokeWidth="3" strokeLinecap="round">
        {Array.from({ length: 10 }, (_, i) => <path key={i} d="M0-12V-28" transform={`rotate(${i * 36})`} />)}
      </g>
    </g>
  );
  return (
    <>
      <rect width="600" height="200" fill="#1a0f2e" />
      {burst(78, 70, GOLD, 0)}{burst(522, 62, GREEN, 0.9)}{burst(470, 150, RED, 1.7)}
      <path d="M0 8Q300 46 600 8" fill="none" stroke="#c9b8e8" strokeWidth="2" />
      {Array.from({ length: 15 }, (_, i) => {
        const x = 20 + i * 40, t = x / 600, y = 8 + 76 * t * (1 - t), c = ['#f77f00', '#06a77d', '#d62839', '#fcbf49'][i % 4];
        return (
          <g key={i} className="afb-sway" style={{ transformOrigin: `${x}px ${y}px`, animationDelay: `${(i % 5) * 0.2}s` }}>
            <path d={`M${x - 14} ${y}H${x + 14}L${x} ${y + 30}Z`} fill={c} />
            <circle cx={x} cy={y + 9} r="4" fill="#fff" opacity=".85" /><path d={`M${x - 8} ${y + 3}l8 14 8-14`} fill="none" stroke="#1a0f2e" strokeWidth="1.5" />
          </g>
        );
      })}
      <Name />
      {/* talking drum */}
      <g transform="translate(62 160)">
        <g className="afb-beat">
          <path d="M-24-24Q0-6-24 24H24Q0-6 24-24Z" fill="#a65d2e" />
          <ellipse cy="-24" rx="24" ry="7" fill="#f3d9a4" /><ellipse cy="24" rx="24" ry="7" fill="#f3d9a4" />
          <path d="M-20-22 -6 22M-6-20 8 22M8-20-14 22M20-22 6 22" stroke="#f3d9a4" strokeWidth="1.5" />
        </g>
      </g>
      <Greeting text={greeting} color="#fcbf49" />
    </>
  );
}

function Story({ greeting }: { greeting: string }) {
  return (
    <>
      <rect width="600" height="200" fill="#070d22" />
      {DOTS.map((p, i) => <circle key={i} className="afb-twinkle" style={{ animationDelay: `${p.d}s` }} cx={p.x} cy={p.y} r={1 + (p.r % 2)} fill="#fff" opacity=".8" />)}
      <ellipse cx="300" cy="52" rx="120" ry="34" fill={GOLD} opacity=".14" />
      {/* open book */}
      <g transform="translate(300 62)">
        <path d="M0 6Q-30-12-72-2V20Q-30 10 0 28Q30 10 72 20V-2Q30-12 0 6Z" fill="#fff" />
        <path d="M0 6V28" stroke={BLUE} strokeWidth="3" />
        <path d="M-60 6Q-34 0-12 12M12 12Q34 0 60 6" fill="none" stroke="#b8c6e0" strokeWidth="2" />
      </g>
      {[[300, 26], [262, 40], [340, 38], [226, 22], [378, 20], [288, 8], [322, 12]].map(([x, y], i) => (
        <g key={i} className="afb-rise" style={{ animationDelay: `${i * 0.45}s` }}><Star x={x} y={y + 14} s={i === 0 ? 1.4 : 0.8} c={COLORS[i % 4]} d={i * 0.3} /></g>
      ))}
      <Name y={142} />
      <Greeting text={greeting} color={BLUE} />
    </>
  );
}

function Fireside({ greeting }: { greeting: string }) {
  return (
    <>
      <rect width="600" height="200" fill="#2a1416" />
      <rect y="168" width="600" height="32" fill="#4a2a1f" />
      <rect y="18" width="600" height="9" rx="3" fill="#7a4a2b" />
      {/* stockings cut like bookmarks */}
      {[90, 170, 430, 510].map((x, i) => (
        <g key={x} className="afb-sway" style={{ transformOrigin: `${x}px 27px`, animationDelay: `${i * 0.3}s` }}>
          <rect x={x - 11} y="27" width="22" height="9" fill="#fff" />
          <path d={`M${x - 11} 36h22v34l-11-9-11 9Z`} fill={i % 2 ? '#2f9e6e' : '#d62839'} />
          <circle cx={x} cy="48" r="3.5" fill={GOLD} />
        </g>
      ))}
      {/* fireplace */}
      <g transform="translate(58 168)">
        <path d="M-38 0V-52Q0-76 38-52V0Z" fill="#8c4a34" /><path d="M-24 0V-34Q0-52 24-34V0Z" fill="#150a0a" />
        <path className="afb-flame" d="M-15 0Q-18-18-4-30Q-4-16 5-22Q18-10 14 0Z" fill="#ff8c42" />
        <path className="afb-flame" style={{ animationDelay: '.35s' }} d="M-8 0Q-8-10 1-18Q10-8 8 0Z" fill={GOLD} />
      </g>
      {/* cocoa */}
      <g transform="translate(536 148)">
        <rect x="-18" width="32" height="24" rx="5" fill="#f4f1ea" /><path d="M14 5q14 2 0 14" fill="none" stroke="#f4f1ea" strokeWidth="4" />
        {[-9, 3].map((x, i) => <path key={x} className="afb-rise" style={{ animationDelay: `${i}s` }} d={`M${x}-6q-7-9 0-17t0-17`} fill="none" stroke="#fff" strokeWidth="2" opacity=".6" />)}
      </g>
      <Name y={118} />
      <Greeting text={greeting} color={GOLD} y={154} />
    </>
  );
}

function Lanterns({ greeting }: { greeting: string }) {
  return (
    <>
      <rect width="600" height="200" fill="#101a45" />
      {DOTS.map((p, i) => <circle key={i} className="afb-twinkle" style={{ animationDelay: `${p.d}s` }} cx={p.x} cy={p.y} r="1.4" fill="#fff" />)}
      {[[52, 152, 1.05], [108, 62, 0.75], [168, 34, 0.55], [432, 36, 0.6], [496, 66, 0.85], [548, 154, 1.05], [300, 30, 0.7]].map(([x, y, k], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${k})`}>
          <g className="afb-float" style={{ animationDelay: `${i * 0.5}s` }}>
            <ellipse rx="26" ry="30" fill={GOLD} opacity=".16" />
            <path d="M-12-18H12L17 14H-17Z" fill={i % 2 ? '#ff9f5a' : GOLD} /><rect x="-9" y="14" width="18" height="5" fill="#b86b2b" />
          </g>
        </g>
      ))}
      {[[210, RED], [180, GREEN], [150, BLUE]].map(([w, c], i) => <rect key={i} x={300 - Number(w) / 2} y={188 - i * 11} width={w} height="9" rx="3" fill={String(c)} />)}
      <Name y={106} />
      <Greeting text={greeting} color={GOLD} y={142} />
    </>
  );
}

const ART = { lights: Lights, santa: Santa, ankara: Ankara, story: Story, fireside: Fireside, lanterns: Lanterns };

export function Doodle({ id, greeting = 'SEASON’S GREETINGS' }: { id: DoodleId; greeting?: string }) {
  const Art = ART[id];
  return (
    <svg viewBox="0 0 600 200" role="img" aria-label={`ANYFREEBOOK. ${greeting}`} className="block w-full h-auto rounded-2xl">
      <Art greeting={greeting} />
    </svg>
  );
}

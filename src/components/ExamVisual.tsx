import type { DiagramId, QuestionCodeBlock, QuestionTable } from '../types/exam';

interface ExamDiagramProps {
  diagramId: DiagramId;
  caption?: string;
}

export function ExamDiagram({ diagramId, caption }: ExamDiagramProps) {
  return (
    <figure className="my-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex justify-center overflow-x-auto">
        {diagramId === 'vii-spreadsheet-ui' && <SpreadsheetUiDiagram />}
        {diagramId === 'vii-scratch-ui' && <ScratchUiDiagram />}
        {diagramId === 'vii-scratch-loop' && <ScratchLoopDiagram />}
        {diagramId === 'vii-scratch-square' && <ScratchSquareDiagram />}
        {diagramId === 'viii-book-line-chart' && <BookLineChartDiagram />}
        {diagramId === 'viii-club-bar-chart' && <ClubBarChartDiagram />}
      </div>
      {caption && (
        <figcaption className="mt-2.5 text-center text-xs font-medium italic text-slate-600">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

function SpreadsheetUiDiagram() {
  return (
    <svg
      viewBox="0 0 640 310"
      className="w-full max-w-[540px] select-none"
      role="img"
      aria-label="Gambar 1. Antarmuka sebuah spreadsheet"
    >
      {/* Main window frame */}
      <rect x="65" y="10" width="490" height="275" rx="4" fill="#ffffff" stroke="#64748b" strokeWidth="1.5" />
      {/* Green ribbon bar */}
      <rect x="65" y="10" width="490" height="58" fill="#5b8061" />
      <text x="84" y="30" fill="#ffffff" fontSize="11" fontWeight="600">File</text>
      <text x="128" y="30" fill="#ffffff" fontSize="11" fontWeight="600">Home</text>
      <text x="180" y="30" fill="#ffffff" fontSize="11" fontWeight="600">Insert</text>
      <text x="232" y="30" fill="#ffffff" fontSize="11" fontWeight="600">Formulas</text>
      <text x="302" y="30" fill="#ffffff" fontSize="11" fontWeight="600">Data</text>
      <text x="352" y="30" fill="#ffffff" fontSize="11" fontWeight="600">View</text>
      {/* Toolbar boxes */}
      {[75, 118, 161, 204, 247, 290, 333].map((x) => (
        <rect key={x} x={x} y="40" width="34" height="18" rx="3" fill="#b4cbb7" />
      ))}

      {/* Name Box & Formula Bar row */}
      <rect x="65" y="68" width="490" height="28" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
      <rect x="74" y="72" width="76" height="20" rx="2" fill="#ffffff" stroke="#94a3b8" strokeWidth="1" />
      <text x="82" y="86" fill="#0f172a" fontSize="11" fontWeight="700" fontFamily="monospace">B3</text>
      <text x="166" y="86" fill="#475569" fontSize="12" fontStyle="italic" fontWeight="700">fx</text>
      <rect x="190" y="72" width="352" height="20" rx="2" fill="#ffffff" stroke="#94a3b8" strokeWidth="1" />
      <text x="198" y="86" fill="#0f172a" fontSize="11" fontFamily="monospace">85</text>

      {/* Column Headers */}
      <rect x="65" y="96" width="35" height="24" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
      {['A', 'B', 'C', 'D', 'E'].map((col, idx) => (
        <g key={col}>
          <rect
            x={100 + idx * 91}
            y="96"
            width="91"
            height="24"
            fill="#e2e8f0"
            stroke="#94a3b8"
            strokeWidth="1"
          />
          <text x={145 + idx * 91} y="112" textAnchor="middle" fill="#1e293b" fontSize="11" fontWeight="600">
            {col}
          </text>
        </g>
      ))}

      {/* Grid Rows 1-6 */}
      {[1, 2, 3, 4, 5, 6].map((row, rIdx) => {
        const y = 120 + rIdx * 23;
        return (
          <g key={row}>
            <rect x="65" y={y} width="35" height="23" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
            <text x="82" y={y + 15} textAnchor="middle" fill="#334155" fontSize="11">
              {row}
            </text>
            {[0, 1, 2, 3, 4].map((cIdx) => (
              <rect
                key={cIdx}
                x={100 + cIdx * 91}
                y={y}
                width="91"
                height="23"
                fill="#ffffff"
                stroke="#cbd5e1"
                strokeWidth="1"
              />
            ))}
          </g>
        );
      })}

      {/* Sample cell contents */}
      <text x="108" y="136" fill="#0f172a" fontSize="11" fontWeight="700">Nama</text>
      <text x="199" y="136" fill="#0f172a" fontSize="11" fontWeight="700">Nilai</text>
      <text x="290" y="136" fill="#0f172a" fontSize="11" fontWeight="700">Kelas</text>

      <text x="108" y="159" fill="#0f172a" fontSize="11">Andi</text>
      <text x="275" y="159" textAnchor="end" fill="#0f172a" fontSize="11">90</text>
      <text x="290" y="159" fill="#0f172a" fontSize="11">7A</text>

      <text x="108" y="182" fill="#0f172a" fontSize="11">Budi</text>
      <text x="275" y="182" textAnchor="end" fill="#0f172a" fontSize="11">85</text>
      <text x="290" y="182" fill="#0f172a" fontSize="11">7A</text>

      <text x="108" y="205" fill="#0f172a" fontSize="11">Citra</text>
      <text x="275" y="205" textAnchor="end" fill="#0f172a" fontSize="11">78</text>
      <text x="290" y="205" fill="#0f172a" fontSize="11">7B</text>

      {/* Active Cell highlight on B3 */}
      <rect x="191" y="166" width="91" height="23" fill="none" stroke="#15803d" strokeWidth="2.5" />

      {/* Sheet tabs footer */}
      <rect x="65" y="258" width="490" height="27" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1" />
      <rect x="78" y="262" width="58" height="21" fill="#ffffff" stroke="#15803d" strokeWidth="1.5" />
      <text x="107" y="276" textAnchor="middle" fill="#15803d" fontSize="11" fontWeight="600">Sheet1</text>
      <text x="160" y="276" textAnchor="middle" fill="#475569" fontSize="11">Nilai</text>
      <text x="195" y="276" textAnchor="middle" fill="#475569" fontSize="13" fontWeight="700">+</text>

      {/* Callout Markers */}
      {/* (1) Name Box */}
      <line x1="42" y1="82" x2="74" y2="82" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="74" cy="82" r="2.5" fill="#991b1b" />
      <circle cx="30" cy="82" r="11" fill="#991b1b" />
      <text x="30" y="86" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">1</text>

      {/* (2) Formula Bar */}
      <line x1="542" y1="82" x2="585" y2="82" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="542" cy="82" r="2.5" fill="#991b1b" />
      <circle cx="597" cy="82" r="11" fill="#991b1b" />
      <text x="597" y="86" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">2</text>

      {/* (3) Column Header */}
      <line x1="520" y1="108" x2="585" y2="108" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="520" cy="108" r="2.5" fill="#991b1b" />
      <circle cx="597" cy="108" r="11" fill="#991b1b" />
      <text x="597" y="112" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">3</text>

      {/* (4) Row Header */}
      <line x1="42" y1="224" x2="72" y2="224" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="72" cy="224" r="2.5" fill="#991b1b" />
      <circle cx="30" cy="224" r="11" fill="#991b1b" />
      <text x="30" y="228" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">4</text>

      {/* (5) Active Cell */}
      <line x1="185" y1="196" x2="195" y2="188" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="176" cy="204" r="11" fill="#991b1b" />
      <text x="176" y="208" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">5</text>

      {/* (6) Sheet Tab */}
      <line x1="42" y1="274" x2="78" y2="274" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="78" cy="274" r="2.5" fill="#991b1b" />
      <circle cx="30" cy="274" r="11" fill="#991b1b" />
      <text x="30" y="278" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">6</text>
    </svg>
  );
}

function ScratchUiDiagram() {
  const categories = [
    { name: 'Motion', color: '#4C97FF' },
    { name: 'Looks', color: '#9966FF' },
    { name: 'Sound', color: '#CF63CF' },
    { name: 'Events', color: '#FFBF00' },
    { name: 'Control', color: '#FFAB19' },
    { name: 'Sensing', color: '#5CB1D6' },
    { name: 'Operators', color: '#59C059' },
    { name: 'Variables', color: '#FF8C1A' },
  ];

  return (
    <svg
      viewBox="0 0 640 310"
      className="w-full max-w-[540px] select-none"
      role="img"
      aria-label="Gambar 4. Antarmuka editor Scratch"
    >
      {/* Outer window */}
      <rect x="65" y="10" width="490" height="255" fill="#f8fafc" stroke="#64748b" strokeWidth="1.5" />
      {/* Purple Top Bar */}
      <rect x="65" y="10" width="490" height="28" fill="#7c5dfa" />
      <text x="80" y="28" fill="#ffffff" fontSize="11" fontWeight="600">File</text>
      <text x="115" y="28" fill="#ffffff" fontSize="11" fontWeight="600">Edit</text>
      <text x="152" y="28" fill="#ffffff" fontSize="11" fontWeight="600">Tutorials</text>

      {/* (1) Block Palette Left Sidebar */}
      <rect x="65" y="38" width="96" height="227" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
      {categories.map((cat, idx) => (
        <g key={cat.name}>
          <circle cx="82" cy={56 + idx * 24} r="7" fill={cat.color} />
          <text x="95" y={60 + idx * 24} fill="#334155" fontSize="10" fontWeight="500">
            {cat.name}
          </text>
        </g>
      ))}

      {/* (2) Code Area Center */}
      <rect x="161" y="38" width="215" height="227" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
      <rect x="176" y="58" width="142" height="26" rx="4" fill="#ffbf00" />
      <text x="184" y="75" fill="#ffffff" fontSize="10" fontWeight="700">when green flag clicked</text>
      <rect x="176" y="86" width="104" height="26" rx="4" fill="#4c97ff" />
      <text x="184" y="103" fill="#ffffff" fontSize="10" fontWeight="700">move 10 steps</text>
      <rect x="176" y="114" width="142" height="26" rx="4" fill="#9966ff" />
      <text x="184" y="131" fill="#ffffff" fontSize="10" fontWeight="700">say Halo! for 2 seconds</text>

      {/* (3) Stage Right Top */}
      <rect x="382" y="44" width="166" height="128" fill="#ffffff" stroke="#64748b" strokeWidth="1" />
      <circle cx="445" cy="96" r="18" fill="#f59e0b" stroke="#0f172a" strokeWidth="1" />
      <polygon points="498,94 484,120 512,120" fill="#3b82f6" />

      {/* (4) Sprite List Right Bottom */}
      <rect x="382" y="182" width="166" height="75" fill="#ffffff" stroke="#64748b" strokeWidth="1" />
      <rect x="394" y="192" width="44" height="54" fill="#ffffff" stroke="#9966ff" strokeWidth="2" />
      <circle cx="416" cy="219" r="12" fill="#f59e0b" stroke="#0f172a" strokeWidth="1" />
      <rect x="454" y="192" width="44" height="54" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
      <polygon points="476,204 464,234 488,234" fill="#3b82f6" />

      {/* Callout Markers */}
      {/* (1) */}
      <line x1="42" y1="168" x2="65" y2="168" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="30" cy="168" r="11" fill="#991b1b" />
      <text x="30" y="172" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">1</text>

      {/* (2) */}
      <line x1="268" y1="265" x2="268" y2="282" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="268" cy="293" r="11" fill="#991b1b" />
      <text x="268" y="297" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">2</text>

      {/* (3) */}
      <line x1="548" y1="68" x2="572" y2="68" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="584" cy="68" r="11" fill="#991b1b" />
      <text x="584" y="72" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">3</text>

      {/* (4) */}
      <line x1="548" y1="220" x2="572" y2="220" stroke="#991b1b" strokeWidth="1.5" />
      <circle cx="584" cy="220" r="11" fill="#991b1b" />
      <text x="584" y="224" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">4</text>
    </svg>
  );
}

function ScratchLoopDiagram() {
  return (
    <svg
      viewBox="0 0 280 200"
      className="w-full max-w-[240px] select-none"
      role="img"
      aria-label="Gambar 5. Skrip Scratch"
    >
      {/* when green flag clicked */}
      <path d="M 20 22 Q 55 8 100 22 L 240 22 L 240 50 L 20 50 Z" fill="#ffbf00" stroke="#d97706" strokeWidth="1" />
      <text x="32" y="40" fill="#ffffff" fontSize="12" fontWeight="700">when green flag clicked</text>

      {/* set skor to 0 */}
      <rect x="20" y="51" width="150" height="28" rx="4" fill="#ff8c1a" stroke="#c2410c" strokeWidth="1" />
      <text x="32" y="69" fill="#ffffff" fontSize="12" fontWeight="700">set skor to 0</text>

      {/* repeat 3 C-block */}
      <path
        d="M 20 80 L 140 80 L 140 108 L 42 108 L 42 138 L 140 138 L 140 154 L 20 154 Z"
        fill="#ffab19"
        stroke="#c2410c"
        strokeWidth="1"
      />
      <text x="32" y="98" fill="#ffffff" fontSize="12" fontWeight="700">repeat 3</text>

      {/* change skor by 2 */}
      <rect x="44" y="109" width="160" height="28" rx="4" fill="#ff8c1a" stroke="#c2410c" strokeWidth="1" />
      <text x="56" y="127" fill="#ffffff" fontSize="12" fontWeight="700">change skor by 2</text>

      {/* say skor for 2 seconds */}
      <rect x="20" y="155" width="215" height="30" rx="4" fill="#9966ff" stroke="#6d28d9" strokeWidth="1" />
      <text x="32" y="174" fill="#ffffff" fontSize="12" fontWeight="700">say skor for 2 seconds</text>
    </svg>
  );
}

function ScratchSquareDiagram() {
  return (
    <svg
      viewBox="0 0 280 205"
      className="w-full max-w-[240px] select-none"
      role="img"
      aria-label="Gambar 6. Skrip Scratch"
    >
      {/* when green flag clicked */}
      <path d="M 20 22 Q 55 8 100 22 L 240 22 L 240 50 L 20 50 Z" fill="#ffbf00" stroke="#d97706" strokeWidth="1" />
      <text x="32" y="40" fill="#ffffff" fontSize="12" fontWeight="700">when green flag clicked</text>

      {/* pen down */}
      <rect x="20" y="51" width="125" height="28" rx="4" fill="#0f9d76" stroke="#047857" strokeWidth="1" />
      <text x="32" y="69" fill="#ffffff" fontSize="12" fontWeight="700">pen down</text>

      {/* repeat 4 C-block */}
      <path
        d="M 20 80 L 140 80 L 140 108 L 42 108 L 42 166 L 140 166 L 140 184 L 20 184 Z"
        fill="#ffab19"
        stroke="#c2410c"
        strokeWidth="1"
      />
      <text x="32" y="98" fill="#ffffff" fontSize="12" fontWeight="700">repeat 4</text>

      {/* move 10 steps */}
      <rect x="44" y="109" width="150" height="27" rx="4" fill="#4c97ff" stroke="#2563eb" strokeWidth="1" />
      <text x="56" y="127" fill="#ffffff" fontSize="12" fontWeight="700">move 10 steps</text>

      {/* turn right 90 degrees */}
      <rect x="44" y="138" width="185" height="27" rx="4" fill="#4c97ff" stroke="#2563eb" strokeWidth="1" />
      <text x="56" y="156" fill="#ffffff" fontSize="12" fontWeight="700">turn right 90 degrees</text>
    </svg>
  );
}

function BookLineChartDiagram() {
  const points = [
    { label: 'Juli', val: 80, x: 90 },
    { label: 'Agustus', val: 95, x: 185 },
    { label: 'September', val: 130, x: 280 },
    { label: 'Oktober', val: 110, x: 375 },
    { label: 'November', val: 150, x: 470 },
  ];
  // Y range 60..165 mapped to 200..40
  const mapY = (v: number) => 200 - ((v - 60) / 105) * 160;
  const polylinePoints = points.map((p) => `${p.x},${mapY(p.val)}`).join(' ');

  return (
    <svg
      viewBox="0 0 540 250"
      className="w-full max-w-[490px] select-none"
      role="img"
      aria-label="Gambar 1. Grafik jumlah buku yang dipinjam"
    >
      <text x="280" y="20" textAnchor="middle" fill="#0f172a" fontSize="12" fontWeight="700">
        Jumlah Buku yang Dipinjam di Perpustakaan Sekolah
      </text>

      {/* Grid lines */}
      {[60, 80, 100, 120, 140, 160].map((tick) => {
        const y = mapY(tick);
        return (
          <g key={tick}>
            <line x1="65" y1={y} x2="500" y2={y} stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3,3" />
            <text x="56" y={y + 4} textAnchor="end" fill="#475569" fontSize="10">
              {tick}
            </text>
          </g>
        );
      })}

      {/* Axes */}
      <line x1="65" y1="35" x2="65" y2="205" stroke="#475569" strokeWidth="1.2" />
      <line x1="65" y1="205" x2="500" y2="205" stroke="#475569" strokeWidth="1.2" />

      {/* Y-axis label */}
      <text
        x="22"
        y="120"
        textAnchor="middle"
        fill="#334155"
        fontSize="11"
        transform="rotate(-90 22 120)"
      >
        Jumlah Buku
      </text>

      {/* Line & points */}
      <polyline fill="none" stroke="#1d4ed8" strokeWidth="2.5" points={polylinePoints} />
      {points.map((p) => {
        const py = mapY(p.val);
        return (
          <g key={p.label}>
            <circle cx={p.x} cy={py} r="4" fill="#1d4ed8" />
            <text x={p.x} y={py - 10} textAnchor="middle" fill="#0f172a" fontSize="10" fontWeight="700">
              {p.val}
            </text>
            <text x={p.x} y="222" textAnchor="middle" fill="#334155" fontSize="10.5">
              {p.label}
            </text>
          </g>
        );
      })}

      <text x="280" y="242" textAnchor="middle" fill="#334155" fontSize="11">
        Bulan
      </text>
    </svg>
  );
}

function ClubBarChartDiagram() {
  const bars = [
    { label: 'Scouts', val: 40, x: 92 },
    { label: 'Futsal', val: 30, x: 174 },
    { label: 'Recitation', val: 25, x: 256 },
    { label: 'Flag Team', val: 20, x: 338 },
    { label: 'IT Club', val: 15, x: 420 },
  ];
  const mapY = (v: number) => 205 - (v / 45) * 165;

  return (
    <svg
      viewBox="0 0 540 250"
      className="w-full max-w-[490px] select-none"
      role="img"
      aria-label="Figure 2. Participants in each extracurricular activity"
    >
      <text x="280" y="20" textAnchor="middle" fill="#0f172a" fontSize="12" fontWeight="700">
        Number of Participants in Each Extracurricular Activity
      </text>

      {[0, 10, 20, 30, 40].map((tick) => {
        const y = mapY(tick);
        return (
          <g key={tick}>
            <line x1="65" y1={y} x2="500" y2={y} stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3,3" />
            <text x="56" y={y + 4} textAnchor="end" fill="#475569" fontSize="10">
              {tick}
            </text>
          </g>
        );
      })}

      <line x1="65" y1="35" x2="65" y2="205" stroke="#475569" strokeWidth="1.2" />
      <line x1="65" y1="205" x2="500" y2="205" stroke="#475569" strokeWidth="1.2" />

      <text
        x="22"
        y="120"
        textAnchor="middle"
        fill="#334155"
        fontSize="11"
        transform="rotate(-90 22 120)"
      >
        Number of students
      </text>

      {bars.map((b) => {
        const top = mapY(b.val);
        const h = 205 - top;
        return (
          <g key={b.label}>
            <rect x={b.x} y={top} width="46" height={h} fill="#1e40af" rx="2" />
            <text x={b.x + 23} y={top - 6} textAnchor="middle" fill="#0f172a" fontSize="10.5" fontWeight="700">
              {b.val}
            </text>
            <text x={b.x + 23} y="222" textAnchor="middle" fill="#334155" fontSize="10.5">
              {b.label}
            </text>
          </g>
        );
      })}

      <text x="280" y="242" textAnchor="middle" fill="#334155" fontSize="11">
        Extracurricular activity
      </text>
    </svg>
  );
}

export function QuestionTableView({ table }: { table: QuestionTable }) {
  return (
    <div className="my-3 overflow-x-auto rounded-lg border border-slate-200 bg-white">
      {table.title && (
        <div className="border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700">
          {table.title}
        </div>
      )}
      <table className="w-full border-collapse text-left text-xs sm:text-sm">
        <thead>
          <tr className="bg-slate-100/80 text-slate-800">
            {table.headers.map((header, idx) => (
              <th
                key={idx}
                className="border-b border-r border-slate-200 px-3 py-2 font-semibold last:border-r-0"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rIdx) => (
            <tr key={rIdx} className="even:bg-slate-50/50">
              {row.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  className="border-b border-r border-slate-200 px-3 py-2 tabular-nums text-slate-700 last:border-r-0"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function QuestionCodeView({ codeBlock }: { codeBlock: QuestionCodeBlock }) {
  return (
    <div className="my-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-900 text-slate-100">
      {(codeBlock.title || codeBlock.language) && (
        <div className="flex items-center justify-between border-b border-slate-700/80 bg-slate-800 px-3.5 py-2 text-xs text-slate-300">
          <span className="font-medium">{codeBlock.title ?? 'Program Code'}</span>
          {codeBlock.language && <span className="font-mono text-slate-400">{codeBlock.language}</span>}
        </div>
      )}
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed sm:text-[13px]">
        <code>{codeBlock.code}</code>
      </pre>
    </div>
  );
}

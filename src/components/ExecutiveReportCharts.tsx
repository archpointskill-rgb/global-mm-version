import type {
  BrainDominanceProfile,
  ChakraData,
  IaceqScores,
  LeadershipBreakdown,
  LearnerPatternProfile,
  VakLearningProfile,
} from '../types/ekasa';

export function IacesRadarChart({ iaceq }: { iaceq: IaceqScores }) {
  const cx = 130;
  const cy = 115;
  const maxR = 78;
  const minVal = 40;
  const scale = (v: number) => ((Math.max(minVal, Math.min(100, v)) - minVal) / (100 - minVal)) * maxR;

  const rTop = scale(iaceq.iq);
  const rRight = scale(iaceq.aq);
  const rBottom = scale(iaceq.cq);
  const rLeft = scale(iaceq.eq);

  const rings = [0.25, 0.5, 0.75, 1].map((f) => {
    const r = maxR * f;
    return `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;
  });

  const dataPoly = `${cx},${cy - rTop} ${cx + rRight},${cy} ${cx},${cy + rBottom} ${cx - rLeft},${cy}`;

  return (
    <svg
      viewBox="0 0 260 230"
      className="w-full max-w-[260px] mx-auto"
      role="img"
      aria-label={`IACES Strength radar: IS ${iaceq.iq}, AS ${iaceq.aq}, CS ${iaceq.cq}, ES ${iaceq.eq}`}
    >
      {rings.map((pts, idx) => (
        <polygon
          key={idx}
          points={pts}
          fill={idx === rings.length - 1 ? '#f8fafc' : 'none'}
          stroke="#cbd5e1"
          strokeWidth={idx === rings.length - 1 ? '1.2' : '0.8'}
          strokeDasharray={idx < rings.length - 1 ? '3,3' : undefined}
        />
      ))}
      <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} stroke="#cbd5e1" strokeWidth="0.9" />
      <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} stroke="#cbd5e1" strokeWidth="0.9" />

      <polygon
        points={dataPoly}
        fill="rgba(30, 58, 95, 0.18)"
        stroke="#1e3a5f"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      <circle cx={cx} cy={cy - rTop} r="4.5" fill="#1e3a5f" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx={cx + rRight} cy={cy} r="4.5" fill="#b45309" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx={cx} cy={cy + rBottom} r="4.5" fill="#0f766e" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx={cx - rLeft} cy={cy} r="4.5" fill="#475569" stroke="#ffffff" strokeWidth="1.5" />

      <text x={cx} y={cy - maxR - 18} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1e3a5f">
        IS {iaceq.iq}
      </text>
      <text x={cx} y={cy - maxR - 6} textAnchor="middle" fontSize="9.5" fill="#64748b">
        Intellectual
      </text>

      <text x={cx + maxR + 10} y={cy - 2} textAnchor="start" fontSize="11" fontWeight="700" fill="#b45309">
        AS {iaceq.aq}
      </text>
      <text x={cx + maxR + 10} y={cy + 10} textAnchor="start" fontSize="9.5" fill="#64748b">
        Adversity
      </text>

      <text x={cx} y={cy + maxR + 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f766e">
        CS {iaceq.cq}
      </text>
      <text x={cx} y={cy + maxR + 28} textAnchor="middle" fontSize="9.5" fill="#64748b">
        Creative
      </text>

      <text x={cx - maxR - 10} y={cy - 2} textAnchor="end" fontSize="11" fontWeight="700" fill="#334155">
        ES {iaceq.eq}
      </text>
      <text x={cx - maxR - 10} y={cy + 10} textAnchor="end" fontSize="9.5" fill="#64748b">
        Emotional
      </text>
    </svg>
  );
}

export function LeadershipBarChart({ leadership }: { leadership: LeadershipBreakdown }) {
  const rows = [
    { label: 'Relationship-Oriented', pct: leadership.relationshipOriented, color: '#0f766e' },
    { label: 'Concept-Driven', pct: leadership.conceptDriven, color: '#1e3a5f' },
    { label: 'Task-Oriented', pct: leadership.taskOriented, color: '#b45309' },
    { label: 'Object-Driven', pct: leadership.objectDriven, color: '#475569' },
  ].sort((a, b) => b.pct - a.pct);

  const maxPct = Math.max(40, ...rows.map((r) => r.pct));

  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.label} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-800">{r.label}</span>
            <span className="font-bold font-mono tabular-nums text-slate-900">{r.pct}%</span>
          </div>
          <svg viewBox="0 0 100 3.2" preserveAspectRatio="none" className="w-full h-2.5 rounded-full overflow-hidden bg-slate-100">
            <rect
              x="0"
              y="0"
              width={Math.max(4, (r.pct / maxPct) * 100)}
              height="3.2"
              rx="1.6"
              fill={r.color}
            />
          </svg>
        </div>
      ))}
    </div>
  );
}

export function BrainQuadrantsChart({ brain }: { brain: BrainDominanceProfile }) {
  const q = brain.quadrants;
  const cells = [
    { title: 'Upper Left', sub: 'Analytical · IS', pct: q.analyticalLeft, bg: '#eef2f7', border: '#1e3a5f', text: '#1e3a5f' },
    { title: 'Upper Right', sub: 'Conceptual · CS', pct: q.conceptualRight, bg: '#f0fdfa', border: '#0f766e', text: '#0f766e' },
    { title: 'Lower Left', sub: 'Sequential · AS', pct: q.sequentialLeft, bg: '#fef3c7', border: '#b45309', text: '#92400e' },
    { title: 'Lower Right', sub: 'Relational · ES', pct: q.relationalRight, bg: '#f1f5f9', border: '#475569', text: '#334155' },
  ];

  const maxQ = Math.max(q.analyticalLeft, q.conceptualRight, q.sequentialLeft, q.relationalRight);

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
          <span className="text-[#1e3a5f]">Left Brain {brain.leftBrainPct}%</span>
          <span className="text-slate-500 text-[11px] font-medium">{brain.dominantHemisphere}</span>
          <span className="text-teal-800">Right Brain {brain.rightBrainPct}%</span>
        </div>
        <svg viewBox="0 0 100 5" preserveAspectRatio="none" className="w-full h-3.5 rounded-full overflow-hidden bg-slate-200">
          <rect x="0" y="0" width={brain.leftBrainPct} height="5" fill="#1e3a5f" />
          <rect x={brain.leftBrainPct} y="0" width={brain.rightBrainPct} height="5" fill="#0f766e" />
        </svg>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {cells.map((c) => {
          const isLead = c.pct === maxQ;
          return (
            <div
              key={c.title}
              style={{
                backgroundColor: c.bg,
                borderColor: isLead ? c.border : '#cbd5e1',
              }}
              className={`rounded-md p-3 border ${isLead ? 'border-2' : 'border'}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-700">{c.title}</span>
                {isLead && (
                  <span
                    style={{ color: c.text }}
                    className="text-[10px] font-bold uppercase tracking-wider"
                  >
                    Lead
                  </span>
                )}
              </div>
              <div className="text-xl font-bold tabular-nums mt-0.5" style={{ color: c.text }}>
                {c.pct}%
              </div>
              <div className="text-[11px] text-slate-600">{c.sub}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function VakTriBarChart({ vak }: { vak: VakLearningProfile }) {
  const items = [
    { key: 'Visual', pct: vak.visualPct, color: '#1e3a5f' },
    { key: 'Auditory', pct: vak.auditoryPct, color: '#0f766e' },
    { key: 'Kinesthetic', pct: vak.kinestheticPct, color: '#b45309' },
  ];

  return (
    <div className="space-y-3">
      <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="w-full h-4 rounded-full overflow-hidden bg-slate-100">
        <rect x="0" y="0" width={vak.visualPct} height="6" fill="#1e3a5f" />
        <rect x={vak.visualPct} y="0" width={vak.auditoryPct} height="6" fill="#0f766e" />
        <rect x={vak.visualPct + vak.auditoryPct} y="0" width={vak.kinestheticPct} height="6" fill="#b45309" />
      </svg>

      <div className="grid grid-cols-3 gap-2.5">
        {items.map((item) => {
          const isPrimary = vak.primaryModality === item.key;
          return (
            <div
              key={item.key}
              className={`p-3 rounded-md border ${
                isPrimary ? 'bg-slate-50 border-[#1e3a5f]/60' : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                <span className="text-[11px] font-semibold text-slate-700">{item.key}</span>
              </div>
              <div className="text-[20px] font-bold text-slate-900 mt-1 tabular-nums">{item.pct}%</div>
              <div className="text-[10px] text-slate-500">
                {isPrimary ? 'Primary Mode' : vak.secondaryModality === item.key ? 'Secondary Mode' : 'Active Channel'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LearnerPatternChart({ learner }: { learner: LearnerPatternProfile }) {
  const items = [
    { label: 'Cognitive Learner', pct: learner.scores.cognitive, color: '#1e3a5f' },
    { label: 'Affective Learner', pct: learner.scores.affective, color: '#0f766e' },
    { label: 'Reflective Learner', pct: learner.scores.reflective, color: '#475569' },
    { label: 'Integrative Learner', pct: learner.scores.integrative, color: '#b45309' },
  ].sort((a, b) => b.pct - a.pct);

  const maxScore = Math.max(35, ...items.map((i) => i.pct));

  return (
    <div className="space-y-2">
      {items.map((item) => {
        const isPrimary = item.label === learner.primaryPattern;
        return (
          <div key={item.label} className="grid grid-cols-12 items-center gap-2 text-xs">
            <div className={`col-span-5 truncate ${isPrimary ? 'font-bold text-slate-900' : 'text-slate-700'}`}>
              {item.label}
              {isPrimary ? ' ★' : ''}
            </div>
            <div className="col-span-5">
              <svg viewBox="0 0 100 3" preserveAspectRatio="none" className="w-full h-2.5 rounded-full overflow-hidden bg-slate-100">
                <rect
                  x="0"
                  y="0"
                  width={Math.max(4, (item.pct / maxScore) * 100)}
                  height="3"
                  rx="1.5"
                  fill={item.color}
                />
              </svg>
            </div>
            <div className="col-span-2 text-right font-mono font-bold tabular-nums text-slate-900">
              {item.pct}%
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ChakraEnergyChart({ centers }: { centers: NonNullable<ChakraData['centers']> }) {
  return (
    <div className="space-y-2">
      {centers.map((c) => {
        const color =
          c.state === 'Balanced'
            ? '#0f766e'
            : c.state === 'Overactive'
              ? '#b45309'
              : '#1e3a5f';
        return (
          <div key={c.name} className="grid grid-cols-12 items-center gap-2 text-xs">
            <div className="col-span-4 font-medium text-slate-800 truncate">{c.name}</div>
            <div className="col-span-5">
              <svg viewBox="0 0 100 3" preserveAspectRatio="none" className="w-full h-2.5 rounded-full overflow-hidden bg-slate-100">
                <rect x="0" y="0" width={Math.max(4, Math.min(100, c.balanceScore))} height="3" rx="1.5" fill={color} />
              </svg>
            </div>
            <div className="col-span-3 flex items-center justify-end gap-2 tabular-nums">
              <span className="font-mono font-bold text-slate-900">{c.balanceScore}</span>
              <span className="text-[11px] font-medium" style={{ color }}>
                {c.state}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

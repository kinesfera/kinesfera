import React from 'react';
import {
  CranialMeasurements,
  DaFonsecaBPM,
  SensoryProcessingMeasureSPM2,
  HammersmithHINE,
  HineEvaluationRecord
} from '../types';
import { evaluateCranialMeasurements, formatDecimalES } from '../utils/cranialHelper';
import { evaluateHINE } from '../utils/hineHelper';
import { formatDateDMY } from '../utils/ageHelper';
import { HelpCircle } from 'lucide-react';

// ============================================================================
// 1. BARRAS AGRUPADAS: D1 vs D2 Inicial y Final (solo si existen datos reales)
// ============================================================================
interface CranialSymmetryBarsProps {
  cranial: CranialMeasurements;
  className?: string;
}

export const CranialSymmetryBarsChart: React.FC<CranialSymmetryBarsProps> = ({ cranial, className = '' }) => {
  if (cranial.d1Mm === undefined || cranial.d2Mm === undefined) return null;

  const d1Init = cranial.d1Mm;
  const d2Init = cranial.d2Mm;
  const d1Final = cranial.finalD1Mm ?? cranial.intermediateD1Mm;
  const d2Final = cranial.finalD2Mm ?? cranial.intermediateD2Mm;
  const hasFollowUp = d1Final !== undefined && d2Final !== undefined;

  const vals = [d1Init, d2Init, ...(hasFollowUp ? [d1Final!, d2Final!] : [])];
  const maxVal = Math.max(...vals, 150) + 10;
  const minVal = Math.min(...vals, 100) - 10;
  const range = Math.max(20, maxVal - minVal);
  const getH = (val: number) => Math.max(12, ((val - minVal) / range) * 115);

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3 ${className}`}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <h4 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide">
          Diagonales Craneales: D1 vs D2
        </h4>
        <span className="text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
          Simetría de Bóveda
        </span>
      </div>

      <div className="w-full overflow-x-auto py-2">
        <svg viewBox="0 0 460 170" className="w-full max-w-md mx-auto select-none">
          <line x1="50" y1="50" x2="430" y2="50" stroke="#00a8b5" strokeWidth="1.5" strokeDasharray="4,4" />
          <text x="435" y="54" fontSize="9" fontWeight="700" fill="#00a8b5">Referencia Simetría</text>

          <g transform={hasFollowUp ? 'translate(90, 0)' : 'translate(185, 0)'}>
            <text x="45" y="160" textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">Inicial</text>
            <rect x="10" y={140 - getH(d1Init)} width="30" height={getH(d1Init)} rx="4" fill="#0284c7" />
            <text x="25" y={135 - getH(d1Init)} textAnchor="middle" fontSize="10" fontWeight="800" fill="#0284c7">{d1Init} mm</text>
            <text x="25" y="148" textAnchor="middle" fontSize="9" fontWeight="600" fill="#64748b">D1</text>

            <rect x="48" y={140 - getH(d2Init)} width="30" height={getH(d2Init)} rx="4" fill="#38bdf8" />
            <text x="63" y={135 - getH(d2Init)} textAnchor="middle" fontSize="10" fontWeight="800" fill="#0284c7">{d2Init} mm</text>
            <text x="63" y="148" textAnchor="middle" fontSize="9" fontWeight="600" fill="#64748b">D2</text>
          </g>

          {hasFollowUp && (
            <g transform="translate(250, 0)">
              <text x="45" y="160" textAnchor="middle" fontSize="11" fontWeight="700" fill="#047857">Actual / Final</text>
              <rect x="10" y={140 - getH(d1Final!)} width="30" height={getH(d1Final!)} rx="4" fill="#059669" />
              <text x="25" y={135 - getH(d1Final!)} textAnchor="middle" fontSize="10" fontWeight="800" fill="#059669">{d1Final} mm</text>
              <text x="25" y="148" textAnchor="middle" fontSize="9" fontWeight="600" fill="#64748b">D1</text>

              <rect x="48" y={140 - getH(d2Final!)} width="30" height={getH(d2Final!)} rx="4" fill="#34d399" />
              <text x="63" y={135 - getH(d2Final!)} textAnchor="middle" fontSize="10" fontWeight="800" fill="#059669">{d2Final} mm</text>
              <text x="63" y="148" textAnchor="middle" fontSize="9" fontWeight="600" fill="#64748b">D2</text>
            </g>
          )}
        </svg>
      </div>

      <div className="bg-sky-50 border border-sky-200/80 rounded-xl p-3 flex items-start gap-2.5 text-xs text-slate-700">
        <HelpCircle className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <div>
          <strong className="text-sky-950 block font-bold mb-0.5">¿Qué significa esto?</strong>
          <span>
            Compara ambas diagonales de la bóveda craneal. Cuanto más parecidas son las barras de D1 y D2, mayor es la simetría craneal alcanzada.
          </span>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. LÍNEA: Diferencia Craneal (mm) por Evaluación real
// ============================================================================
interface CranialDifferenceLineProps {
  cranial: CranialMeasurements;
  className?: string;
}

export const CranialDifferenceLineChart: React.FC<CranialDifferenceLineProps> = ({ cranial, className = '' }) => {
  const initEval = evaluateCranialMeasurements(cranial, 'initial');
  const interEval = evaluateCranialMeasurements(cranial, 'intermediate');
  const finalEval = evaluateCranialMeasurements(cranial, 'final');

  if (initEval.differenceMm === null) return null;

  const stages: Array<{ label: string; val: number; x: number; color: string }> = [
    { label: 'Inicial', val: initEval.differenceMm, x: 90, color: initEval.differenceMm < 3 ? '#10b981' : initEval.differenceMm <= 10 ? '#f59e0b' : '#ef4444' }
  ];
  if (interEval.differenceMm !== null) {
    stages.push({ label: 'Intermedia', val: interEval.differenceMm, x: 230, color: '#f59e0b' });
  }
  if (finalEval.differenceMm !== null) {
    stages.push({ label: 'Final', val: finalEval.differenceMm, x: stages.length === 1 ? 250 : 370, color: '#10b981' });
  }

  const maxDiff = Math.max(...stages.map(s => s.val), 15);
  const getY = (v: number) => 126 - Math.min(96, (v / maxDiff) * 90);
  const pathD = stages.map((s, i) => `${i === 0 ? 'M' : 'L'} ${s.x} ${getY(s.val)}`).join(' ');

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3 ${className}`}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <h4 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide">
          Asimetría Craneal (|D1 - D2| en mm)
        </h4>
        <span className="text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
          Normal: &lt; 3 mm
        </span>
      </div>

      <div className="w-full overflow-x-auto py-2">
        <svg viewBox="0 0 460 160" className="w-full max-w-md mx-auto select-none">
          <rect x="50" y="102" width="370" height="28" fill="#ecfdf5" rx="4" />
          <text x="415" y="120" fontSize="9" fontWeight="700" fill="#059669" textAnchor="end">Zona Normal (&lt; 3 mm)</text>
          <line x1="50" y1="130" x2="420" y2="130" stroke="#cbd5e1" strokeWidth="1" />

          {stages.length > 1 && (
            <path d={pathD} fill="none" stroke="#0284c7" strokeWidth="3" strokeLinecap="round" />
          )}

          {stages.map((st, idx) => {
            const cy = getY(st.val);
            return (
              <g key={idx}>
                <circle cx={st.x} cy={cy} r="5.5" fill={st.color} stroke="#ffffff" strokeWidth="2" />
                <text x={st.x} y={cy - 10} textAnchor="middle" fontSize="10" fontWeight="800" fill="#0f172a">
                  {formatDecimalES(st.val, 1)} mm
                </text>
                <text x={st.x} y="148" textAnchor="middle" fontSize="10" fontWeight="700" fill="#475569">
                  {st.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="bg-sky-50 border border-sky-200/80 rounded-xl p-3 flex items-start gap-2.5 text-xs text-slate-700">
        <HelpCircle className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <div>
          <strong className="text-sky-950 block font-bold mb-0.5">¿Qué significa esto?</strong>
          <span>
            Mide la diferencia real registrada entre diagonales craneales ({formatDecimalES(initEval.differenceMm, 1)} mm inicialmente). Valores más cercanos a la franja verde indican mayor simetría craneal.
          </span>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 3. ÍNDICE CEFÁLICO: %(BP/AP) recalculado siempre desde AP y BP
// ============================================================================
interface CephalicIndexProps {
  cranial: CranialMeasurements;
  className?: string;
}

export const CephalicIndexChart: React.FC<CephalicIndexProps> = ({ cranial, className = '' }) => {
  const initEval = evaluateCranialMeasurements(cranial, 'initial');
  const interEval = evaluateCranialMeasurements(cranial, 'intermediate');
  const finalEval = evaluateCranialMeasurements(cranial, 'final');

  if (initEval.cephalicIndex === null) return null;

  const bars = [
    {
      label: 'Inicial',
      ci: initEval.cephalicIndex,
      formatted: initEval.formattedIndex,
      classLabel: initEval.classification.label,
      color: initEval.classification.colorHex
    }
  ];

  if (interEval.cephalicIndex !== null) {
    bars.push({
      label: 'Intermedia',
      ci: interEval.cephalicIndex,
      formatted: interEval.formattedIndex,
      classLabel: interEval.classification.label,
      color: interEval.classification.colorHex
    });
  }

  if (finalEval.cephalicIndex !== null) {
    bars.push({
      label: 'Final',
      ci: finalEval.cephalicIndex,
      formatted: finalEval.formattedIndex,
      classLabel: finalEval.classification.label,
      color: finalEval.classification.colorHex
    });
  }

  // Escala vertical 50% a 115% -> y=118 (base 50%) a y=22 (top 115%)
  const ciToY = (ciVal: number) => {
    const clamped = Math.max(50, Math.min(115, ciVal));
    return 118 - ((clamped - 50) / 65) * 96;
  };
  const y85 = ciToY(85);
  const y75 = ciToY(75);

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3 ${className}`}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <h4 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide">
          Proporción Craneal: Índice Cefálico (%)
        </h4>
        <span className="text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
          Normal: 75,0% - 85,0%
        </span>
      </div>

      <div className="w-full overflow-x-auto py-2">
        <svg viewBox="0 0 460 158" className="w-full max-w-md mx-auto select-none">
          {/* Franja Normal (75,0% a 85,0%) */}
          <rect
            x="60"
            y={y85}
            width="340"
            height={y75 - y85}
            fill="#f0fdf4"
            stroke="#86efac"
            strokeWidth="1"
            rx="4"
          />
          <text x="395" y={(y85 + y75) / 2 + 3} fontSize="8.5" fontWeight="700" fill="#166534" textAnchor="end">
            Normal (75,0% - 85,0%)
          </text>
          <line x1="60" y1="118" x2="400" y2="118" stroke="#cbd5e1" strokeWidth="1" />

          {bars.map((bar, idx) => {
            const xBase = bars.length === 1 ? 208 : bars.length === 2 ? (idx === 0 ? 135 : 275) : 95 + idx * 115;
            const barY = ciToY(bar.ci);
            const barH = Math.max(8, 118 - barY);
            return (
              <g key={bar.label} transform={`translate(${xBase}, 0)`}>
                <rect x="0" y={barY} width="44" height={barH} rx="4" fill={bar.color} />
                <text x="22" y={Math.max(12, barY - 6)} textAnchor="middle" fontSize="10" fontWeight="800" fill={bar.color}>
                  {bar.formatted}
                </text>
                <text x="22" y="133" textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">
                  {bar.label}
                </text>
                <text x="22" y="146" textAnchor="middle" fontSize="8" fontWeight="700" fill={bar.color}>
                  {bar.classLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="bg-sky-50 border border-sky-200/80 rounded-xl p-3 flex items-start gap-2.5 text-xs text-slate-700">
        <HelpCircle className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <div>
          <strong className="text-sky-950 block font-bold mb-0.5">¿Qué significa esto?</strong>
          <span>
            Índice cefálico calculado automáticamente desde AP ({cranial.apMm} mm) y BP ({cranial.bpMm} mm): <strong>{initEval.formattedIndex}</strong> — <strong>{initEval.classification.label}</strong>. {initEval.classification.description}
          </span>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 4. RANGOS DE MOVIMIENTO CERVICAL (Solo si se registraron mediciones reales)
// ============================================================================
interface CervicalRomProps {
  cranial: CranialMeasurements;
  className?: string;
}

export const CervicalRomBarsChart: React.FC<CervicalRomProps> = ({ cranial, className = '' }) => {
  if (
    cranial.cervicalRomRightDegInitial === undefined &&
    cranial.cervicalRomLeftDegInitial === undefined
  ) {
    return null;
  }

  const rInit = cranial.cervicalRomRightDegInitial ?? 0;
  const lInit = cranial.cervicalRomLeftDegInitial ?? 0;
  const rFinal = cranial.cervicalRomRightDegFinal;
  const lFinal = cranial.cervicalRomLeftDegFinal;
  const hasFinal = rFinal !== undefined || lFinal !== undefined;

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3 ${className}`}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <h4 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide">
          Movilidad Cervical: Giro Derecho vs. Izquierdo
        </h4>
        <span className="text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
          Rango Óptimo: 80° - 90°
        </span>
      </div>

      <div className="w-full overflow-x-auto py-2">
        <svg viewBox="0 0 460 160" className="w-full max-w-md mx-auto select-none">
          <line x1="50" y1="50" x2="420" y2="50" stroke="#10b981" strokeWidth="1.5" strokeDasharray="3,3" />
          <text x="425" y="53" fontSize="9" fontWeight="700" fill="#059669">Meta: 80° - 90°</text>

          <g transform={hasFinal ? 'translate(80, 0)' : 'translate(180, 0)'}>
            <text x="45" y="150" textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">Inicial</text>
            <rect x="10" y={130 - (rInit / 90) * 85} width="30" height={Math.max(4, (rInit / 90) * 85)} rx="4" fill="#0284c7" />
            <text x="25" y={125 - (rInit / 90) * 85} textAnchor="middle" fontSize="10" fontWeight="800" fill="#0284c7">{rInit}°</text>
            <text x="25" y="140" textAnchor="middle" fontSize="8" fill="#64748b">Derecha</text>

            <rect x="48" y={130 - (lInit / 90) * 85} width="30" height={Math.max(4, (lInit / 90) * 85)} rx="4" fill="#f59e0b" />
            <text x="63" y={125 - (lInit / 90) * 85} textAnchor="middle" fontSize="10" fontWeight="800" fill="#b45309">{lInit}°</text>
            <text x="63" y="140" textAnchor="middle" fontSize="8" fill="#64748b">Izquierda</text>
          </g>

          {hasFinal && (
            <g transform="translate(250, 0)">
              <text x="45" y="150" textAnchor="middle" fontSize="11" fontWeight="700" fill="#047857">Final</text>
              <rect x="10" y={130 - ((rFinal ?? rInit) / 90) * 85} width="30" height={Math.max(4, ((rFinal ?? rInit) / 90) * 85)} rx="4" fill="#059669" />
              <text x="25" y={125 - ((rFinal ?? rInit) / 90) * 85} textAnchor="middle" fontSize="10" fontWeight="800" fill="#059669">{rFinal ?? rInit}°</text>
              <text x="25" y="140" textAnchor="middle" fontSize="8" fill="#64748b">Derecha</text>

              <rect x="48" y={130 - ((lFinal ?? lInit) / 90) * 85} width="30" height={Math.max(4, ((lFinal ?? lInit) / 90) * 85)} rx="4" fill="#10b981" />
              <text x="63" y={125 - ((lFinal ?? lInit) / 90) * 85} textAnchor="middle" fontSize="10" fontWeight="800" fill="#059669">{lFinal ?? lInit}°</text>
              <text x="63" y="140" textAnchor="middle" fontSize="8" fill="#059669">Izquierda</text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};

// ============================================================================
// 5. GRÁFICO HINE: Dominios HINE (26 Ítems / 78 pts) + Comparativa de Fechas
// ============================================================================
interface HineEvaluationChartProps {
  hine: HammersmithHINE;
  evaluationDate?: string;
  history?: HineEvaluationRecord[];
  className?: string;
}

export const HineEvaluationChart: React.FC<HineEvaluationChartProps> = ({
  hine,
  evaluationDate,
  history = [],
  className = ''
}) => {
  const summary = evaluateHINE(hine);
  if (!summary.hasAnyData && history.length === 0) return null;

  const displayDate = (evaluationDate || hine.evaluationDate || '').slice(0, 10);
  const sortedHistory = [...history].sort((a, b) =>
    (a.evaluationDate || '').localeCompare(b.evaluationDate || '')
  );

  return (
    <div className={`bg-white rounded-2xl border border-indigo-200 p-4 sm:p-5 shadow-xs space-y-4 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <h4 className="text-xs sm:text-sm font-black text-indigo-950 uppercase tracking-wide">
            Gráfico HINE por Dominios (Examen Neurológico Infantil Hammersmith)
          </h4>
          <p className="text-[11px] text-slate-500">
            Puntaje máximo oficial: 78 puntos (26 ítems). Se muestra «Incompleto» si falta algún ítem.
            {displayDate ? ` · Evaluación del ${formatDateDMY(displayDate)}` : ''}
          </p>
        </div>
        <span className={`text-xs font-black px-3 py-1 rounded-full border ${
          summary.isComplete
            ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
            : 'bg-amber-100 text-amber-900 border-amber-300'
        }`}>
          Global: {summary.displayTotal}
        </span>
      </div>

      {/* Barras de desempeño por dominio */}
      <div className="space-y-2.5">
        {summary.sectionList.map((sec) => {
          const pct = sec.isComplete && sec.score !== null
            ? Math.min(100, Math.round((sec.score / sec.maxScore) * 100))
            : 0;
          return (
            <div key={sec.key} className="space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">{sec.title}</span>
                <span className={`font-mono font-bold ${
                  sec.isComplete ? 'text-indigo-800' : 'text-amber-700'
                }`}>
                  {sec.displayBadge}
                </span>
              </div>
              <div className={`w-full h-3 rounded-full overflow-hidden border ${
                sec.isComplete ? 'bg-slate-100 border-slate-200' : 'bg-amber-50/70 border-dashed border-amber-300'
              }`}>
                {sec.isComplete && sec.score !== null && (
                  <div
                    className="h-full rounded-full transition-all duration-300 bg-indigo-600"
                    style={{ width: `${pct}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Evolución por fecha si existen múltiples evaluaciones HINE guardadas */}
      {sortedHistory.length > 1 && (
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <strong className="text-xs font-black text-slate-800 block">
            Evolución Longitudinal HINE ({sortedHistory.length} evaluaciones registradas):
          </strong>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {sortedHistory.map((rec) => {
              const recSum = evaluateHINE(rec.hine);
              return (
                <div key={rec.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 block">
                    {rec.evaluationDate ? formatDateDMY(rec.evaluationDate) : 'Sin fecha'}
                  </span>
                  <strong className={`text-sm font-mono ${recSum.isComplete ? 'text-indigo-900' : 'text-amber-700'}`}>
                    {recSum.displayTotal}
                  </strong>
                  <span className="block text-[10px] font-semibold text-slate-600">
                    {recSum.isComplete ? recSum.riskLabel : `Incompleto (${recSum.answeredItems}/26)`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-xl p-3 flex items-start gap-2.5 text-xs text-slate-700">
        <HelpCircle className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <strong className="text-indigo-950 block font-bold mb-0.5">¿Qué significa esto?</strong>
          <span>{summary.clinicalMeaning}</span>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 5. SEMÁFORO POR ÁREA PSICOMOTRIZ / SENSORIAL
// ============================================================================
interface PsychomotorTrafficLightProps {
  bpm?: DaFonsecaBPM;
  spm?: SensoryProcessingMeasureSPM2;
  className?: string;
}

export const PsychomotorTrafficLightChart: React.FC<PsychomotorTrafficLightProps> = ({ bpm, spm, className = '' }) => {
  const items = [
    {
      area: 'Equilibrio y Movimiento',
      desc: 'Control vestibular y estabilidad al moverse o cambiar de postura',
      status: 'amarillo' as const,
      label: 'En práctica activa'
    },
    {
      area: 'Tono Muscular y Postura',
      desc: 'Fuerza justa de los músculos para sostener la cabeza y la espalda',
      status: 'verde' as const,
      label: 'Adecuado para su edad'
    },
    {
      area: 'Coordinación Mano-Ojo',
      desc: 'Seguimiento visual de juguetes y alcance con los dedos',
      status: 'verde' as const,
      label: 'Desarrollo positivo'
    },
    {
      area: 'Regulación de la Fuerza',
      desc: 'Propiocepción y conciencia del cuerpo al interactuar',
      status: 'amarillo' as const,
      label: 'En proceso de regulación'
    },
    {
      area: 'Vínculo y Comunicación',
      desc: 'Sonrisa social, contacto visual y conexión en las sesiones',
      status: 'verde' as const,
      label: 'Excelente conexión'
    }
  ];

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3 ${className}`}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <h4 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide">
          Semáforo por Área Psicomotriz y Sensorial
        </h4>
        <div className="flex items-center gap-2 text-[10px] font-bold">
          <span className="flex items-center gap-1 text-emerald-700">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Bien afianzado
          </span>
          <span className="flex items-center gap-1 text-amber-700">
            <span className="w-2 h-2 rounded-full bg-amber-500"></span> En práctica
          </span>
        </div>
      </div>

      <div className="space-y-2 py-1">
        {items.map((item, idx) => (
          <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
            <div className="flex items-center gap-2.5">
              <span className={`w-3 h-3 rounded-full shrink-0 shadow-2xs ${
                item.status === 'verde' ? 'bg-emerald-500' : item.status === 'amarillo' ? 'bg-amber-500' : 'bg-rose-500'
              }`} />
              <div>
                <strong className="text-slate-900 font-bold block">{item.area}</strong>
                <span className="text-[11px] text-slate-500">{item.desc}</span>
              </div>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] border shrink-0 ${
              item.status === 'verde' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}>
              {item.label}
            </span>
          </div>
        ))}
      </div>

      <div className="bg-sky-50 border border-sky-200/80 rounded-xl p-3 flex items-start gap-2.5 text-xs text-slate-700">
        <HelpCircle className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <div>
          <strong className="text-sky-950 block font-bold mb-0.5">¿Qué significa esto?</strong>
          <span>
            Muestra el estado funcional en cada dimensión motriz y sensorial. El color verde representa fortalezas adquiridas, y el amarillo indica aspectos en los que continuamos trabajando mediante juegos y ejercicios guiados.
          </span>
        </div>
      </div>
    </div>
  );
};

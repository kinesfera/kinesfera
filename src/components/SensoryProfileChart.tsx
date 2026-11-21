import React from 'react';
import { SensoryProcessingMeasureSPM2 } from '../types';
import { getSPMQuestions } from '../data/spmQuestionnaires';
import { resolveClinicalSPMForDisplay } from '../utils/spmScoringHelper';

interface SensoryProfileChartProps {
  spmData?: SensoryProcessingMeasureSPM2;
  childName?: string;
  ageMonths?: number;
}

export const SensoryProfileChart: React.FC<SensoryProfileChartProps> = ({
  spmData,
  childName = 'Usuario',
  ageMonths = 60
}) => {
  const resolved = resolveClinicalSPMForDisplay({
    spmData,
    ageMonths,
    questionsLookup: getSPMQuestions
  });

  if (!resolved.hasData) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-500">
        Sin datos SPM registrados para generar el gráfico de perfil para {childName}.
      </div>
    );
  }

  const chartDimensions: Array<{
    key: 'SOC' | 'VIS' | 'HEA' | 'TOU' | 'TS' | 'BOD' | 'BAL' | 'PLA' | 'ST';
    name: string;
  }> = [
    { key: 'SOC', name: 'Participación Social (SOC)' },
    { key: 'VIS', name: 'Visión (VIS)' },
    { key: 'HEA', name: 'Audición (HEA)' },
    { key: 'TOU', name: 'Tacto (TOU)' },
    { key: 'BOD', name: 'Conciencia Corporal (BOD)' },
    { key: 'BAL', name: 'Equilibrio y Mov. (BAL)' },
    { key: 'PLA', name: 'Planificación / Praxis (PLA)' },
    { key: 'ST', name: 'Total Sensorial (ST)' }
  ];

  // Si Gusto y Olfato tiene T independiente (Bebés 4-9m o 10-30m), incluirlo antes de Conciencia Corporal
  if (typeof resolved.scales.TS?.tScore === 'number') {
    chartDimensions.splice(4, 0, { key: 'TS' as const, name: 'Gusto y Olfato (TS)' });
  }

  const data = chartDimensions
    .map((dim) => {
      const sc = resolved.scales[dim.key];
      const tVal = sc?.tScore;
      if (typeof tVal !== 'number') return null;

      let status = 'Típico (40–59)';
      let color = '#10b981';
      let badgeBg = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      if (tVal >= 70) {
        status = 'Dificultad Severa (≥ 70)';
        color = '#e11d48';
        badgeBg = 'bg-rose-50 text-rose-700 border-rose-200';
      } else if (tVal >= 60) {
        status = 'Dificultad Moderada (60–69)';
        color = '#f59e0b';
        badgeBg = 'bg-amber-50 text-amber-800 border-amber-200';
      }

      return {
        name: dim.name,
        raw: sc?.raw,
        tScore: tVal,
        status,
        color,
        badgeBg
      };
    })
    .filter((d): d is NonNullable<typeof d> => d !== null);

  if (data.length === 0) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-500">
        Las escalas SPM registradas aún están incompletas o sin puntaje T calculable.
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
            Perfil de Procesamiento Sensoriomotor (SPM / SPM-2) — {childName}
          </h4>
          <p className="text-[11px] text-slate-500">
            {resolved.formTitle} · Puntaje T (40–80): 40–59 Típico · 60–69 Moderado · ≥ 70 Severo
          </p>
        </div>

        <div className="flex items-center gap-3 text-[10px] font-bold">
          <span className="flex items-center gap-1 text-emerald-700">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Típico (40–59)
          </span>
          <span className="flex items-center gap-1 text-amber-700">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Moderado (60–69)
          </span>
          <span className="flex items-center gap-1 text-rose-700">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Severo (≥ 70)
          </span>
        </div>
      </div>

      <div className="space-y-3">
        {data.map((d, idx) => {
          const widthPct = Math.max(4, Math.min(100, ((d.tScore - 40) / 40) * 100));
          return (
            <div key={idx} className="space-y-1">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-bold text-slate-700 truncate">{d.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {typeof d.raw === 'number' && (
                    <span className="font-mono text-[10px] text-slate-500">Bruto: {d.raw}</span>
                  )}
                  <span className="font-mono font-bold text-slate-900">T: {d.tScore}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${d.badgeBg}`}>
                    {d.status}
                  </span>
                </div>
              </div>

              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200/80 relative">
                <div className="absolute top-0 bottom-0 left-[50%] w-px bg-amber-500 z-10" title="Corte T=60" />
                <div className="absolute top-0 bottom-0 left-[75%] w-px bg-rose-500 z-10" title="Corte T=70" />
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${widthPct}%`, backgroundColor: d.color }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
        <strong>Nota clínica:</strong> Cada puntaje T proviene de las tablas normativas correspondientes a la edad y contexto evaluado, sin promedios estimados. Estos resultados orientan las estrategias de regulación sensoriomotriz y psicomotricidad aplicadas en sala y hogar.
      </p>
    </div>
  );
};

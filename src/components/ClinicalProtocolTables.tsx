import React from 'react';
import { ComprehensiveReport } from '../types';
import { Brain, Activity } from 'lucide-react';
import {
  evaluateCranialMeasurements,
  calculateCephalicIndex,
  classifyCephalicIndex,
  computePlagiocephalyDifference,
  computeCVAI,
  classifyPlagiocephalySeverity,
  formatDecimalES
} from '../utils/cranialHelper';

interface ClinicalProtocolTablesProps {
  report: ComprehensiveReport;
  className?: string;
}

export const ClinicalProtocolTables: React.FC<ClinicalProtocolTablesProps> = ({
  report,
  className = ''
}) => {
  const cranial = report.anamnesis?.cranialMeasurements;
  const bpm = report.evaluations?.daFonsecaBpm;
  const evalData = report.evaluations;

  const evalCranial = evaluateCranialMeasurements(cranial);

  const hasCranialData = Boolean(
    cranial && (
      cranial.d1Mm !== undefined ||
      cranial.d2Mm !== undefined ||
      cranial.differenceMm !== undefined ||
      cranial.apMm !== undefined ||
      cranial.bpMm !== undefined
    )
  );

  const hasPsychomotorData = Boolean(
    bpm || evalData?.psychomotorObservation || evalData?.functionalDiagnosisCIF
  );

  if (!hasCranialData && !hasPsychomotorData) {
    return null;
  }

  // Plagiocephaly intermediate/final live calculation
  const intDiff = computePlagiocephalyDifference(cranial?.intermediateD1Mm, cranial?.intermediateD2Mm) ?? cranial?.intermediateDifferenceMm;
  const intCvai = computeCVAI(cranial?.intermediateD1Mm, cranial?.intermediateD2Mm) ?? cranial?.intermediateCvaiPercent;
  const intSev = intDiff != null ? classifyPlagiocephalySeverity(intDiff) : '—';

  const finDiff = computePlagiocephalyDifference(cranial?.finalD1Mm, cranial?.finalD2Mm) ?? cranial?.finalDifferenceMm;
  const finCvai = computeCVAI(cranial?.finalD1Mm, cranial?.finalD2Mm) ?? cranial?.finalCvaiPercent;
  const finSev = finDiff != null ? classifyPlagiocephalySeverity(finDiff) : '—';

  const diffDelta =
    evalCranial.differenceMm !== null && finDiff != null
      ? Number((finDiff - evalCranial.differenceMm).toFixed(1))
      : undefined;
  const cvaiDelta =
    evalCranial.cvaiPercent !== null && finCvai != null
      ? Number((finCvai - evalCranial.cvaiPercent).toFixed(1))
      : undefined;

  // Brachycephaly / Dolichocephaly intermediate/final live calculation from AP/BP
  const intIc = calculateCephalicIndex(cranial?.intermediateApMm, cranial?.intermediateBpMm);
  const intBrachyClass = intIc !== null ? classifyCephalicIndex(intIc).label : '—';

  const finIc = calculateCephalicIndex(cranial?.finalApMm, cranial?.finalBpMm);
  const finBrachyClass = finIc !== null ? classifyCephalicIndex(finIc).label : '—';

  const icDelta =
    evalCranial.cephalicIndex !== null && finIc !== null
      ? Number((finIc - evalCranial.cephalicIndex).toFixed(1))
      : undefined;

  return (
    <div className={`space-y-6 ${className}`}>
      {/* =========================================================================
          TABLA 1: PROTOCOLO DE PLAGIOCEFALIA (Criterio Sant Joan de Déu)
         ========================================================================= */}
      {hasCranialData && (cranial?.d1Mm !== undefined || cranial?.d2Mm !== undefined || cranial?.differenceMm !== undefined) && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
          <div className="bg-gradient-to-r from-sky-50 to-blue-50 px-5 py-3 border-b border-sky-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-sky-700" />
              <h4 className="text-xs sm:text-sm font-black text-sky-950 uppercase tracking-wide">
                Protocolo de Plagiocefalia (Criterio Clínico Sant Joan de Déu)
              </h4>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-300">
              Craneometría en mm
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px] sm:text-xs">
                  <th className="py-2.5 px-3 sm:px-4">Medición</th>
                  <th className="py-2.5 px-3 sm:px-4">Criterio Clínico</th>
                  <th className="py-2.5 px-2.5 sm:px-3 text-center">Inicial</th>
                  <th className="py-2.5 px-2.5 sm:px-3 text-center">Intermedia</th>
                  <th className="py-2.5 px-2.5 sm:px-3 text-center">Final</th>
                  <th className="py-2.5 px-3 text-center">Cambio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Diagonal 1 (D1)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Diagonal craneal anterior-posterior derecha/izquierda
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono">
                    {cranial?.d1Mm !== undefined ? `${cranial.d1Mm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono text-slate-600">
                    {cranial?.intermediateD1Mm !== undefined ? `${cranial.intermediateD1Mm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-bold text-sky-900">
                    {cranial?.finalD1Mm !== undefined ? `${cranial.finalD1Mm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {cranial?.d1Mm !== undefined && cranial?.finalD1Mm !== undefined ? (
                      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-sky-800 bg-sky-50 px-2 py-0.5 rounded-full border border-sky-200">
                        {(cranial.finalD1Mm - cranial.d1Mm) >= 0 ? `+${cranial.finalD1Mm - cranial.d1Mm}` : `${cranial.finalD1Mm - cranial.d1Mm}`} mm
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Diagonal 2 (D2)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Diagonal contralateral complementaria
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono">
                    {cranial?.d2Mm !== undefined ? `${cranial.d2Mm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono text-slate-600">
                    {cranial?.intermediateD2Mm !== undefined ? `${cranial.intermediateD2Mm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-bold text-sky-900">
                    {cranial?.finalD2Mm !== undefined ? `${cranial.finalD2Mm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {cranial?.d2Mm !== undefined && cranial?.finalD2Mm !== undefined ? (
                      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-sky-800 bg-sky-50 px-2 py-0.5 rounded-full border border-sky-200">
                        {(cranial.finalD2Mm - cranial.d2Mm) >= 0 ? `+${cranial.finalD2Mm - cranial.d2Mm}` : `${cranial.finalD2Mm - cranial.d2Mm}`} mm
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                  </td>
                </tr>

                <tr className="bg-sky-50/30 hover:bg-sky-50/60 font-semibold">
                  <td className="py-2.5 px-3 sm:px-4 font-black text-sky-950">Diferencia (|D1 - D2|)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-sky-800 text-[11px] sm:text-xs">
                    Normal &lt; 3 mm · Leve 3-10 mm · Moderada 10-12 mm · Severa &gt; 12 mm
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-bold text-slate-900">
                    {evalCranial.differenceMm !== null ? `${evalCranial.differenceMm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono text-slate-700">
                    {intDiff != null ? `${intDiff} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-black text-sky-900 text-sm">
                    {finDiff != null ? `${finDiff} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {diffDelta !== undefined ? (
                      <span className={`inline-flex items-center gap-0.5 text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                        diffDelta < 0
                          ? 'text-emerald-800 bg-emerald-100 border-emerald-300'
                          : diffDelta === 0
                          ? 'text-slate-700 bg-slate-100 border-slate-300'
                          : 'text-amber-800 bg-amber-100 border-amber-300'
                      }`}>
                        {diffDelta < 0 ? `▼ ${diffDelta} mm` : diffDelta > 0 ? `▲ +${diffDelta} mm` : '= 0 mm'}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Índice CVAI (%)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Asimetría de la bóveda craneal (&lt; 3,5% = Simetría normal)
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono">
                    {evalCranial.cvaiPercent !== null ? `${formatDecimalES(evalCranial.cvaiPercent)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono text-slate-600">
                    {intCvai != null ? `${formatDecimalES(intCvai)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-bold text-sky-900">
                    {finCvai != null ? `${formatDecimalES(finCvai)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {cvaiDelta !== undefined ? (
                      <span className={`inline-flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full border ${
                        cvaiDelta < 0
                          ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                          : cvaiDelta === 0
                          ? 'text-slate-700 bg-slate-50 border-slate-200'
                          : 'text-amber-700 bg-amber-50 border-amber-200'
                      }`}>
                        {cvaiDelta < 0 ? `▼ ${formatDecimalES(cvaiDelta)}%` : cvaiDelta > 0 ? `▲ +${formatDecimalES(cvaiDelta)}%` : '= 0,0%'}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Clasificación Clínica</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Severidad según protocolo de Sant Joan de Déu
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center text-slate-800 font-bold">
                    {evalCranial.plagiocephalySeverity || '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center text-slate-700 font-bold">
                    {intSev}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center text-sky-900 font-black">
                    {finSev}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="text-slate-500 text-xs font-semibold">
                      {finDiff != null ? (finDiff < 3 ? 'En rango normal' : 'En seguimiento') : 'Evaluación actual'}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================================================================
          TABLA 2: PROTOCOLO DE BRAQUICEFALIA / DOLICOCEFALIA (Calculado en vivo desde AP y BP)
         ========================================================================= */}
      {hasCranialData && (cranial?.apMm !== undefined || cranial?.bpMm !== undefined) && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 px-5 py-3 border-b border-blue-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-blue-700" />
              <h4 className="text-xs sm:text-sm font-black text-blue-950 uppercase tracking-wide">
                Protocolo de Braquicefalia / Dolicocefalia
              </h4>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-300">
              Índice Cefalométrico % (BP / AP × 100)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px] sm:text-xs">
                  <th className="py-2.5 px-3 sm:px-4">Medición</th>
                  <th className="py-2.5 px-3 sm:px-4">Criterio Clínico</th>
                  <th className="py-2.5 px-2.5 sm:px-3 text-center">Inicial</th>
                  <th className="py-2.5 px-2.5 sm:px-3 text-center">Intermedia</th>
                  <th className="py-2.5 px-2.5 sm:px-3 text-center">Final</th>
                  <th className="py-2.5 px-3 text-center">Cambio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Diámetro AP (mm)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Longitud anteroposterior (de frente a occipital)
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono">
                    {cranial?.apMm !== undefined ? `${cranial.apMm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono text-slate-600">
                    {cranial?.intermediateApMm !== undefined ? `${cranial.intermediateApMm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-bold text-blue-900">
                    {cranial?.finalApMm !== undefined ? `${cranial.finalApMm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {cranial?.apMm !== undefined && cranial?.finalApMm !== undefined ? (
                      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                        {(cranial.finalApMm - cranial.apMm) >= 0 ? `+${cranial.finalApMm - cranial.apMm}` : `${cranial.finalApMm - cranial.apMm}`} mm
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Diámetro BP (mm)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Ancho biparietal transversal
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono">
                    {cranial?.bpMm !== undefined ? `${cranial.bpMm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono text-slate-600">
                    {cranial?.intermediateBpMm !== undefined ? `${cranial.intermediateBpMm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-bold text-blue-900">
                    {cranial?.finalBpMm !== undefined ? `${cranial.finalBpMm} mm` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {cranial?.bpMm !== undefined && cranial?.finalBpMm !== undefined ? (
                      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                        {(cranial.finalBpMm - cranial.bpMm) >= 0 ? `+${cranial.finalBpMm - cranial.bpMm}` : `${cranial.finalBpMm - cranial.bpMm}`} mm
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                  </td>
                </tr>

                <tr className="bg-blue-50/30 hover:bg-blue-50/60 font-semibold">
                  <td className="py-2.5 px-3 sm:px-4 font-black text-blue-950">Índice Cefálico (%)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-blue-800 text-[11px] sm:text-xs">
                    (BP / AP) × 100 · Normal: 75,0 a 85,0%
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-bold text-slate-900">
                    {evalCranial.cephalicIndex !== null ? `${formatDecimalES(evalCranial.cephalicIndex)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono text-slate-700">
                    {intIc !== null ? `${formatDecimalES(intIc)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center font-mono font-black text-blue-900 text-sm">
                    {finIc !== null ? `${formatDecimalES(finIc)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {icDelta !== undefined ? (
                      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-blue-800 bg-blue-100 px-2.5 py-0.5 rounded-full border border-blue-300">
                        {icDelta > 0 ? `+${formatDecimalES(icDelta)}%` : `${formatDecimalES(icDelta)}%`}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Clasificación</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Normal 75,0-85,0% · Braqui &gt;85,0% (L/M/G) · Dolico &lt;75,0% (L/M)
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center text-slate-900 font-bold">
                    {evalCranial.classification.label || '—'}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center text-slate-700 font-bold">
                    {intBrachyClass}
                  </td>
                  <td className="py-2.5 px-2.5 sm:px-3 text-center text-blue-900 font-black">
                    {finBrachyClass}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="text-slate-500 text-xs font-semibold">
                      {evalCranial.classification.severity === 'out_of_range' ? 'Revisar medidas' : 'Calculado desde AP/BP'}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================================================================
          TABLA 3: COMPONENTES PSICOMOTRICES (Vítor da Fonseca / Pilar Arnaiz)
         ========================================================================= */}
      {hasPsychomotorData && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50 px-5 py-3 border-b border-emerald-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-700" />
              <h4 className="text-xs sm:text-sm font-black text-emerald-950 uppercase tracking-wide">
                Componentes Psicomotrices y Parámetros Funcionales
              </h4>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
              {bpm ? 'Escala de 1 a 4 puntos' : 'Observación Cualitativa'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px] sm:text-xs">
                  <th className="py-2.5 px-3 sm:px-4">Componente</th>
                  <th className="py-2.5 px-3 sm:px-4">Criterio Clínico y Funcional</th>
                  <th className="py-2.5 px-3 text-center">Resultado Registrado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Movimiento (Praxia global)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Coordinación motora gruesa y sincronización corporal
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-700">
                    {bpm?.globalPraxiaScore !== undefined
                      ? `${bpm.globalPraxiaScore.toFixed(1).replace('.', ',')} pts`
                      : evalData?.psychomotorObservation?.movementsQuality || 'Sin evaluar'}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Postura y Tono (Tonicidad y equilibrio)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Firmeza muscular, alineación y estabilidad estática/dinámica
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-700">
                    {bpm?.tonicityScore !== undefined
                      ? `${bpm.tonicityScore.toFixed(1).replace('.', ',')} pts`
                      : evalData?.psychomotorObservation?.toneQuality || 'Sin evaluar'}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Relación con Objetos (Praxia fina)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Uso de herramientas, manipulación y modulación de fuerza
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-700">
                    {bpm?.finePraxiaScore !== undefined
                      ? `${bpm.finePraxiaScore.toFixed(1).replace('.', ',')} pts`
                      : evalData?.psychomotorObservation?.objectUsage || 'Sin evaluar'}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Espacio y Tiempo (Estructuración)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Orientación espacial, direcciones y ritmo motor
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-700">
                    {bpm?.spatialTemporalScore !== undefined
                      ? `${bpm.spatialTemporalScore.toFixed(1).replace('.', ',')} pts`
                      : evalData?.psychomotorObservation?.spaceOccupancy || 'Sin evaluar'}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">Relación con el Otro y Adulto</td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 text-[11px] sm:text-xs">
                    Interacción vincular, seguimiento de reglas y tolerancia a la frustración
                  </td>
                  <td className="py-2.5 px-3 text-center font-bold text-slate-700">
                    {evalData?.psychomotorObservation?.adultRelation || 'Sin evaluar'}
                  </td>
                </tr>

                <tr className="bg-emerald-50/40 hover:bg-emerald-50/70 font-black">
                  <td className="py-2.5 px-3 sm:px-4 text-emerald-950 font-black">Puntaje Psicomotor Total (BPM)</td>
                  <td className="py-2.5 px-3 sm:px-4 text-emerald-800 text-[11px] sm:text-xs">
                    Batería de Vítor da Fonseca (máx. 28 puntos)
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-black text-emerald-700 text-sm">
                    {bpm?.totalScore !== undefined
                      ? `${bpm.totalScore.toFixed(1).replace('.', ',')} / 28 pts (${bpm.profileResult})`
                      : 'Sin evaluar'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};


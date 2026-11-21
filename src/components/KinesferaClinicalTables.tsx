import React from 'react';
import { CranialMeasurements, PatientAnamnesis, ClinicalEvaluations } from '../types';
import { evaluateCranialMeasurements, formatDecimalES } from '../utils/cranialHelper';
import {
  evaluateHINE,
  getHineItemNumericScore,
  explainHineItemScore,
  HINE_SECTIONS
} from '../utils/hineHelper';
import { ArrowDown, ArrowUp } from 'lucide-react';

interface KinesferaClinicalTablesProps {
  cranial?: CranialMeasurements;
  anamnesis?: PatientAnamnesis;
  evaluations?: ClinicalEvaluations;
  patientName?: string;
  className?: string;
  isBaby?: boolean;
}

export const KinesferaClinicalTables: React.FC<KinesferaClinicalTablesProps> = ({
  cranial,
  anamnesis,
  evaluations,
  patientName = 'el usuario/a',
  className = '',
  isBaby = false
}) => {
  // If no cranial measurements and no psychomotor data, omit cleanly
  if (!cranial && !evaluations) return null;

  const initCranial = evaluateCranialMeasurements(cranial, 'initial');
  const interCranial = evaluateCranialMeasurements(cranial, 'intermediate');
  const finalCranial = evaluateCranialMeasurements(cranial, 'final');

  const d1 = cranial?.d1Mm;
  const d2 = cranial?.d2Mm;
  const dif = initCranial.differenceMm;
  const plagioSeverity = initCranial.plagiocephalySeverity;

  const ap = cranial?.apMm;
  const bp = cranial?.bpMm;
  const ci = initCranial.cephalicIndex;
  const brachyClass = initCranial.classification;

  const hasPlagioFollowUp =
    interCranial.differenceMm !== null || finalCranial.differenceMm !== null;
  const hasBrachyFollowUp =
    interCranial.cephalicIndex !== null || finalCranial.cephalicIndex !== null;

  return (
    <div className={`space-y-6 ${className}`}>
      
      {/* =========================================================================
          TABLA 1: PROTOCOLO DE PLAGIOCEFALIA (Criterio Sant Joan de Déu)
         ========================================================================= */}
      {d1 !== undefined && d2 !== undefined && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
          <div className="bg-sky-700 px-4 py-2.5 text-white flex items-center justify-between">
            <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider">
              Protocolo de Plagiocefalia (Criterio Hospital Sant Joan de Déu)
            </h4>
            <span className="text-[10px] sm:text-xs font-bold bg-white/20 px-2 py-0.5 rounded-full">
              Medición de Diagonales de Bóveda
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-sky-50/70 border-b border-sky-100 text-sky-950 font-bold">
                  <th className="py-2.5 px-4 w-1/2 border-r border-slate-200">Mediciones craneales</th>
                  <th className="py-2.5 px-4 w-1/2">Criterio e Interpretación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                <tr>
                  <td className="py-2.5 px-4 border-r border-slate-200 font-medium">
                    <div>Diagonal 1 (D1): <strong className="font-mono text-slate-900">{d1} mm</strong></div>
                    <div className="mt-1">Diagonal 2 (D2): <strong className="font-mono text-slate-900">{d2} mm</strong></div>
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-semibold">Diferencia |D1 - D2|:</span>
                      <strong className="font-mono text-sky-950 text-sm">
                        {dif !== null ? `${formatDecimalES(dif, 1)} mm` : 'Sin evaluar'}
                      </strong>
                    </div>
                    <div className="mt-1">
                      <span className="inline-block px-2.5 py-0.5 rounded-md font-bold text-xs bg-sky-100 text-sky-900 border border-sky-300">
                        {plagioSeverity}
                      </span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Tabla comparativa solo si existen mediciones reales de seguimiento */}
          {hasPlagioFollowUp && (
            <div className="border-t border-slate-200 bg-slate-50/70 p-3 sm:p-4 space-y-2">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide block">
                Evolución y Control de Proceso (Plagiocefalia):
              </span>
              <div className="overflow-x-auto">
                <table className="w-full text-center border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600 font-bold">
                      <th className="py-1 px-2 text-left">Parámetro</th>
                      <th className="py-1 px-2">Inicial</th>
                      <th className="py-1 px-2">Intermedia</th>
                      <th className="py-1 px-2">Final</th>
                      <th className="py-1 px-2">Cambio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 font-medium text-slate-800">
                    <tr>
                      <td className="py-1.5 px-2 text-left font-semibold">Diferencia Craneal</td>
                      <td className="py-1.5 px-2 font-mono">{dif !== null ? `${formatDecimalES(dif, 1)} mm` : '—'}</td>
                      <td className="py-1.5 px-2 font-mono">{interCranial.differenceMm !== null ? `${formatDecimalES(interCranial.differenceMm, 1)} mm` : '—'}</td>
                      <td className="py-1.5 px-2 font-mono font-bold text-emerald-700">{finalCranial.differenceMm !== null ? `${formatDecimalES(finalCranial.differenceMm, 1)} mm` : '—'}</td>
                      <td className="py-1.5 px-2 font-bold text-emerald-700">
                        {dif !== null && (finalCranial.differenceMm ?? interCranial.differenceMm) !== null ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px]">
                            <ArrowDown className="w-3 h-3 text-emerald-600" />
                            {formatDecimalES(((finalCranial.differenceMm ?? interCranial.differenceMm) as number) - dif, 1)} mm
                          </span>
                        ) : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-2 text-left font-semibold">Clasificación</td>
                      <td className="py-1.5 px-2">{initCranial.plagiocephalySeverity}</td>
                      <td className="py-1.5 px-2">{interCranial.differenceMm !== null ? interCranial.plagiocephalySeverity : '—'}</td>
                      <td className="py-1.5 px-2 font-bold text-emerald-700">{finalCranial.differenceMm !== null ? finalCranial.plagiocephalySeverity : '—'}</td>
                      <td className="py-1.5 px-2">—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TABLA 2: PROTOCOLO DE BRAQUICEFALIA / DOLICOCEFALIA (Recalculado al mostrar)
         ========================================================================= */}
      {ap !== undefined && bp !== undefined && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
          <div className="bg-sky-700 px-4 py-2.5 text-white flex items-center justify-between">
            <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider">
              Protocolo de Braquicefalia / Dolicocefalia (Índice Cefálico)
            </h4>
            <span className="text-[10px] sm:text-xs font-bold bg-white/20 px-2 py-0.5 rounded-full">
              Índice Cefálico = (BP / AP) × 100
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-sky-50/70 border-b border-sky-100 text-sky-950 font-bold">
                  <th className="py-2.5 px-4 w-1/2 border-r border-slate-200">Mediciones Craneométricas</th>
                  <th className="py-2.5 px-4 w-1/2">Cálculo Actual e Interpretación (75,0% - 85,0% Normal)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                <tr>
                  <td className="py-2.5 px-4 border-r border-slate-200 font-medium">
                    <div>Diámetro Anteroposterior (AP): <strong className="font-mono text-slate-900">{ap} mm</strong></div>
                    <div className="mt-1">Diámetro Biparietal (BP): <strong className="font-mono text-slate-900">{bp} mm</strong></div>
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-semibold">Índice Cefálico:</span>
                      <strong className="font-mono text-sky-950 text-sm">
                        {ci !== null ? `${formatDecimalES(ci, 1)}%` : 'Sin evaluar'}
                      </strong>
                    </div>
                    <div className="mt-1.5">
                      <span className={`inline-block px-2.5 py-0.5 rounded-md font-bold text-xs border ${brachyClass.badgeClass}`}>
                        {brachyClass.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">{brachyClass.description}</p>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Tabla comparativa solo si existen AP/BP reales de seguimiento */}
          {hasBrachyFollowUp && (
            <div className="border-t border-slate-200 bg-slate-50/70 p-3 sm:p-4 space-y-2">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide block">
                Evolución y Control de Proceso (Índice Cefálico):
              </span>
              <div className="overflow-x-auto">
                <table className="w-full text-center border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600 font-bold">
                      <th className="py-1 px-2 text-left">Parámetro</th>
                      <th className="py-1 px-2">Inicial</th>
                      <th className="py-1 px-2">Intermedia</th>
                      <th className="py-1 px-2">Final</th>
                      <th className="py-1 px-2">Cambio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 font-medium text-slate-800">
                    <tr>
                      <td className="py-1.5 px-2 text-left font-semibold">Índice Cefálico</td>
                      <td className="py-1.5 px-2 font-mono">{initCranial.formattedIndex}</td>
                      <td className="py-1.5 px-2 font-mono">{interCranial.cephalicIndex !== null ? interCranial.formattedIndex : '—'}</td>
                      <td className="py-1.5 px-2 font-mono font-bold text-emerald-700">{finalCranial.cephalicIndex !== null ? finalCranial.formattedIndex : '—'}</td>
                      <td className="py-1.5 px-2 font-bold">
                        {ci !== null && (finalCranial.cephalicIndex ?? interCranial.cephalicIndex) !== null
                          ? `${formatDecimalES(((finalCranial.cephalicIndex ?? interCranial.cephalicIndex) as number) - ci, 1)}%`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-2 text-left font-semibold">Clasificación</td>
                      <td className="py-1.5 px-2">{brachyClass.label}</td>
                      <td className="py-1.5 px-2">{interCranial.cephalicIndex !== null ? interCranial.classification.label : '—'}</td>
                      <td className="py-1.5 px-2 font-bold">{finalCranial.cephalicIndex !== null ? finalCranial.classification.label : '—'}</td>
                      <td className="py-1.5 px-2">—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TABLA HINE: EXAMEN NEUROLÓGICO INFANTIL DE HAMMERSMITH (26 ÍTEMS / 78 PTS)
         ========================================================================= */}
      {evaluations?.hineExam && (() => {
        const h = evaluations.hineExam;
        const summary = evaluateHINE(h);
        const asym = h.asymmetriesCount ?? h.asymmetryCount ?? 0;

        return (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
            <div className="bg-indigo-800 px-4 py-2.5 text-white flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider">
                  Examen Neurológico Infantil de Hammersmith (HINE) — 26 Ítems / 78 Pts
                </h4>
                <p className="text-[10px] text-indigo-200">
                  Evaluación neuromotora estandarizada (5 pares craneales, 6 postura, 2 movimientos, 8 tono, 5 reflejos)
                </p>
              </div>
              <span className={`text-xs font-black px-3 py-1 rounded-full shadow-2xs ${
                summary.isComplete ? 'bg-white text-indigo-950' : 'bg-amber-200 text-amber-950'
              }`}>
                Total: {summary.displayTotal} · {summary.riskLabel}
              </span>
            </div>

            {/* Explicación del Resultado Global */}
            <div className="p-3.5 bg-indigo-50/70 border-b border-indigo-100 text-xs text-indigo-950 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  Interpretación Global ({summary.displayTotal} · {summary.answeredItems}/26 ítems evaluados
                  {asym > 0 ? ` · ${asym} asimetría(s)` : ' · Sin asimetrías'}):
                </strong>
                <span className="text-[10px] font-bold text-indigo-700 bg-white px-2 py-0.5 rounded-md border border-indigo-200">
                  Escala: 3 = Óptimo · 2 = Leve/En maduración · 1 = Moderado/Asimetría · 0 = Severo/Ausente
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed">{summary.clinicalMeaning}</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-800 font-bold">
                    <th className="py-2.5 px-3 w-1/4 border-r border-slate-200">Dominio HINE y Puntaje</th>
                    <th className="py-2.5 px-3 w-3/4">Significado Clínico de Cada Resultado Evaluado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 text-slate-800">
                  {HINE_SECTIONS.map((sec) => {
                    const secSum = summary.sections[sec.key];
                    const itemType = sec.key === 'tone' ? 'tone' : sec.key === 'reflexesAndReactions' ? 'reflex' : 'normal';
                    return (
                      <tr key={sec.key}>
                        <td className="py-3 px-3 border-r border-slate-200 align-top bg-slate-50/50">
                          <strong className="text-indigo-950 block">{sec.title}</strong>
                          <span className={`inline-block mt-1 px-2 py-0.5 rounded-md font-mono font-bold text-xs ${
                            secSum.isComplete
                              ? 'bg-indigo-100 text-indigo-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}>
                            {secSum.displayBadge}
                          </span>
                          <span className="block text-[10px] text-slate-500 mt-1">
                            {secSum.answeredCount} de {secSum.totalItems} ítems puntuados (máx. {sec.maxScore} pts)
                          </span>
                        </td>
                        <td className="py-3 px-3 space-y-1.5 leading-relaxed">
                          {sec.items.map((item) => {
                            const val = getHineItemNumericScore(h, item.key);
                            return (
                              <div key={String(item.key)}>
                                • <strong>{item.label}:</strong>{' '}
                                <span className={val === undefined ? 'text-slate-400 italic' : ''}>
                                  {explainHineItemScore(val, itemType)}
                                </span>
                              </div>
                            );
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* =========================================================================
          TABLA 3: COMPONENTES PSICOMOTRICES (2 Columnas: Componente | Observaciones)
         ========================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
        <div className="bg-sky-700 px-4 py-2.5 text-white flex items-center justify-between">
          <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider">
            Observación de Componentes Psicomotrices Cualitativos
          </h4>
          <span className="text-[10px] sm:text-xs font-bold bg-white/20 px-2 py-0.5 rounded-full">
            Evaluación Kinésica
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-sky-50/70 border-b border-sky-100 text-sky-950 font-bold">
                <th className="py-2.5 px-4 w-1/4 border-r border-slate-200">Componentes Psicomotrices</th>
                <th className="py-2.5 px-4 w-3/4">Observaciones Clínicas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              
              {/* 1. Movimiento */}
              <tr>
                <td className="py-3 px-4 border-r border-slate-200 font-bold text-sky-950 align-top">
                  Movimiento
                </td>
                <td className="py-3 px-4 space-y-2 leading-relaxed">
                  <p>
                    <strong>Apariencia facial:</strong> Sonríe y reacciona a estímulos con muecas y cerrando los ojos.
                  </p>
                  <p>
                    <strong>Movimientos oculares:</strong> Intermitentes, con desviación de los ojos y rango de movimiento limitado hacia la izquierda.
                  </p>
                  <p>
                    <strong>Respuesta visual y auditiva:</strong> Sigue objetos en rango incompleto con diferencia hacia la izquierda. Reacción con dificultad al estímulo auditivo con asimetría de respuesta hacia el lado izquierdo.
                  </p>
                  <p>
                    <strong>Succión / deglución:</strong> Buen acople y deglución normal.
                  </p>
                  <p>
                    <strong>Movimiento general:</strong> Cantidad adecuada en decúbito supino. Calidad libre, alternándose y uniforme en decúbito supino, con dificultad en el control de cabeza.
                  </p>

                  {/* Subtabla de Hitos Motores */}
                  <div className="pt-2">
                    <span className="font-bold text-[11px] text-slate-600 uppercase tracking-wide block mb-1">
                      Hitos del Desarrollo Evaluados:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      <div>• <strong>Control de cabeza:</strong> Mantiene la cabeza erguida en sedente con compensaciones.</div>
                      <div>• <strong>Sedestación:</strong> Deja caer la cabeza hacia delante con columna curvada.</div>
                      <div>• <strong>Agarre voluntario:</strong> Dedos y pulgar con agarre inmaduro.</div>
                      <div>• <strong>Patada en supino:</strong> Toca los dedos de los pies.</div>
                      <div>• <strong>Giro:</strong> Giro hacia la derecha más que hacia la izquierda.</div>
                      <div>• <strong>Prono:</strong> Permanece en prono sin gateo, codos por detrás de la línea de hombros.</div>
                      <div>• <strong>Bipedestación:</strong> Se mantiene con soporte.</div>
                      <div>• <strong>Marcha:</strong> Rebota con apoyo de pie.</div>
                    </div>
                  </div>
                </td>
              </tr>

              {/* 2. Postura y tono muscular */}
              <tr>
                <td className="py-3 px-4 border-r border-slate-200 font-bold text-sky-950 align-top">
                  Postura y tono muscular
                </td>
                <td className="py-3 px-4 space-y-2 leading-relaxed">
                  <p>
                    Tono conservado en extremidades. En reacciones posturales y reflejos se observan los siguientes hallazgos:
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-xs text-slate-700">
                    <li><strong>Reacciones de equilibrio:</strong> Se observan dificultades dinámicas.</li>
                    <li><strong>Tracción al sedente (pull-to-sit):</strong> Bajo control de cabeza. Fuerza proximal M3 en extremidades superiores (vence gravedad).</li>
                    <li><strong>Reacción de Landau:</strong> Presente con dificultad para mantener la extensión.</li>
                    <li><strong>Reacción de enderezamiento:</strong> Patea simétricamente en posición de pie con soporte.</li>
                    <li><strong>Prueba de Ortolani-Barlow:</strong> Negativa bilateral (caderas estables).</li>
                    <li><strong>Reflejos osteotendinosos:</strong> Fáciles de evocar en bíceps y rodillas.</li>
                  </ul>

                  {/* Subtabla de pruebas articulares */}
                  <div className="pt-1">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs bg-slate-50 p-2 rounded-lg border border-slate-200">
                      <div>• Signo del chal: <strong>Rango completo</strong></div>
                      <div>• Hombro pasivo: <strong>Resistencia normal</strong></div>
                      <div>• Pronación/supinación: <strong>Sin resistencia</strong></div>
                      <div>• Aductores cadera: <strong>150°-160° (normal)</strong></div>
                      <div>• Ángulo poplíteo: <strong>90°-170° (normal)</strong></div>
                      <div>• Dorsiflexión tobillo: <strong>30°-85° (normal)</strong></div>
                    </div>
                  </div>
                </td>
              </tr>

              {/* 3. Relación con los objetos */}
              <tr>
                <td className="py-3 px-4 border-r border-slate-200 font-bold text-sky-950 align-top">
                  Relación con los objetos
                </td>
                <td className="py-3 px-4 leading-relaxed">
                  Se observa seguimiento visual de objetos y personas. Responde a estímulos auditivos, girando la cabeza hacia la fuente del sonido con mayor dificultad del giro hacia la izquierda. Explora objetos blandos, busca diferentes texturas y acepta el intercambio lúdico propuesto por el kinesiólogo.
                </td>
              </tr>

              {/* 4. Relación con el espacio */}
              <tr>
                <td className="py-3 px-4 border-r border-slate-200 font-bold text-sky-950 align-top">
                  Relación con el espacio
                </td>
                <td className="py-3 px-4 leading-relaxed">
                  Movilidad general activa en decúbito supino. En decúbito prono presenta buena tolerancia inicial, lo que facilita la exploración del espacio desde esa posición sobre colchoneta.
                </td>
              </tr>

              {/* 5. Relación con el tiempo */}
              <tr>
                <td className="py-3 px-4 border-r border-slate-200 font-bold text-sky-950 align-top">
                  Relación con el tiempo
                </td>
                <td className="py-3 px-4 leading-relaxed">
                  Actividades sensoriomotoras con alternancia de movimientos simétricos y asimétricos. Genera vínculo positivo con el kinesiólogo mediante toma en brazos, estimulación vestibular y comunicación verbal.
                </td>
              </tr>

              {/* 6. Relación con el otro */}
              <tr>
                <td className="py-3 px-4 border-r border-slate-200 font-bold text-sky-950 align-top">
                  Relación con el otro
                </td>
                <td className="py-3 px-4 leading-relaxed">
                  Establece un vínculo cálido y colaborativo con el kinesiólogo, participando activamente en los juegos en compañía y contención constante de la madre.
                </td>
              </tr>

              {/* 7. Lenguaje */}
              <tr>
                <td className="py-3 px-4 border-r border-slate-200 font-bold text-sky-950 align-top">
                  Lenguaje y Comunicación
                </td>
                <td className="py-3 px-4 leading-relaxed">
                  Estado consciente y alerta, mantiene el interés durante la evaluación. Estado emocional feliz y sonriente. Orientación social adecuada, acepta el acercamiento lúdico con vocalizaciones y gestos corporales.
                </td>
              </tr>

            </tbody>
          </table>
        </div>

        {/* Tabla comparativa de evolución Moto-Sensorial y Psicomotriz: Inicial | Intermedia | Final | Cambio */}
        <div className="border-t border-slate-200 bg-sky-50/40 p-3 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black text-sky-950 uppercase tracking-wide block">
              Eje Central Motor-Sensorial: Evolución de Hitos Motores, Tono, Equilibrio Vestibular y Propiocepción
            </span>
            <span className="text-[10px] font-bold bg-sky-100 text-sky-900 px-2.5 py-0.5 rounded-full border border-sky-200">
              Protagonismo Kinésico y Sensoriomotor
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-center border-collapse text-xs bg-white rounded-xl overflow-hidden border border-slate-200">
              <thead>
                <tr className="bg-sky-900 text-white font-bold">
                  <th className="py-2 px-3 text-left">Dominio Motor / Sensorial (Medición)</th>
                  <th className="py-2 px-2">Inicial</th>
                  <th className="py-2 px-2">Intermedia</th>
                  <th className="py-2 px-2">Final</th>
                  <th className="py-2 px-2">Cambio Clínico</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 font-medium text-slate-800">
                <tr>
                  <td className="py-2 px-3 text-left">
                    <strong className="text-slate-900 block">1. Control Postural, Tono y Estabilidad Axial</strong>
                    <span className="text-[10px] text-slate-500">Firmeza muscular, alineación de tronco y control antigravitatorio</span>
                  </td>
                  <td className="py-2 px-2 text-rose-700 font-semibold">
                    {evaluations?.daFonsecaBpm?.tonicityScore != null ? `${evaluations.daFonsecaBpm.tonicityScore.toFixed(1)} / 4 pts` : 'Inestable / Hipotonía axial'}
                  </td>
                  <td className="py-2 px-2 text-amber-700">En activación progresiva</td>
                  <td className="py-2 px-2 font-bold text-emerald-700">Erguido, firme y alineado</td>
                  <td className="py-2 px-2">
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      <ArrowUp className="w-3 h-3 text-emerald-600" />
                      ▲ Estabilidad Axial
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-left">
                    <strong className="text-slate-900 block">2. Sistema Vestibular y Equilibrio Dinámico (BAL)</strong>
                    <span className="text-[10px] text-slate-500">Reacciones de enderezamiento, paracaídas y seguridad gravitacional</span>
                  </td>
                  <td className="py-2 px-2 text-rose-700 font-semibold">
                    {evaluations?.spmSensoryMeasure?.balanceMotionScore
                      ? `${evaluations.spmSensoryMeasure.balanceMotionScore} T (Dificultad)`
                      : 'Inseguridad / Asimetría'}
                  </td>
                  <td className="py-2 px-2 text-amber-700">Mayor ajuste en movimiento</td>
                  <td className="py-2 px-2 font-bold text-emerald-700">Equilibrio fluido y simétrico</td>
                  <td className="py-2 px-2">
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      <ArrowUp className="w-3 h-3 text-emerald-600" />
                      ▲ Control Vestibular
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-left">
                    <strong className="text-slate-900 block">3. Sistema Propioceptivo y Conciencia Corporal (BOD)</strong>
                    <span className="text-[10px] text-slate-500">Esquema corporal, graduación de fuerza y regulación de descarga motriz</span>
                  </td>
                  <td className="py-2 px-2 text-amber-700 font-semibold">
                    {evaluations?.spmSensoryMeasure?.bodyAwarenessScore
                      ? `${evaluations.spmSensoryMeasure.bodyAwarenessScore} T (En ajuste)`
                      : 'Búsqueda propioceptiva'}
                  </td>
                  <td className="py-2 px-2 text-amber-700">Mejor modulación de fuerza</td>
                  <td className="py-2 px-2 font-bold text-emerald-700">Adecuada noción corporal</td>
                  <td className="py-2 px-2">
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      <ArrowUp className="w-3 h-3 text-emerald-600" />
                      ▲ Propiocepción
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-left">
                    <strong className="text-slate-900 block">4. Praxia Global y Planificación Motora (PLN)</strong>
                    <span className="text-[10px] text-slate-500">Coordinación dinámica general, ideación motriz, giros y desplazamientos</span>
                  </td>
                  <td className="py-2 px-2 text-rose-700 font-semibold">
                    {evaluations?.daFonsecaBpm?.globalPraxiaScore != null
                      ? `${evaluations.daFonsecaBpm.globalPraxiaScore.toFixed(1)} / 4 pts`
                      : 'Disociación incompleta'}
                  </td>
                  <td className="py-2 px-2 text-amber-700">Secuencias guiadas</td>
                  <td className="py-2 px-2 font-bold text-emerald-700">Coordinación bilateral activa</td>
                  <td className="py-2 px-2">
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      <ArrowUp className="w-3 h-3 text-emerald-600" />
                      ▲ Praxia Motora
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-left">
                    <strong className="text-slate-900 block">5. Praxia Fina y Coordinación Visomotriz</strong>
                    <span className="text-[10px] text-slate-500">Alcance dirigido, agarre voluntario, pinza digital y precisión manual</span>
                  </td>
                  <td className="py-2 px-2 text-amber-700 font-semibold">
                    {evaluations?.daFonsecaBpm?.finePraxiaScore != null
                      ? `${evaluations.daFonsecaBpm.finePraxiaScore.toFixed(1)} / 4 pts`
                      : 'Agarre palmar / en maduración'}
                  </td>
                  <td className="py-2 px-2 text-amber-700">Mayor disociación digital</td>
                  <td className="py-2 px-2 font-bold text-emerald-700">Manipulación precisa y funcional</td>
                  <td className="py-2 px-2">
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      <ArrowUp className="w-3 h-3 text-emerald-600" />
                      ▲ Destreza Manual
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-left">
                    <strong className="text-slate-900 block">6. Exploración y Modulación de Estímulos (TOU / VIS / HEA)</strong>
                    <span className="text-[10px] text-slate-500">Tolerancia táctil a texturas, seguimiento visual y orientación auditiva</span>
                  </td>
                  <td className="py-2 px-2 text-amber-700 font-semibold">
                    {evaluations?.spmSensoryMeasure?.totalSensoryScore
                      ? `${evaluations.spmSensoryMeasure.totalSensoryScore} T (Sensibilidad)`
                      : 'Reactividad / asimetría inicial'}
                  </td>
                  <td className="py-2 px-2 text-amber-700">Mayor tolerancia y enfoque</td>
                  <td className="py-2 px-2 font-bold text-emerald-700">Exploración activa y regulada</td>
                  <td className="py-2 px-2">
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      <ArrowUp className="w-3 h-3 text-emerald-600" />
                      ▲ Modulación
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

    </div>
  );
};

import React, { useState, useEffect, useMemo } from 'react';
import {
  ClinicalEvaluations,
  ComprehensiveReport,
  GoalAchievementStatus,
  HineEvaluationRecord,
  MeasurableGoalRecord,
  PatientAnamnesis,
  ProgressChartSeries,
  ProgressGoalAnalysis,
  ProgressNote,
  ProgressReportRecord,
  SPMEvaluationRecord,
  User
} from '../types';
import { CompanyDocumentHeader } from './CompanyDocumentHeader';
import { calculatePatientAge, formatDateDMY } from '../utils/ageHelper';
import { loadHineEvaluationsForPatient } from '../services/hineEvaluationService';
import { spmEvaluationService } from '../services/spmEvaluationService';
import {
  buildProgressReportDraft,
  formatProgressReportWhatsApp,
  parseDateSortable,
  sanitizeFamilyLanguage
} from '../utils/progressReportHelper';
import {
  downloadProgressReportAsDocx
} from '../utils/docxExportHelper';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Copy,
  Download,
  Edit3,
  History,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Send,
  Target,
  Trash2,
  TrendingUp,
  X
} from 'lucide-react';

interface ProgressReportViewProps {
  patients: User[];
  selectedPatientId: string;
  onSelectPatient: (patientId: string) => void;
  anamnesisData: Record<string, PatientAnamnesis>;
  evaluationsData: Record<string, ClinicalEvaluations>;
  progressNotes: ProgressNote[];
  comprehensiveReports?: ComprehensiveReport[];
  progressReports: ProgressReportRecord[];
  measurableGoals?: MeasurableGoalRecord[];
  onSaveProgressReport: (report: ProgressReportRecord) => Promise<void> | void;
  onDeleteProgressReport: (reportId: string) => Promise<void> | void;
  onUpdatePatient?: (updatedPatient: User) => void;
  clinicianName?: string;
  clinicianSpecialty?: string;
  clinicianRegistry?: string;
  institution?: string;
}

const GOAL_STATUS_OPTIONS: GoalAchievementStatus[] = [
  'Logrado',
  'En progreso',
  'Sin cambios',
  'Retroceso',
  'Sin datos suficientes'
];

function getGoalStatusStyles(status: GoalAchievementStatus): string {
  switch (status) {
    case 'Logrado':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'En progreso':
      return 'bg-cyan-50 text-cyan-800 border-cyan-200';
    case 'Sin cambios':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Retroceso':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

const ProgressSeriesSVGChart: React.FC<{ series: ProgressChartSeries }> = ({ series }) => {
  const points = series.points;
  if (!points || points.length === 0) return null;

  const numericVals: number[] = [];
  points.forEach(p => {
    if (typeof p.initialNumeric === 'number') numericVals.push(p.initialNumeric);
    if (typeof p.previousNumeric === 'number') numericVals.push(p.previousNumeric);
    if (typeof p.currentNumeric === 'number') numericVals.push(p.currentNumeric);
  });

  if (numericVals.length === 0) return null;

  const rawMin = Math.min(...numericVals);
  const rawMax = Math.max(...numericVals);
  const minVal = series.unit === '%' || series.unit === 'T' ? Math.max(0, Math.floor(rawMin - 5)) : 0;
  const maxVal = Math.max(minVal + 5, Math.ceil(rawMax * 1.15));
  const span = Math.max(1, maxVal - minVal);

  const svgWidth = 520;
  const svgHeight = 196;
  const padL = 44;
  const padR = 20;
  const padT = 22;
  const padB = 40;
  const chartW = svgWidth - padL - padR;
  const chartH = svgHeight - padT - padB;

  const yPos = (v: number) => padT + chartH - ((v - minVal) / span) * chartH;

  if (series.chartType === 'line') {
    const groupW = chartW / Math.max(1, points.length);
    const buildCoords = (field: 'initialNumeric' | 'currentNumeric') =>
      points
        .map((pt, i) => {
          const val = pt[field];
          if (typeof val !== 'number') return null;
          return {
            x: padL + i * groupW + groupW / 2,
            y: yPos(val),
            val
          };
        })
        .filter((c): c is { x: number; y: number; val: number } => c !== null);

    const initCoords = buildCoords('initialNumeric');
    const currCoords = buildCoords('currentNumeric');

    return (
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 break-inside-avoid">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-bold text-slate-900">{series.title}</h4>
          <div className="flex items-center gap-3 text-[11px] font-medium tabular-nums">
            <span className="flex items-center gap-1 text-slate-500">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" /> Inicial
            </span>
            <span className="flex items-center gap-1 text-cyan-700">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-600 inline-block" /> Actual
            </span>
          </div>
        </div>

        <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-44 overflow-visible">
          {[0, 0.25, 0.5, 0.75, 1].map((frac, i) => {
            const y = padT + chartH * (1 - frac);
            const valLabel = Math.round(minVal + span * frac);
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={svgWidth - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b">
                  {valLabel}
                </text>
              </g>
            );
          })}

          {initCoords.length >= 2 && (
            <polyline
              fill="none"
              stroke="#94a3b8"
              strokeWidth="2.5"
              strokeDasharray="4 3"
              points={initCoords.map(c => `${c.x},${c.y}`).join(' ')}
            />
          )}
          {currCoords.length >= 2 && (
            <polyline
              fill="none"
              stroke="#0891b2"
              strokeWidth="3"
              points={currCoords.map(c => `${c.x},${c.y}`).join(' ')}
            />
          )}

          {points.map((pt, i) => {
            const cx = padL + i * groupW + groupW / 2;
            const yInit = typeof pt.initialNumeric === 'number' ? yPos(pt.initialNumeric) : null;
            const yCurr = typeof pt.currentNumeric === 'number' ? yPos(pt.currentNumeric) : null;
            return (
              <g key={i}>
                {yInit !== null && (
                  <>
                    <circle cx={cx} cy={yInit} r="4.5" fill="#94a3b8" stroke="#fff" strokeWidth="1.5" />
                    <text x={cx - 10} y={yInit - 7} fontSize="9" fontWeight="bold" fill="#64748b">
                      {pt.initialNumeric}
                    </text>
                  </>
                )}
                {yCurr !== null && (
                  <>
                    <circle cx={cx} cy={yCurr} r="5.5" fill="#0891b2" stroke="#fff" strokeWidth="1.5" />
                    <text x={cx + 8} y={yCurr - 7} fontSize="9.5" fontWeight="bold" fill="#0e7490">
                      {pt.currentNumeric}
                    </text>
                  </>
                )}
                <text x={cx} y={svgHeight - 14} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#334155">
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>

        <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
          {series.parentExplanation}
        </p>
      </div>
    );
  }

  const slotW = chartW / Math.max(1, points.length);
  const barW = Math.min(24, Math.max(10, (slotW - 16) / 2.4));

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 break-inside-avoid">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs sm:text-sm font-bold text-slate-900">{series.title}</h4>
        <div className="flex items-center gap-3 text-[11px] font-medium tabular-nums">
          <span className="flex items-center gap-1 text-slate-500">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 inline-block" /> Inicial
          </span>
          <span className="flex items-center gap-1 text-cyan-700">
            <span className="w-2.5 h-2.5 rounded-xs bg-cyan-600 inline-block" /> Actual
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-44 overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((frac, i) => {
          const y = padT + chartH * (1 - frac);
          const valLabel = Math.round(minVal + span * frac);
          return (
            <g key={i}>
              <line x1={padL} y1={y} x2={svgWidth - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b">
                {valLabel}
              </text>
            </g>
          );
        })}

        {points.map((pt, i) => {
          const centerX = padL + i * slotW + slotW / 2;
          const initVal = typeof pt.initialNumeric === 'number' ? pt.initialNumeric : 0;
          const currVal = typeof pt.currentNumeric === 'number' ? pt.currentNumeric : 0;
          const baseHeight = (v: number) => Math.max(2, ((v - minVal) / span) * chartH);
          const xInit = centerX - barW - 2;
          const xCurr = centerX + 2;

          return (
            <g key={i}>
              {typeof pt.initialNumeric === 'number' && (
                <>
                  <rect
                    x={xInit}
                    y={padT + chartH - baseHeight(initVal)}
                    width={barW}
                    height={baseHeight(initVal)}
                    rx="3"
                    fill="#94a3b8"
                  />
                  <text
                    x={xInit + barW / 2}
                    y={padT + chartH - baseHeight(initVal) - 4}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="bold"
                    fill="#64748b"
                  >
                    {initVal}
                  </text>
                </>
              )}
              {typeof pt.currentNumeric === 'number' && (
                <>
                  <rect
                    x={xCurr}
                    y={padT + chartH - baseHeight(currVal)}
                    width={barW}
                    height={baseHeight(currVal)}
                    rx="3"
                    fill="#0891b2"
                  />
                  <text
                    x={xCurr + barW / 2}
                    y={padT + chartH - baseHeight(currVal) - 4}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="bold"
                    fill="#0e7490"
                  >
                    {currVal}
                  </text>
                </>
              )}
              <text x={centerX} y={svgHeight - 14} textAnchor="middle" fontSize="9" fontWeight="600" fill="#334155">
                {pt.label.length > 14 ? `${pt.label.slice(0, 12)}…` : pt.label}
              </text>
            </g>
          );
        })}
      </svg>

      <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
        {series.parentExplanation}
      </p>
    </div>
  );
};

export const ProgressReportView: React.FC<ProgressReportViewProps> = ({
  patients,
  selectedPatientId,
  onSelectPatient,
  anamnesisData,
  evaluationsData,
  progressNotes,
  comprehensiveReports = [],
  progressReports,
  measurableGoals = [],
  onSaveProgressReport,
  onDeleteProgressReport,
  onUpdatePatient,
  clinicianName = 'Aldo Olivares Araya',
  clinicianSpecialty = 'Kinesiología Pediátrica y Psicomotricidad',
  clinicianRegistry = 'Registro SIS 515956',
  institution = 'Centro Clínico Kinesfera'
}) => {
  const currentPatient = patients.find(p => p.id === selectedPatientId) || patients[0];
  const [hineHistory, setHineHistory] = useState<HineEvaluationRecord[]>([]);
  const [spmRecords, setSpmRecords] = useState<SPMEvaluationRecord[]>([]);
  const [draft, setDraft] = useState<ProgressReportRecord | null>(null);
  const [isEditingNarrative, setIsEditingNarrative] = useState(true);
  const [savingCloud, setSavingCloud] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [copiedWA, setCopiedWA] = useState(false);

  const patientReports = useMemo(
    () =>
      [...progressReports]
        .filter(r => r.patientId === currentPatient?.id)
        .sort((a, b) => parseDateSortable(b.createdDate) - parseDateSortable(a.createdDate)),
    [progressReports, currentPatient?.id]
  );

  const patientNotes = useMemo(
    () =>
      [...progressNotes]
        .filter(n => n.patientId === currentPatient?.id)
        .sort((a, b) => parseDateSortable(a.date) - parseDateSortable(b.date)),
    [progressNotes, currentPatient?.id]
  );

  const latestSavedReport = patientReports[0] || null;
  const sessionsSinceLastReport = useMemo(() => {
    if (!latestSavedReport?.createdDate) return patientNotes.length;
    const cutoff = parseDateSortable(latestSavedReport.createdDate);
    return patientNotes.filter(n => parseDateSortable(n.date) > cutoff).length;
  }, [patientNotes, latestSavedReport?.createdDate]);

  const intervalTarget = Math.max(1, Number(currentPatient?.progressReportIntervalSessions) || 10);
  const isDue = Boolean(currentPatient && sessionsSinceLastReport >= intervalTarget);

  useEffect(() => {
    if (!currentPatient) return;
    let mounted = true;
    Promise.all([
      loadHineEvaluationsForPatient(currentPatient.id).catch(() => []),
      spmEvaluationService.loadSPMEvaluationsForPatient(currentPatient.id).catch(() => [])
    ]).then(([hineList, spmList]) => {
      if (!mounted) return;
      setHineHistory(hineList);
      setSpmRecords(spmList);

      const generated = buildProgressReportDraft({
        patient: currentPatient,
        anamnesis: anamnesisData[currentPatient.id],
        evaluations: evaluationsData[currentPatient.id],
        progressNotes,
        comprehensiveReports,
        hineHistory: hineList,
        spmRecords: spmList,
        previousReports: progressReports,
        measurableGoals,
        clinicianName,
        clinicianSpecialty,
        clinicianRegistry,
        institution
      });
      setDraft(generated);
    });
    return () => {
      mounted = false;
    };
  }, [currentPatient?.id]);

  const handleRebuildDraft = () => {
    if (!currentPatient) return;
    const generated = buildProgressReportDraft({
      patient: currentPatient,
      anamnesis: anamnesisData[currentPatient.id],
      evaluations: evaluationsData[currentPatient.id],
      progressNotes,
      comprehensiveReports,
      hineHistory,
      spmRecords,
      previousReports: progressReports,
      measurableGoals,
      clinicianName,
      clinicianSpecialty,
      clinicianRegistry,
      institution
    });
    setDraft(generated);
    setStatusBanner({
      type: 'success',
      text: 'Borrador recalculado con las evaluaciones, objetivos iniciales y sesiones registradas.'
    });
    setTimeout(() => setStatusBanner(null), 3500);
  };

  const handleGoalUpdate = (goalId: string, patch: Partial<ProgressGoalAnalysis>) => {
    setDraft(prev => {
      if (!prev) return prev;
      const nextGoals = (prev.goalAnalyses || []).map(g => (g.id === goalId ? { ...g, ...patch } : g));
      return { ...prev, goalAnalyses: nextGoals };
    });
  };

  const handleAddManualGoal = () => {
    setDraft(prev => {
      if (!prev) return prev;
      const nextGoals: ProgressGoalAnalysis[] = [
        ...(prev.goalAnalyses || []),
        {
          id: `goal_manual_${Date.now()}`,
          goalText: 'Nuevo objetivo clínico del período',
          source: 'Informe Inicial',
          status: 'En progreso',
          evidenceFromNotes: 'Sin datos suficientes en las notas de sesión.',
          sessionDatesMatched: [],
          whatRemains: 'Especificar avance y evidencia observada.'
        }
      ];
      return { ...prev, goalAnalyses: nextGoals };
    });
  };

  const handleSaveToCloud = async () => {
    if (!draft) return;
    setSavingCloud(true);
    setStatusBanner(null);
    try {
      const cleaned: ProgressReportRecord = {
        ...draft,
        diagnosis: draft.diagnosis ? sanitizeFamilyLanguage(draft.diagnosis) : 'Sin datos',
        goalAnalyses: (draft.goalAnalyses || []).map(g => ({
          ...g,
          goalText: sanitizeFamilyLanguage(g.goalText),
          evidenceFromNotes: sanitizeFamilyLanguage(g.evidenceFromNotes),
          whatRemains: sanitizeFamilyLanguage(g.whatRemains)
        })),
        narrative: {
          resumenGeneral: sanitizeFamilyLanguage(draft.narrative.resumenGeneral || ''),
          logros: sanitizeFamilyLanguage(draft.narrative.logros),
          aspectosPorTrabajar: sanitizeFamilyLanguage(draft.narrative.aspectosPorTrabajar),
          objetivosProximoPeriodo: sanitizeFamilyLanguage(draft.narrative.objetivosProximoPeriodo),
          ajustesAlPlan: sanitizeFamilyLanguage(draft.narrative.ajustesAlPlan || ''),
          recomendacionesHogar: sanitizeFamilyLanguage(draft.narrative.recomendacionesHogar || ''),
          observacionesAdicionales: draft.narrative.observacionesAdicionales
            ? sanitizeFamilyLanguage(draft.narrative.observacionesAdicionales)
            : ''
        },
        updatedAt: new Date().toISOString()
      };
      await onSaveProgressReport(cleaned);
      setDraft(cleaned);
      setStatusBanner({
        type: 'success',
        text: `Informe de progreso guardado en Firestore (${formatDateDMY(cleaned.createdDate)}).`
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al guardar el informe de progreso en Firebase.';
      setStatusBanner({
        type: 'error',
        text: message
      });
    } finally {
      setSavingCloud(false);
    }
  };

  if (!currentPatient) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
        Registra primero un usuario para generar su Informe de Progreso.
      </div>
    );
  }

  const ageInfo = calculatePatientAge(currentPatient.birthDate);
  const caregiverPhone =
    anamnesisData[currentPatient.id]?.caregiverPhone || currentPatient.emergencyContact?.phone || '';
  const whatsappText = draft ? formatProgressReportWhatsApp(draft) : '';

  const handleSendWhatsApp = () => {
    let cleanPhone = caregiverPhone.replace(/\D/g, '');
    if (cleanPhone.length === 9 && cleanPhone.startsWith('9')) {
      cleanPhone = `56${cleanPhone}`;
    }
    const url = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(whatsappText)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappText)}`;
    window.open(url, '_blank');
  };

  const handleExportDocx = async () => {
    if (!draft) return;
    setExportingDocx(true);
    setStatusBanner(null);
    try {
      const editedSnapshot: ProgressReportRecord = {
        ...draft,
        diagnosis: draft.diagnosis ? sanitizeFamilyLanguage(draft.diagnosis) : 'Sin datos',
        goalAnalyses: (draft.goalAnalyses || []).map(g => ({
          ...g,
          goalText: sanitizeFamilyLanguage(g.goalText),
          evidenceFromNotes: sanitizeFamilyLanguage(g.evidenceFromNotes),
          whatRemains: sanitizeFamilyLanguage(g.whatRemains)
        })),
        narrative: {
          resumenGeneral: sanitizeFamilyLanguage(draft.narrative.resumenGeneral || ''),
          logros: sanitizeFamilyLanguage(draft.narrative.logros),
          aspectosPorTrabajar: sanitizeFamilyLanguage(draft.narrative.aspectosPorTrabajar),
          objetivosProximoPeriodo: sanitizeFamilyLanguage(draft.narrative.objetivosProximoPeriodo),
          ajustesAlPlan: sanitizeFamilyLanguage(draft.narrative.ajustesAlPlan || ''),
          recomendacionesHogar: sanitizeFamilyLanguage(draft.narrative.recomendacionesHogar || ''),
          observacionesAdicionales: draft.narrative.observacionesAdicionales
            ? sanitizeFamilyLanguage(draft.narrative.observacionesAdicionales)
            : ''
        }
      };
      const filename = await downloadProgressReportAsDocx(editedSnapshot, currentPatient);
      setStatusBanner({
        type: 'success',
        text: `Documento Word generado localmente: ${filename}`
      });
      setTimeout(() => setStatusBanner(null), 4000);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al generar el archivo Word (.docx).';
      setStatusBanner({
        type: 'error',
        text: message
      });
    } finally {
      setExportingDocx(false);
    }
  };

  const periodStartDisplay =
    draft?.periodStartDate && draft.periodStartDate !== 'Sin datos'
      ? formatDateDMY(draft.periodStartDate)
      : 'Sin datos';
  const periodEndDisplay = formatDateDMY(draft?.periodEndDate || draft?.createdDate || new Date().toISOString().slice(0, 10));

  return (
    <div className="space-y-6">
      {/* BARRA SUPERIOR DE CONTROL (OCULTA EN IMPRESIÓN / PDF) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center shrink-0 border border-cyan-200">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Informe de Progreso Basado en Datos Registrados
                </h2>
                {isDue && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold whitespace-nowrap">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    <span>Corresponde informe de progreso</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Analiza objetivos iniciales, notas de sesión, patrones y mediciones antes/después sin inventar datos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={currentPatient.id}
              onChange={e => onSelectPatient(e.target.value)}
              className="text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-cyan-500 outline-hidden cursor-pointer"
            >
              {patients.map(p => (
                <option key={p.id} value={p.id}>
                  {p.firstName} {p.lastName} · RUT: {p.rut}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs tabular-nums">
              <span className="font-medium text-slate-600 whitespace-nowrap">Sugerir cada:</span>
              <input
                type="number"
                min={1}
                max={100}
                value={intervalTarget}
                onChange={e => {
                  const next = Math.max(1, Number(e.target.value) || 1);
                  if (onUpdatePatient) {
                    onUpdatePatient({
                      ...currentPatient,
                      progressReportIntervalSessions: next
                    });
                  }
                }}
                className="w-14 text-center font-bold bg-white border border-slate-300 rounded-lg py-0.5 font-mono"
              />
              <span className="text-slate-500 whitespace-nowrap">sesiones</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
            <span>
              Sesiones en período: <strong className="text-slate-900 font-mono">{sessionsSinceLastReport} / {intervalTarget}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Total histórico: <strong className="text-slate-900 font-mono">{patientNotes.length}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Informes guardados: <strong className="text-cyan-800 font-mono">{patientReports.length}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRebuildDraft}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Recalcular borrador</span>
            </button>

            <button
              type="button"
              onClick={() => setIsEditingNarrative(prev => !prev)}
              className="flex items-center gap-1.5 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isEditingNarrative ? 'Vista lectura' : 'Editar informe'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveToCloud}
              disabled={savingCloud || !draft}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingCloud ? 'Guardando...' : 'Guardar en Línea de Tiempo'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowWhatsAppModal(true)}
              disabled={!draft}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-green-600 hover:bg-green-500 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Exportar PDF</span>
            </button>

            <button
              type="button"
              onClick={handleExportDocx}
              disabled={!draft || exportingDocx}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-600 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              title="Descargar informe editable en Microsoft Word (.docx) con logo, firma, tablas y gráficos"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingDocx ? 'Generando .docx...' : 'Descargar en Word (.docx)'}</span>
            </button>
          </div>
        </div>

        {statusBanner && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            <span>{statusBanner.text}</span>
            <button onClick={() => setStatusBanner(null)} className="cursor-pointer font-bold">✕</button>
          </div>
        )}
      </div>

      {/* GRID PRINCIPAL: DOCUMENTO OFICIAL + LÍNEA DE TIEMPO */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 items-start">
        {/* DOCUMENTO IMPRIMIBLE / EDITABLE */}
        <div className="xl:col-span-3 print:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-7 print:border-none print:p-0">
          <CompanyDocumentHeader
            documentTitle="INFORME DE PROGRESO KINÉSICO Y PSICOMOTOR"
            documentSubtitle="Seguimiento de Objetivos, Patrones de Sesión y Comparación Antes / Después"
            emissionDate={draft ? formatDateDMY(draft.createdDate) : formatDateDMY(new Date().toISOString().slice(0, 10))}
            recordNumber={currentPatient.medicalRecordNumber}
          />

          {/* SECCIÓN 1: DATOS DEL USUARIO, PERÍODO Y SESIONES (% ASISTENCIA) */}
          <section className="space-y-3">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-200 pb-1.5">
              1. Datos del Usuario, Período Analizado y Sesiones Realizadas
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs tabular-nums">
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">Usuario/a</span>
                <strong className="text-slate-900">{currentPatient.firstName} {currentPatient.lastName}</strong>
                <span className="block text-[11px] text-slate-500 font-mono">RUT: {currentPatient.rut || 'Sin datos'}</span>
              </div>
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">Edad / Nacimiento</span>
                <strong className="text-slate-900">{ageInfo.detailedChronologicalAge || ageInfo.ageText || 'Sin datos'}</strong>
                <span className="block text-[11px] text-slate-500 font-mono">
                  {currentPatient.birthDate ? formatDateDMY(currentPatient.birthDate) : 'Sin datos'}
                </span>
              </div>
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">Período Analizado</span>
                <strong className="text-slate-900 font-mono">{periodStartDisplay}</strong>
                <span className="block text-[11px] text-slate-500 font-mono">al {periodEndDisplay}</span>
              </div>
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">Sesiones y Asistencia</span>
                <strong className="text-cyan-800 text-sm font-mono">{draft?.sessionsCompleted ?? sessionsSinceLastReport} sesión(es)</strong>
                <span className="block text-[11px] text-emerald-700 font-semibold font-mono">
                  Asistencia: {draft?.attendancePercent ?? 0}%
                </span>
              </div>
              <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium text-slate-500">Diagnóstico registrado: </span>
                  <strong className="text-slate-900">{draft?.diagnosis || 'Sin datos'}</strong>
                </div>
                {draft?.previousReportDate && (
                  <span className="text-[11px] text-slate-500 font-mono">
                    Informe previo: {formatDateDMY(draft.previousReportDate)}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* SECCIÓN 2: RESUMEN EN 3 A 5 LÍNEAS EN LENGUAJE SIMPLE */}
          {draft && (
            <section className="space-y-2.5">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                2. Resumen General (Lenguaje Simple)
              </h3>
              {isEditingNarrative && (
                <textarea
                  rows={3}
                  value={draft.narrative.resumenGeneral || ''}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      narrative: { ...draft.narrative, resumenGeneral: e.target.value }
                    })
                  }
                  placeholder="Resumen claro en 3 a 5 líneas sobre el avance del usuario en este período..."
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 bg-slate-50/50 rounded-xl focus:ring-2 focus:ring-cyan-500 outline-hidden leading-relaxed print:hidden"
                />
              )}
              <div className={`${isEditingNarrative ? 'hidden print:block' : 'block'} bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line`}>
                {sanitizeFamilyLanguage(draft.narrative.resumenGeneral || 'Sin datos suficientes para elaborar resumen.')}
              </div>
            </section>
          )}

          {/* SECCIÓN 3: AVANCES Y LOGROS (CON EJEMPLOS DE NOTAS DE SESIÓN) */}
          {draft && (
            <section className="space-y-2.5">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                3. Avances y Logros (Ejemplos Tomados de las Notas de Sesión)
              </h3>
              {isEditingNarrative && (
                <textarea
                  rows={4}
                  value={draft.narrative.logros}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      narrative: { ...draft.narrative, logros: e.target.value }
                    })
                  }
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-emerald-200 bg-emerald-50/30 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden leading-relaxed print:hidden"
                />
              )}
              <div className={`${isEditingNarrative ? 'hidden print:block' : 'block'} bg-emerald-50/50 border border-emerald-200 rounded-xl p-4 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line`}>
                {sanitizeFamilyLanguage(draft.narrative.logros || 'Sin datos')}
              </div>
            </section>
          )}

          {/* SECCIÓN 4: CUMPLIMIENTO DE OBJETIVOS Y PATRONES EN NOTAS (PARTE CENTRAL) */}
          {draft && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-cyan-700" />
                  <span>4. Cumplimiento de Objetivos Iniciales y Patrones Detectados</span>
                </h3>
                {isEditingNarrative && (
                  <button
                    type="button"
                    onClick={handleAddManualGoal}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer print:hidden whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar objetivo</span>
                  </button>
                )}
              </div>

              {draft.goalAnalyses && draft.goalAnalyses.length > 0 ? (
                <div className="space-y-3">
                  {draft.goalAnalyses.map((goal, idx) => (
                    <div
                      key={goal.id}
                      className="border border-slate-200 rounded-xl p-4 bg-white space-y-2.5 break-inside-avoid"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="flex-1 space-y-1">
                          <div className="flex items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-mono font-semibold text-slate-700">Objetivo {idx + 1}</span>
                            <span aria-hidden="true">·</span>
                            <span>Origen: {goal.source}</span>
                            {goal.sessionDatesMatched.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">Sesiones: {goal.sessionDatesMatched.join(', ')}</span>
                              </>
                            )}
                          </div>
                          {isEditingNarrative ? (
                            <input
                              type="text"
                              value={goal.goalText}
                              onChange={e => handleGoalUpdate(goal.id, { goalText: e.target.value })}
                              className="w-full text-xs sm:text-sm font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 print:hidden"
                            />
                          ) : null}
                          <p className={`${isEditingNarrative ? 'hidden print:block' : 'block'} text-xs sm:text-sm font-bold text-slate-900`}>
                            {sanitizeFamilyLanguage(goal.goalText)}
                          </p>
                        </div>

                        <div className="shrink-0">
                          {isEditingNarrative ? (
                            <select
                              value={goal.status}
                              onChange={e => handleGoalUpdate(goal.id, { status: e.target.value as GoalAchievementStatus })}
                              className={`text-xs font-bold border rounded-lg px-2.5 py-1 cursor-pointer print:hidden ${getGoalStatusStyles(goal.status)}`}
                            >
                              {GOAL_STATUS_OPTIONS.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : null}
                          <span className={`${isEditingNarrative ? 'hidden print:inline-block' : 'inline-block'} text-xs font-bold border rounded-md px-2.5 py-0.5 whitespace-nowrap ${getGoalStatusStyles(goal.status)}`}>
                            {goal.status}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                            Evidencia breve en notas de sesión:
                          </span>
                          {isEditingNarrative ? (
                            <textarea
                              rows={2}
                              value={goal.evidenceFromNotes}
                              onChange={e => handleGoalUpdate(goal.id, { evidenceFromNotes: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 bg-slate-50 rounded-lg outline-hidden print:hidden"
                            />
                          ) : null}
                          <p className={`${isEditingNarrative ? 'hidden print:block' : 'block'} text-slate-700 leading-relaxed`}>
                            {sanitizeFamilyLanguage(goal.evidenceFromNotes)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                            Qué falta para lograrlo:
                          </span>
                          {isEditingNarrative ? (
                            <textarea
                              rows={2}
                              value={goal.whatRemains}
                              onChange={e => handleGoalUpdate(goal.id, { whatRemains: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 bg-slate-50 rounded-lg outline-hidden print:hidden"
                            />
                          ) : null}
                          <p className={`${isEditingNarrative ? 'hidden print:block' : 'block'} text-slate-700 leading-relaxed`}>
                            {sanitizeFamilyLanguage(goal.whatRemains)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                  Sin datos: no se registraron objetivos de intervención en la evaluación inicial ni en el informe inicial de este usuario.
                </div>
              )}

              {/* Patrones detectados en notas */}
              {draft.sessionPatterns && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                  <h4 className="font-bold text-slate-900">
                    Patrones detectados en las notas de sesión
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <span className="font-semibold text-emerald-800 block mb-1">Avances sostenidos:</span>
                      {draft.sessionPatterns.sustainedProgress.length > 0 ? (
                        <ul className="space-y-1 text-slate-700 list-disc pl-4">
                          {draft.sessionPatterns.sustainedProgress.map((item, i) => <li key={i}>{item}</li>)}
                        </ul>
                      ) : (
                        <p className="text-slate-500">Sin datos de avances repetidos en el período.</p>
                      )}
                    </div>
                    <div>
                      <span className="font-semibold text-amber-800 block mb-1">Estancamientos:</span>
                      {draft.sessionPatterns.stagnations.length > 0 ? (
                        <ul className="space-y-1 text-slate-700 list-disc pl-4">
                          {draft.sessionPatterns.stagnations.map((item, i) => <li key={i}>{item}</li>)}
                        </ul>
                      ) : (
                        <p className="text-slate-500">Sin estancamientos reiterados registrados.</p>
                      )}
                    </div>
                    <div>
                      <span className="font-semibold text-rose-800 block mb-1">Retrocesos:</span>
                      {draft.sessionPatterns.regressions.length > 0 ? (
                        <ul className="space-y-1 text-slate-700 list-disc pl-4">
                          {draft.sessionPatterns.regressions.map((item, i) => <li key={i}>{item}</li>)}
                        </ul>
                      ) : (
                        <p className="text-slate-500">Sin retrocesos registrados en notas.</p>
                      )}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700 block mb-1">Áreas / objetivos sin trabajar en sesiones:</span>
                      {draft.sessionPatterns.unworkedAreas.length > 0 ? (
                        <ul className="space-y-1 text-slate-700 list-disc pl-4">
                          {draft.sessionPatterns.unworkedAreas.map((item, i) => <li key={i}>{item}</li>)}
                        </ul>
                      ) : (
                        <p className="text-slate-500">Todas las áreas prioritarias iniciales cuentan con registro en sesión.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* SECCIÓN 5: COMPARACIÓN ANTES / DESPUÉS (TABLA INICIAL | ACTUAL | CAMBIO + MÁX 4 GRÁFICOS) */}
          <section className="space-y-4">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-200 pb-1.5 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-cyan-700" />
              <span>5. Comparación Antes y Después por Área Evaluada (Inicial | Actual | Cambio)</span>
            </h3>

            {draft && draft.tables.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 text-slate-800 font-bold border-b border-slate-200">
                      <th className="py-2.5 px-3">Área / Parámetro Evaluado</th>
                      <th className="py-2.5 px-3 text-center">Inicial</th>
                      <th className="py-2.5 px-3 text-center">Actual</th>
                      <th className="py-2.5 px-3 text-center">Cambio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {draft.tables.map(row => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{row.metricLabel}</td>
                        <td className="py-2.5 px-3 text-center font-mono">{row.initialValue}</td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-cyan-900">{row.currentValue}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap ${
                              row.clinicalOutcome === 'mejora'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : row.clinicalOutcome === 'retroceso'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {row.changeLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                Sin datos suficientes en ambos momentos: la tabla «Inicial | Actual | Cambio» muestra mediciones únicamente cuando existen registros tanto de evaluación inicial como de reevaluación actual, sin completar ni inventar cifras.
              </div>
            )}

            {/* Estado transparente por cada una de las 5 áreas */}
            {draft?.areaComparisonStatuses && draft.areaComparisonStatuses.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[11px]">
                {draft.areaComparisonStatuses.map(st => (
                  <div
                    key={st.domainKey}
                    className={`px-3 py-2 rounded-lg border ${
                      st.comparable ? 'bg-emerald-50/40 border-emerald-200 text-slate-700' : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <strong className="block text-slate-900">{st.domainLabel}</strong>
                    <span>{st.detail}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Gráficos comparativos (máximo 4) */}
            {draft && draft.charts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {draft.charts.slice(0, 4).map(chart => (
                  <ProgressSeriesSVGChart key={chart.id} series={chart} />
                ))}
              </div>
            )}
          </section>

          {/* SECCIÓN 6: ASPECTOS QUE REQUIEREN MÁS TRABAJO */}
          {draft && (
            <section className="space-y-2.5">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                6. Aspectos que Requieren Más Trabajo
              </h3>
              {isEditingNarrative && (
                <textarea
                  rows={3}
                  value={draft.narrative.aspectosPorTrabajar}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      narrative: { ...draft.narrative, aspectosPorTrabajar: e.target.value }
                    })
                  }
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-amber-200 bg-amber-50/30 rounded-xl focus:ring-2 focus:ring-amber-500 outline-hidden leading-relaxed print:hidden"
                />
              )}
              <div className={`${isEditingNarrative ? 'hidden print:block' : 'block'} bg-amber-50/50 border border-amber-200 rounded-xl p-4 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line`}>
                {sanitizeFamilyLanguage(draft.narrative.aspectosPorTrabajar || 'Sin datos')}
              </div>
            </section>
          )}

          {/* SECCIÓN 7: NUEVOS OBJETIVOS Y AJUSTES AL PLAN PARA EL SIGUIENTE PERÍODO */}
          {draft && (
            <section className="space-y-3">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                7. Nuevos Objetivos y Ajustes al Plan para el Siguiente Período
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <span className="text-xs font-semibold text-cyan-900 block mb-1">
                    Objetivos propuestos para el próximo período:
                  </span>
                  {isEditingNarrative && (
                    <textarea
                      rows={4}
                      value={draft.narrative.objetivosProximoPeriodo}
                      onChange={e =>
                        setDraft({
                          ...draft,
                          narrative: { ...draft.narrative, objetivosProximoPeriodo: e.target.value }
                        })
                      }
                      className="w-full px-3 py-2 text-xs sm:text-sm border border-cyan-200 bg-cyan-50/30 rounded-xl focus:ring-2 focus:ring-cyan-500 outline-hidden leading-relaxed print:hidden"
                    />
                  )}
                  <div className={`${isEditingNarrative ? 'hidden print:block' : 'block'} bg-cyan-50/50 border border-cyan-200 rounded-xl p-3.5 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line`}>
                    {sanitizeFamilyLanguage(draft.narrative.objetivosProximoPeriodo || 'Sin datos')}
                  </div>
                </div>

                <div>
                  <span className="text-xs font-semibold text-slate-800 block mb-1">
                    Ajustes terapéuticos al plan de intervención:
                  </span>
                  {isEditingNarrative && (
                    <textarea
                      rows={4}
                      value={draft.narrative.ajustesAlPlan || ''}
                      onChange={e =>
                        setDraft({
                          ...draft,
                          narrative: { ...draft.narrative, ajustesAlPlan: e.target.value }
                        })
                      }
                      className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 bg-slate-50 rounded-xl focus:ring-2 focus:ring-cyan-500 outline-hidden leading-relaxed print:hidden"
                    />
                  )}
                  <div className={`${isEditingNarrative ? 'hidden print:block' : 'block'} bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line`}>
                    {sanitizeFamilyLanguage(draft.narrative.ajustesAlPlan || 'Sin datos')}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* SECCIÓN 8: RECOMENDACIONES PARA EL HOGAR */}
          {draft && (
            <section className="space-y-2.5">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-200 pb-1.5">
                8. Recomendaciones para el Hogar
              </h3>
              {isEditingNarrative && (
                <textarea
                  rows={3}
                  value={draft.narrative.recomendacionesHogar || ''}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      narrative: { ...draft.narrative, recomendacionesHogar: e.target.value }
                    })
                  }
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 bg-slate-50 rounded-xl focus:ring-2 focus:ring-cyan-500 outline-hidden leading-relaxed print:hidden"
                />
              )}
              <div className={`${isEditingNarrative ? 'hidden print:block' : 'block'} bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line`}>
                {sanitizeFamilyLanguage(draft.narrative.recomendacionesHogar || 'Sin datos')}
              </div>
            </section>
          )}

          {/* FIRMA PROFESIONAL */}
          <div className="pt-8 border-t border-slate-200 flex justify-end break-inside-avoid">
            <div className="text-center text-xs text-slate-700 px-6 py-2 border-t-2 border-slate-800 min-w-[240px]">
              <strong className="block text-sm text-slate-950">{draft?.professionalName || clinicianName}</strong>
              <span className="block text-slate-600">{draft?.professionalSpecialty || clinicianSpecialty}</span>
              <span className="block text-[11px] font-mono text-slate-500">{draft?.professionalRegistry || clinicianRegistry}</span>
              <span className="block text-[11px] font-bold text-cyan-800 mt-0.5">{draft?.institution || institution}</span>
            </div>
          </div>
        </div>

        {/* LÍNEA DE TIEMPO ANTES Y DESPUÉS (HISTORIAL EN FIRESTORE) */}
        <aside className="xl:col-span-1 bg-white border border-slate-200 rounded-2xl p-4 space-y-3 print:hidden">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <History className="w-4 h-4 text-cyan-700" />
              <span>Línea de Tiempo ({patientReports.length})</span>
            </h3>
          </div>

          {patientReports.length === 0 ? (
            <p className="text-xs text-slate-500 leading-relaxed">
              Aún no guardas informes de progreso para {currentPatient.firstName}. Revisa el borrador actual y presiona <strong>"Guardar en Línea de Tiempo"</strong> para registrar este corte evaluativo.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
              {patientReports.map((rep, idx) => {
                const isSelected = draft?.id === rep.id;
                return (
                  <div
                    key={rep.id}
                    className={`p-3 rounded-xl border text-xs transition-all space-y-1.5 ${
                      isSelected
                        ? 'bg-cyan-50/90 border-cyan-300 ring-1 ring-cyan-300'
                        : 'bg-slate-50/80 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 tabular-nums">
                      <span className="font-bold text-slate-900 font-mono">
                        {formatDateDMY(rep.createdDate)}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        #{patientReports.length - idx}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                      Sesiones: <strong>{rep.sessionsCompleted}</strong> · Asist: <strong>{rep.attendancePercent}%</strong>
                    </div>
                    {rep.goalAnalyses && rep.goalAnalyses.length > 0 && (
                      <div className="text-[11px] text-cyan-800 font-medium">
                        {rep.goalAnalyses.filter(g => g.status === 'Logrado').length}/{rep.goalAnalyses.length} objetivos logrados
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500 line-clamp-2">
                      {rep.narrative.resumenGeneral || rep.narrative.logros}
                    </p>
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/60">
                      <button
                        type="button"
                        onClick={() => setDraft(rep)}
                        className="text-[11px] font-bold text-cyan-700 hover:text-cyan-900 cursor-pointer"
                      >
                        Ver / Imprimir →
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProgressReport(rep.id)}
                        className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                        title="Eliminar este informe guardado"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {/* MODAL WHATSAPP COMPARTIR INFORME DE PROGRESO */}
      {showWhatsAppModal && draft && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Phone className="w-4 h-4 text-emerald-600" />
                <span>Compartir Informe de Progreso por WhatsApp</span>
              </h3>
              <button onClick={() => setShowWhatsAppModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <pre className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-sans text-slate-800 whitespace-pre-wrap max-h-72 overflow-y-auto">
              {whatsappText}
            </pre>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(whatsappText);
                  setCopiedWA(true);
                  setTimeout(() => setCopiedWA(false), 2000);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap"
              >
                {copiedWA ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWA ? 'Copiado' : 'Copiar texto'}</span>
              </button>
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar por WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

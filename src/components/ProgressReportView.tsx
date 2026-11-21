import React, { useState, useEffect, useMemo } from 'react';
import {
  ClinicalEvaluations,
  HineEvaluationRecord,
  PatientAnamnesis,
  ProgressChartSeries,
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
  sanitizeFamilyLanguage
} from '../utils/progressReportHelper';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  FileText,
  History,
  Phone,
  Printer,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  User as UserIcon,
  X
} from 'lucide-react';

interface ProgressReportViewProps {
  patients: User[];
  selectedPatientId: string;
  onSelectPatient: (patientId: string) => void;
  anamnesisData: Record<string, PatientAnamnesis>;
  evaluationsData: Record<string, ClinicalEvaluations>;
  progressNotes: ProgressNote[];
  progressReports: ProgressReportRecord[];
  onSaveProgressReport: (report: ProgressReportRecord) => Promise<void> | void;
  onDeleteProgressReport: (reportId: string) => Promise<void> | void;
  onUpdatePatient?: (updatedPatient: User) => void;
  clinicianName?: string;
  clinicianSpecialty?: string;
  clinicianRegistry?: string;
  institution?: string;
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
  const svgHeight = 200;
  const padL = 44;
  const padR = 20;
  const padT = 22;
  const padB = 42;
  const chartW = svgWidth - padL - padR;
  const chartH = svgHeight - padT - padB;

  const yPos = (v: number) => padT + chartH - ((v - minVal) / span) * chartH;

  if (series.chartType === 'line') {
    const groupW = chartW / Math.max(1, points.length);
    const buildCoords = (field: 'initialNumeric' | 'previousNumeric' | 'currentNumeric') =>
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
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-2xs break-inside-avoid">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-black text-slate-900">{series.title}</h4>
          <div className="flex items-center gap-3 text-[10px] font-bold">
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

        <p className="text-[11px] text-slate-600 bg-cyan-50/70 border border-cyan-100 rounded-xl px-3 py-2 leading-relaxed">
          💡 <strong>¿Qué significa este gráfico?</strong> {series.parentExplanation}
        </p>
      </div>
    );
  }

  // Bar Chart: Antes vs Ahora (+ Anterior if exists)
  const slotW = chartW / Math.max(1, points.length);
  const barW = Math.min(22, Math.max(10, (slotW - 16) / 3));

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-2xs break-inside-avoid">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs sm:text-sm font-black text-slate-900">{series.title}</h4>
        <div className="flex items-center gap-3 text-[10px] font-bold">
          <span className="flex items-center gap-1 text-slate-500">
            <span className="w-2.5 h-2.5 rounded-sm bg-slate-400 inline-block" /> Inicial
          </span>
          <span className="flex items-center gap-1 text-amber-700">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" /> Anterior
          </span>
          <span className="flex items-center gap-1 text-cyan-700">
            <span className="w-2.5 h-2.5 rounded-sm bg-cyan-600 inline-block" /> Actual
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
          const hasPrev = typeof pt.previousNumeric === 'number';
          const initVal = typeof pt.initialNumeric === 'number' ? pt.initialNumeric : 0;
          const prevVal = typeof pt.previousNumeric === 'number' ? pt.previousNumeric : 0;
          const currVal = typeof pt.currentNumeric === 'number' ? pt.currentNumeric : 0;

          const baseHeight = (v: number) => Math.max(2, ((v - minVal) / span) * chartH);

          const xInit = hasPrev ? centerX - barW * 1.5 - 2 : centerX - barW - 2;
          const xPrev = centerX - barW / 2;
          const xCurr = hasPrev ? centerX + barW * 0.5 + 2 : centerX + 2;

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
                  <text x={xInit + barW / 2} y={padT + chartH - baseHeight(initVal) - 4} textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#64748b">
                    {initVal}
                  </text>
                </>
              )}
              {hasPrev && (
                <>
                  <rect
                    x={xPrev}
                    y={padT + chartH - baseHeight(prevVal)}
                    width={barW}
                    height={baseHeight(prevVal)}
                    rx="3"
                    fill="#fbbf24"
                  />
                  <text x={xPrev + barW / 2} y={padT + chartH - baseHeight(prevVal) - 4} textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#b45309">
                    {prevVal}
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
                  <text x={xCurr + barW / 2} y={padT + chartH - baseHeight(currVal) - 4} textAnchor="middle" fontSize="9" fontWeight="bold" fill="#0e7490">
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

      <p className="text-[11px] text-slate-600 bg-cyan-50/70 border border-cyan-100 rounded-xl px-3 py-2 leading-relaxed">
        💡 <strong>¿Qué significa este gráfico?</strong> {series.parentExplanation}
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
  progressReports,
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
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [copiedWA, setCopiedWA] = useState(false);

  const patientReports = useMemo(
    () =>
      [...progressReports]
        .filter(r => r.patientId === currentPatient?.id)
        .sort((a, b) => (b.createdDate || '').localeCompare(a.createdDate || '')),
    [progressReports, currentPatient?.id]
  );

  const patientNotes = useMemo(
    () =>
      [...progressNotes]
        .filter(n => n.patientId === currentPatient?.id)
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [progressNotes, currentPatient?.id]
  );

  const intervalTarget = Math.max(1, Number(currentPatient?.progressReportIntervalSessions) || 10);
  const isDue = Boolean(currentPatient && patientNotes.length >= intervalTarget);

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
        hineHistory: hineList,
        spmRecords: spmList,
        previousReports: progressReports,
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
      hineHistory,
      spmRecords,
      previousReports: progressReports,
      clinicianName,
      clinicianSpecialty,
      clinicianRegistry,
      institution
    });
    setDraft(generated);
    setStatusBanner({
      type: 'success',
      text: 'Borrador actualizado con las últimas evaluaciones y sesiones registradas.'
    });
    setTimeout(() => setStatusBanner(null), 3500);
  };

  const handleSaveToCloud = async () => {
    if (!draft) return;
    setSavingCloud(true);
    setStatusBanner(null);
    try {
      const cleaned: ProgressReportRecord = {
        ...draft,
        narrative: {
          logros: sanitizeFamilyLanguage(draft.narrative.logros),
          aspectosPorTrabajar: sanitizeFamilyLanguage(draft.narrative.aspectosPorTrabajar),
          objetivosProximoPeriodo: sanitizeFamilyLanguage(draft.narrative.objetivosProximoPeriodo),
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
        text: `✓ Informe de progreso guardado en Firestore (${formatDateDMY(cleaned.createdDate)}).`
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Error al guardar el informe de progreso en Firebase.'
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

  return (
    <div className="space-y-6">
      {/* BARRA SUPERIOR DE CONTROL (OCULTA EN IMPRESIÓN / PDF) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-cyan-50 text-cyan-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-900">
                  Informe de Progreso (Antes y Después)
                </h2>
                {isDue && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-black animate-pulse flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    <span>Corresponde informe de progreso</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Compara automáticamente Inicial, Anterior y Actual con datos registrados (sin inventar puntajes).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={currentPatient.id}
              onChange={e => onSelectPatient(e.target.value)}
              className="text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-cyan-500 outline-hidden cursor-pointer"
            >
              {patients.map(p => (
                <option key={p.id} value={p.id}>
                  {p.firstName} {p.lastName} · RUT: {p.rut}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs">
              <span className="font-semibold text-slate-600">Sugerir cada:</span>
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
                className="w-14 text-center font-black bg-white border border-slate-300 rounded-lg py-0.5"
              />
              <span className="text-slate-500">sesiones</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold">
              Sesiones registradas: {patientNotes.length} / {intervalTarget}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-cyan-50 text-cyan-800 font-bold">
              Informes guardados en nube: {patientReports.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRebuildDraft}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Generar nuevo borrador actual</span>
            </button>

            <button
              type="button"
              onClick={() => setIsEditingNarrative(prev => !prev)}
              className="flex items-center gap-1.5 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isEditingNarrative ? 'Vista previa texto' : 'Editar texto'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveToCloud}
              disabled={savingCloud || !draft}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingCloud ? 'Guardando...' : 'Guardar en Línea de Tiempo'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowWhatsAppModal(true)}
              disabled={!draft}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-green-600 hover:bg-green-500 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Exportar PDF / Imprimir</span>
            </button>
          </div>
        </div>

        {statusBanner && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between ${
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

      {/* GRID PRINCIPAL: DOCUMENTO IMPRIMIBLE + LÍNEA DE TIEMPO GUARDADA */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 items-start">
        {/* DOCUMENTO OFICIAL IMPRIMIBLE (3/4 ancho en escritorio, 100% al imprimir) */}
        <div className="xl:col-span-3 print:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6 print:shadow-none print:border-none print:p-0">
          <CompanyDocumentHeader
            documentTitle="INFORME DE PROGRESO KINÉSICO Y PSICOMOTOR"
            documentSubtitle="Evaluación Comparativa Antes y Después"
            emissionDate={draft ? formatDateDMY(draft.createdDate) : formatDateDMY(new Date().toISOString().slice(0, 10))}
            recordNumber={currentPatient.medicalRecordNumber}
          />

          {/* Datos del Usuario & Asistencia */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Usuario/a</span>
              <strong className="text-slate-900">{currentPatient.firstName} {currentPatient.lastName}</strong>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Edad / Nacimiento</span>
              <strong className="text-slate-900">{ageInfo.detailedChronologicalAge || ageInfo.ageText}</strong>
              {currentPatient.birthDate && (
                <span className="block text-[10px] text-slate-500">{formatDateDMY(currentPatient.birthDate)}</span>
              )}
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Sesiones Realizadas</span>
              <strong className="text-cyan-800 text-sm">{draft?.sessionsCompleted ?? patientNotes.length}</strong>
              <span className="block text-[10px] text-slate-500">Corte sugerido cada {intervalTarget}</span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Porcentaje de Asistencia</span>
              <strong className="text-emerald-700 text-sm">{draft?.attendancePercent ?? 0}%</strong>
              {draft?.previousReportDate && (
                <span className="block text-[10px] text-slate-500">Previo: {formatDateDMY(draft.previousReportDate)}</span>
              )}
            </div>
          </div>

          {/* TABLAS COMPARATIVAS: Inicial | Anterior | Actual | Cambio */}
          <section className="space-y-3">
            <h3 className="text-xs sm:text-sm font-black text-cyan-900 uppercase tracking-wider border-b-2 border-cyan-500 pb-1 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-cyan-700" />
              <span>1. Comparación Objetiva de Mediciones (Inicial | Anterior | Actual | Cambio)</span>
            </h3>

            {draft && draft.tables.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-cyan-900/5 text-cyan-950 font-black border-b border-slate-200">
                      <th className="py-2.5 px-3">Parámetro Clínico Registrado</th>
                      <th className="py-2.5 px-3 text-center">Inicial</th>
                      <th className="py-2.5 px-3 text-center">Anterior</th>
                      <th className="py-2.5 px-3 text-center">Actual</th>
                      <th className="py-2.5 px-3 text-center">Cambio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {draft.tables.map(row => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{row.metricLabel}</td>
                        <td className="py-2.5 px-3 text-center font-mono">{row.initialValue}</td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-500">{row.previousValue}</td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-cyan-900">{row.currentValue}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black border ${
                              row.clinicalOutcome === 'mejora'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : row.clinicalOutcome === 'retroceso'
                                ? 'bg-rose-100 text-rose-800 border-rose-200'
                                : 'bg-amber-100 text-amber-800 border-amber-200'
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
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-600">
                Aún no hay mediciones comparables registradas (craneometría, HINE, BPM o SPM-2) para este usuario. A medida que registres evaluaciones reales, aparecerán aquí automáticamente sin inventar puntajes.
              </div>
            )}
          </section>

          {/* GRÁFICOS DE EVOLUCIÓN (Máximo 4) */}
          {draft && draft.charts.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-xs sm:text-sm font-black text-cyan-900 uppercase tracking-wider border-b-2 border-cyan-500 pb-1 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-cyan-700" />
                <span>2. Gráficos de Evolución (Antes vs. Ahora · Máx. 4)</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {draft.charts.slice(0, 4).map(chart => (
                  <ProgressSeriesSVGChart key={chart.id} series={chart} />
                ))}
              </div>
            </section>
          )}

          {/* LOGROS, ASPECTOS POR TRABAJAR Y OBJETIVOS (EDITABLES) */}
          {draft && (
            <section className="space-y-4">
              <h3 className="text-xs sm:text-sm font-black text-cyan-900 uppercase tracking-wider border-b-2 border-cyan-500 pb-1 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-cyan-700" />
                <span>3. Logros, Aspectos por Trabajar y Próximos Objetivos (Lenguaje para la Familia)</span>
              </h3>

              {isEditingNarrative ? (
                <div className="space-y-3 print:hidden">
                  <div>
                    <label className="text-xs font-bold text-emerald-900 block mb-1">
                      Principales Logros Observados:
                    </label>
                    <textarea
                      rows={3}
                      value={draft.narrative.logros}
                      onChange={e =>
                        setDraft({
                          ...draft,
                          narrative: { ...draft.narrative, logros: e.target.value }
                        })
                      }
                      className="w-full px-3 py-2 text-xs border border-emerald-200 bg-emerald-50/30 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden leading-relaxed"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-amber-900 block mb-1">
                      Aspectos por Seguir Trabajando:
                    </label>
                    <textarea
                      rows={3}
                      value={draft.narrative.aspectosPorTrabajar}
                      onChange={e =>
                        setDraft({
                          ...draft,
                          narrative: { ...draft.narrative, aspectosPorTrabajar: e.target.value }
                        })
                      }
                      className="w-full px-3 py-2 text-xs border border-amber-200 bg-amber-50/30 rounded-xl focus:ring-2 focus:ring-amber-500 outline-hidden leading-relaxed"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-cyan-900 block mb-1">
                      Objetivos del Próximo Período:
                    </label>
                    <textarea
                      rows={3}
                      value={draft.narrative.objetivosProximoPeriodo}
                      onChange={e =>
                        setDraft({
                          ...draft,
                          narrative: { ...draft.narrative, objetivosProximoPeriodo: e.target.value }
                        })
                      }
                      className="w-full px-3 py-2 text-xs border border-cyan-200 bg-cyan-50/30 rounded-xl focus:ring-2 focus:ring-cyan-500 outline-hidden leading-relaxed"
                    />
                  </div>
                </div>
              ) : null}

              {/* Vista de Lectura / Impresión */}
              <div className={`${isEditingNarrative ? 'hidden print:grid' : 'grid'} grid-cols-1 gap-3 text-xs sm:text-sm`}>
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-1">
                  <strong className="text-xs font-black uppercase text-emerald-900 block">🌟 Principales Logros:</strong>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-line">{sanitizeFamilyLanguage(draft.narrative.logros)}</p>
                </div>
                <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-1">
                  <strong className="text-xs font-black uppercase text-amber-900 block">🧩 Aspectos por Seguir Trabajando:</strong>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-line">{sanitizeFamilyLanguage(draft.narrative.aspectosPorTrabajar)}</p>
                </div>
                <div className="bg-cyan-50/70 border border-cyan-200 rounded-2xl p-4 space-y-1">
                  <strong className="text-xs font-black uppercase text-cyan-900 block">🎯 Objetivos del Próximo Período:</strong>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-line">{sanitizeFamilyLanguage(draft.narrative.objetivosProximoPeriodo)}</p>
                </div>
              </div>
            </section>
          )}

          {/* FIRMA PROFESIONAL */}
          <div className="pt-8 border-t border-slate-200 flex justify-end">
            <div className="text-center text-xs text-slate-700 px-6 py-2 border-t-2 border-slate-800 min-w-[240px]">
              <strong className="block text-sm text-slate-950">{draft?.professionalName || clinicianName}</strong>
              <span className="block text-slate-600">{draft?.professionalSpecialty || clinicianSpecialty}</span>
              <span className="block text-[11px] font-mono text-slate-500">{draft?.professionalRegistry || clinicianRegistry}</span>
              <span className="block text-[11px] font-bold text-cyan-800 mt-0.5">{draft?.institution || institution}</span>
            </div>
          </div>
        </div>

        {/* LÍNEA DE TIEMPO ANTES Y DESPUÉS (HISTORIAL EN FIRESTORE) */}
        <aside className="xl:col-span-1 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3 print:hidden">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <History className="w-4 h-4 text-cyan-700" />
              <span>Línea de Tiempo ({patientReports.length})</span>
            </h3>
          </div>

          {patientReports.length === 0 ? (
            <p className="text-xs text-slate-500 leading-relaxed">
              Aún no guardas informes de progreso para {currentPatient.firstName}. Edita el borrador actual y presiona <strong>"Guardar en Línea de Tiempo"</strong> para registrar este hito del antes y después.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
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
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-slate-900">
                        {formatDateDMY(rep.createdDate)}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                        #{patientReports.length - idx}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Sesiones: <strong>{rep.sessionsCompleted}</strong> · Asist: <strong>{rep.attendancePercent}%</strong>
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{rep.narrative.logros}</p>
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
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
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
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl cursor-pointer"
              >
                {copiedWA ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWA ? 'Copiado' : 'Copiar texto'}</span>
              </button>
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl cursor-pointer"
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

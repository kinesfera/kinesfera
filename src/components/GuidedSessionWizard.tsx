import React, { useEffect, useMemo, useState } from 'react';
import {
  AttendanceStatus,
  GuidedClosingAreaKey,
  GuidedPhaseChildObservation,
  GuidedPlayModality,
  GuidedRepresentationType,
  GuidedSessionData,
  PaymentMethod,
  ProgressNote,
  PsychomotorParticipant,
  PsychomotorWorkshopSession,
  RelaxationStoryRecord,
  SessionAttendanceStatus,
  SessionPerformanceRating
} from '../types';
import {
  GUIDED_CLOSING_AREAS,
  INSTRUCTION_GOAL_SUGGESTION,
  createEmptyGuidedSessionData,
  detectRecurrentInstructionDifficulty,
  generateGuidedSessionSummary,
  sanitizeGuidedText
} from '../utils/guidedSessionHelper';
import { printRelaxationStory } from '../utils/relaxationStoryHelper';
import { formatDateDMY } from '../utils/ageHelper';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CreditCard,
  FileText,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  SkipForward,
  Sparkles,
  Users
} from 'lucide-react';

export interface GuidedSessionSubmitPayload {
  date: string;
  guidedSession: GuidedSessionData;
  summaryText: string;
  // Individual patient payment fields
  paymentMethod?: PaymentMethod;
  paymentStatus?: 'Pagado' | 'Pendiente' | 'En convenio';
  paymentAmount?: number;
  paymentDate?: string;
  // Workshop group attendance map
  workshopAttendance?: Record<string, { attendance: AttendanceStatus; observation: string }>;
  workshopTopic?: string;
}

interface GuidedSessionWizardProps {
  uid: string;
  targetType: 'paciente' | 'taller';
  targetId: string;
  subjectName: string;
  subjectMeta?: string;
  isUnderTwo?: boolean;
  initialDate: string;
  defaultSessionNumber: number;
  availableObjectives: string[];
  preloadedObjectives?: string[];
  existingGuidedSession?: GuidedSessionData | null;
  // Optional payment defaults (for individual patient)
  initialPaymentMethod?: PaymentMethod;
  initialPaymentStatus?: 'Pagado' | 'Pendiente' | 'En convenio';
  initialPaymentAmount?: number;
  initialPaymentDate?: string;
  // Optional workshop group participants & attendance
  groupId?: string;
  groupParticipants?: PsychomotorParticipant[];
  initialWorkshopAttendance?: Record<string, { attendance: AttendanceStatus; observation: string }>;
  initialWorkshopTopic?: string;
  // Context for recurrent instruction-following check
  previousPatientNotes?: ProgressNote[];
  previousWorkshopSessions?: PsychomotorWorkshopSession[];
  preparedStories?: RelaxationStoryRecord[];
  onAcceptInstructionGoal?: (goalText: string) => Promise<void> | void;
  onCancel: () => void;
  onSubmit: (payload: GuidedSessionSubmitPayload, openWeeklyPlanAfter?: boolean) => void | Promise<void>;
  isEditing?: boolean;
}

const STEP_LABELS = [
  'Datos generales',
  '1. Círculo',
  '2. Juego',
  '3. Representación',
  '4. Relajación',
  '5. Ordenar',
  'Cierre'
];

export const GuidedSessionWizard: React.FC<GuidedSessionWizardProps> = ({
  uid,
  targetType,
  targetId,
  subjectName,
  subjectMeta,
  initialDate,
  defaultSessionNumber,
  availableObjectives,
  preloadedObjectives,
  existingGuidedSession,
  initialPaymentMethod = 'Efectivo',
  initialPaymentStatus = 'Pagado',
  initialPaymentAmount = 25000,
  initialPaymentDate,
  groupId,
  groupParticipants = [],
  initialWorkshopAttendance,
  initialWorkshopTopic = '',
  previousPatientNotes = [],
  previousWorkshopSessions = [],
  preparedStories = [],
  onAcceptInstructionGoal,
  onCancel,
  onSubmit,
  isEditing = false
}) => {
  const draftStorageKey = `kinesfera_guided_note_draft_${uid || 'anon'}_${targetType}_${targetId}`;

  const [step, setStep] = useState<number>(0);
  const [date, setDate] = useState<string>(initialDate);
  const [workshopTopic, setWorkshopTopic] = useState<string>(initialWorkshopTopic);
  const [customGoalInput, setCustomGoalInput] = useState('');
  const [summaryManuallyEdited, setSummaryManuallyEdited] = useState<boolean>(
    Boolean(existingGuidedSession?.closing?.editableSummary)
  );
  const [draftRestoredNotice, setDraftRestoredNotice] = useState<string | null>(null);
  const [lastAutosavedTime, setLastAutosavedTime] = useState<string | null>(null);
  const [goalAddedConfirmation, setGoalAddedConfirmation] = useState(false);
  const [showPreparedStoryReader, setShowPreparedStoryReader] = useState(false);

  // Payment fields (individual patient)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(initialPaymentMethod);
  const [paymentStatus, setPaymentStatus] = useState<'Pagado' | 'Pendiente' | 'En convenio'>(initialPaymentStatus);
  const [paymentAmount, setPaymentAmount] = useState<number>(initialPaymentAmount);
  const [paymentDate, setPaymentDate] = useState<string>(initialPaymentDate || initialDate);

  // Workshop group attendance map
  const [workshopAttendance, setWorkshopAttendance] = useState<
    Record<string, { attendance: AttendanceStatus; observation: string }>
  >(() => {
    if (initialWorkshopAttendance) return initialWorkshopAttendance;
    const init: Record<string, { attendance: AttendanceStatus; observation: string }> = {};
    groupParticipants.forEach(p => {
      init[p.id] = { attendance: 'presente', observation: '' };
    });
    return init;
  });

  const [guided, setGuided] = useState<GuidedSessionData>(() => {
    if (existingGuidedSession) {
      return {
        ...existingGuidedSession,
        closing: {
          ...existingGuidedSession.closing,
          areaNotes: existingGuidedSession.closing?.areaNotes || {}
        }
      };
    }
    return createEmptyGuidedSessionData({
      targetType,
      sessionNumber: defaultSessionNumber,
      groupId,
      groupName: targetType === 'taller' ? subjectName : undefined,
      selectedObjectives: preloadedObjectives && preloadedObjectives.length > 0 ? preloadedObjectives : undefined
    });
  });

  // Restore saved local draft on mount for new notes (unless launched with preloaded objectives from Sesión de hoy)
  useEffect(() => {
    if (isEditing || existingGuidedSession || (preloadedObjectives && preloadedObjectives.length > 0)) return;
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.guided && parsed.savedAt) {
        setGuided(parsed.guided);
        if (parsed.date) setDate(parsed.date);
        if (typeof parsed.step === 'number') setStep(parsed.step);
        if (parsed.workshopTopic) setWorkshopTopic(parsed.workshopTopic);
        if (parsed.workshopAttendance) setWorkshopAttendance(parsed.workshopAttendance);
        setDraftRestoredNotice(`Borrador recuperado (${new Date(parsed.savedAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}).`);
      }
    } catch {
      // Ignore corrupt local draft
    }
  }, [draftStorageKey, existingGuidedSession, isEditing]);

  // Automatic draft saving (debounced)
  useEffect(() => {
    if (isEditing) return;
    const timer = setTimeout(() => {
      try {
        const nowIso = new Date().toISOString();
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            guided: { ...guided, draftUpdatedAt: nowIso },
            date,
            step,
            workshopTopic,
            workshopAttendance,
            savedAt: nowIso
          })
        );
        setLastAutosavedTime(
          new Date(nowIso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
        );
      } catch {
        // Ignore quota errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [draftStorageKey, guided, date, step, workshopTopic, workshopAttendance, isEditing]);

  // Keep auto-generated summary fresh until clinician manually edits it
  const autoGeneratedSummary = useMemo(
    () => generateGuidedSessionSummary(guided, subjectName),
    [guided, subjectName]
  );

  useEffect(() => {
    if (!summaryManuallyEdited) {
      setGuided(prev => {
        if (prev.closing.editableSummary === autoGeneratedSummary) return prev;
        return {
          ...prev,
          closing: {
            ...prev.closing,
            editableSummary: autoGeneratedSummary
          }
        };
      });
    }
  }, [autoGeneratedSummary, summaryManuallyEdited]);

  const instructionSuggestion = useMemo(
    () =>
      detectRecurrentInstructionDifficulty({
        currentGuided: guided,
        previousPatientNotes,
        previousWorkshopSessions,
        existingGoals: availableObjectives
      }),
    [guided, previousPatientNotes, previousWorkshopSessions, availableObjectives]
  );

  const handleDiscardDraft = () => {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // Ignore
    }
    setGuided(
      createEmptyGuidedSessionData({
        targetType,
        sessionNumber: defaultSessionNumber,
        groupId,
        groupName: targetType === 'taller' ? subjectName : undefined
      })
    );
    setStep(0);
    setSummaryManuallyEdited(false);
    setDraftRestoredNotice(null);
  };

  const toggleObjective = (goal: string) => {
    setGuided(prev => {
      const exists = prev.selectedObjectives.includes(goal);
      return {
        ...prev,
        selectedObjectives: exists
          ? prev.selectedObjectives.filter(g => g !== goal)
          : [...prev.selectedObjectives, goal]
      };
    });
  };

  const addCustomObjective = () => {
    const clean = sanitizeGuidedText(customGoalInput);
    if (!clean) return;
    setGuided(prev => ({
      ...prev,
      selectedObjectives: Array.from(new Set([...prev.selectedObjectives, clean]))
    }));
    setCustomGoalInput('');
  };

  const updateChildObservationInPhase = (
    phaseKey: 'phase1Circle' | 'phase2Play' | 'phase3Representation' | 'phase4Relaxation' | 'phase5TidyUp',
    participant: PsychomotorParticipant,
    text: string
  ) => {
    setGuided(prev => {
      const currentList: GuidedPhaseChildObservation[] = prev[phaseKey].childObservations || [];
      const fullName = `${participant.firstName} ${participant.lastName}`.trim();
      const idx = currentList.findIndex(c => c.participantId === participant.id);
      const nextList = [...currentList];
      if (!text.trim()) {
        if (idx >= 0) nextList.splice(idx, 1);
      } else if (idx >= 0) {
        nextList[idx] = { participantId: participant.id, participantName: fullName, observation: text };
      } else {
        nextList.push({ participantId: participant.id, participantName: fullName, observation: text });
      }
      return {
        ...prev,
        [phaseKey]: {
          ...prev[phaseKey],
          skipped: false,
          childObservations: nextList
        }
      };
    });
  };

  const getChildObservationInPhase = (
    phaseKey: 'phase1Circle' | 'phase2Play' | 'phase3Representation' | 'phase4Relaxation' | 'phase5TidyUp',
    participantId: string
  ): string => {
    return guided[phaseKey].childObservations?.find(c => c.participantId === participantId)?.observation || '';
  };

  const renderGroupChildObservationsBlock = (
    phaseKey: 'phase1Circle' | 'phase2Play' | 'phase3Representation' | 'phase4Relaxation' | 'phase5TidyUp'
  ) => {
    if (targetType !== 'taller' || groupParticipants.length === 0) return null;
    return (
      <div className="pt-3 border-t border-slate-200 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
          <Users className="w-3.5 h-3.5 text-emerald-600" />
          <span>Observaciones individuales por niño en esta fase (opcional)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {groupParticipants.map(part => {
            const att = workshopAttendance[part.id]?.attendance || 'presente';
            return (
              <div key={part.id} className="p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-800 truncate">
                    {part.firstName} {part.lastName}
                  </span>
                  <span className="text-[10px] text-slate-500 tabular-nums">{att}</span>
                </div>
                <input
                  type="text"
                  value={getChildObservationInPhase(phaseKey, part.id)}
                  onChange={e => updateChildObservationInPhase(phaseKey, part, e.target.value)}
                  placeholder="Observación breve individual..."
                  className="w-full px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const handleSkipCurrentPhase = () => {
    const phaseMap: Record<number, 'phase1Circle' | 'phase2Play' | 'phase3Representation' | 'phase4Relaxation' | 'phase5TidyUp'> = {
      1: 'phase1Circle',
      2: 'phase2Play',
      3: 'phase3Representation',
      4: 'phase4Relaxation',
      5: 'phase5TidyUp'
    };
    const phaseKey = phaseMap[step];
    if (!phaseKey) return;
    setGuided(prev => ({
      ...prev,
      [phaseKey]: {
        skipped: true
      }
    }));
    setStep(prev => Math.min(6, prev + 1));
  };

  const handleFinalSubmit = async (openWeeklyPlanAfter = false) => {
    const finalSummary = sanitizeGuidedText(
      guided.closing.editableSummary?.trim() || generateGuidedSessionSummary(guided, subjectName)
    );
    const cleanedGuided: GuidedSessionData = {
      ...guided,
      closing: {
        ...guided.closing,
        highlightedAchievements: sanitizeGuidedText(guided.closing.highlightedAchievements),
        difficulties: sanitizeGuidedText(guided.closing.difficulties),
        nextSessionSuggestion: sanitizeGuidedText(guided.closing.nextSessionSuggestion),
        editableSummary: finalSummary
      }
    };

    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // Ignore
    }

    await onSubmit(
      {
        date,
        guidedSession: cleanedGuided,
        summaryText: finalSummary,
        paymentMethod,
        paymentStatus,
        paymentAmount,
        paymentDate: paymentDate || date,
        workshopAttendance,
        workshopTopic: sanitizeGuidedText(workshopTopic)
      },
      openWeeklyPlanAfter
    );
  };

  const optionBtnClass = (active: boolean, tone: 'indigo' | 'emerald' | 'amber' | 'rose' = 'indigo') => {
    if (!active) {
      return 'px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer';
    }
    if (tone === 'emerald') return 'px-3 py-2 rounded-lg text-xs font-bold border border-emerald-700 bg-emerald-700 text-white transition-colors cursor-pointer';
    if (tone === 'amber') return 'px-3 py-2 rounded-lg text-xs font-bold border border-amber-500 bg-amber-500 text-white transition-colors cursor-pointer';
    if (tone === 'rose') return 'px-3 py-2 rounded-lg text-xs font-bold border border-rose-600 bg-rose-600 text-white transition-colors cursor-pointer';
    return 'px-3 py-2 rounded-lg text-xs font-bold border border-indigo-600 bg-indigo-600 text-white transition-colors cursor-pointer';
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Draft status / Autosave bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 text-[11px] text-slate-500">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-800">{subjectName}</span>
          {subjectMeta && (
            <>
              <span aria-hidden="true">·</span>
              <span>{subjectMeta}</span>
            </>
          )}
          {lastAutosavedTime && !isEditing && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 font-medium">Borrador guardado automáticamente ({lastAutosavedTime})</span>
            </>
          )}
        </div>
        {draftRestoredNotice && !isEditing && (
          <div className="flex items-center gap-2">
            <span className="text-indigo-700 font-semibold">{draftRestoredNotice}</span>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-semibold underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reiniciar borrador</span>
            </button>
          </div>
        )}
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
        {STEP_LABELS.map((lbl, idx) => {
          const isCurrent = step === idx;
          const phaseSkipped =
            (idx === 1 && guided.phase1Circle.skipped) ||
            (idx === 2 && guided.phase2Play.skipped) ||
            (idx === 3 && guided.phase3Representation.skipped) ||
            (idx === 4 && guided.phase4Relaxation.skipped) ||
            (idx === 5 && guided.phase5TidyUp.skipped);
          return (
            <button
              key={lbl}
              type="button"
              onClick={() => setStep(idx)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : phaseSkipped
                  ? 'text-slate-400 line-through hover:text-slate-600'
                  : idx < step
                  ? 'text-emerald-800 hover:bg-white/60'
                  : 'text-slate-600 hover:bg-white/60'
              }`}
            >
              {lbl}
            </button>
          );
        })}
      </div>

      {/* STEP 0: DATOS GENERALES */}
      {step === 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Fecha de la sesión {targetType === 'paciente' ? '(DD-MM-AAAA)' : ''}
              </label>
              <input
                type={targetType === 'taller' ? 'date' : 'text'}
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                placeholder="DD-MM-AAAA"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Número de sesión</label>
              <input
                type="number"
                min={1}
                value={guided.sessionNumber}
                onChange={e =>
                  setGuided(prev => ({ ...prev, sessionNumber: Math.max(1, Number(e.target.value) || 1) }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {targetType === 'paciente' ? (
              <div>
                <label className="font-bold text-slate-700 block mb-1">Asistencia</label>
                <div className="grid grid-cols-3 gap-1">
                  {(['presente', 'ausente', 'justificado'] as SessionAttendanceStatus[]).map(st => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setGuided(prev => ({ ...prev, attendanceStatus: st }))}
                      className={optionBtnClass(
                        guided.attendanceStatus === st,
                        st === 'presente' ? 'emerald' : st === 'ausente' ? 'rose' : 'amber'
                      )}
                    >
                      {st === 'presente' ? 'Presente' : st === 'ausente' ? 'Ausente' : 'Justif.'}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label className="font-bold text-slate-700 block mb-1">Tema / Propuesta de la sesión *</label>
                <input
                  type="text"
                  value={workshopTopic}
                  onChange={e => setWorkshopTopic(e.target.value)}
                  placeholder="Ej. Circuito de saltos, equilibrio y regulación"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}
          </div>

          {/* Asistencia grupal en talleres */}
          {targetType === 'taller' && groupParticipants.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <span className="font-bold text-slate-800 block">Asistencia del grupo en esta sesión</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {groupParticipants.map(p => {
                  const rec = workshopAttendance[p.id] || { attendance: 'presente' as AttendanceStatus, observation: '' };
                  return (
                    <div key={p.id} className="p-2 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 truncate">{p.firstName} {p.lastName}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {(['presente', 'ausente', 'justificado'] as AttendanceStatus[]).map(st => (
                          <button
                            key={st}
                            type="button"
                            onClick={() =>
                              setWorkshopAttendance(prev => ({
                                ...prev,
                                [p.id]: { ...rec, attendance: st }
                              }))
                            }
                            className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                              rec.attendance === st
                                ? st === 'presente'
                                  ? 'bg-emerald-600 text-white'
                                  : st === 'justificado'
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-rose-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Objetivos seleccionables desde informe inicial o taller */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div>
              <span className="font-bold text-slate-800 block">
                Objetivos de la sesión (selecciona desde ficha inicial / taller o agrega uno)
              </span>
            </div>

            {availableObjectives.length > 0 ? (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {availableObjectives.map((goal, idx) => {
                  const checked = guided.selectedObjectives.includes(goal);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleObjective(goal)}
                      className={`w-full text-left px-3 py-2 rounded-lg border text-xs flex items-start gap-2 transition-colors cursor-pointer ${
                        checked
                          ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                          checked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <span>{goal}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                No hay objetivos iniciales registrados aún; agrega abajo el o los objetivos trabajados en esta sesión.
              </p>
            )}

            <div className="flex gap-1.5">
              <input
                type="text"
                value={customGoalInput}
                onChange={e => setCustomGoalInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomObjective();
                  }
                }}
                placeholder="Agregar otro objetivo trabajado en esta sesión..."
                className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={addCustomObjective}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-lg text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar</span>
              </button>
            </div>

            {guided.selectedObjectives.length > 0 && (
              <div className="space-y-1 pt-1">
                <span className="text-[11px] font-semibold text-slate-600 block">Seleccionados ({guided.selectedObjectives.length}):</span>
                <div className="flex flex-wrap gap-1.5">
                  {guided.selectedObjectives.map((g, gi) => (
                    <span
                      key={gi}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-indigo-300 text-indigo-900 rounded-lg text-[11px] font-medium"
                    >
                      <span>{g}</span>
                      <button
                        type="button"
                        onClick={() => toggleObjective(g)}
                        className="text-rose-600 font-bold cursor-pointer"
                        title="Quitar objetivo"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Registro de pago (solo paciente individual) */}
          {targetType === 'paciente' && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                <span>Pago de la sesión</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="font-bold text-slate-600 block mb-1 text-[11px]">Medio</label>
                  <select
                    value={paymentMethod}
                    onChange={e => {
                      const val = e.target.value as PaymentMethod;
                      setPaymentMethod(val);
                      if (val === 'Pendiente') setPaymentStatus('Pendiente');
                      if (val === 'Fonasa') setPaymentAmount(14500);
                      else if (val === 'Particular') setPaymentAmount(30000);
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Efectivo">Efectivo</option>
                    <option value="Transferencia">Transferencia</option>
                    <option value="Fonasa">Bono Fonasa</option>
                    <option value="Isapre">Reembolso Isapre</option>
                    <option value="Tarjeta">Tarjeta Débito/Crédito</option>
                    <option value="Particular">Particular</option>
                    <option value="Bono Web">Bono Web / Convenio</option>
                    <option value="Pendiente">Pendiente de Pago</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1 text-[11px]">Estado</label>
                  <select
                    value={paymentStatus}
                    onChange={e => setPaymentStatus(e.target.value as 'Pagado' | 'Pendiente' | 'En convenio')}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    <option value="Pagado">Pagado</option>
                    <option value="Pendiente">Pendiente</option>
                    <option value="En convenio">En convenio</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1 text-[11px]">Monto ($ CLP)</label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={paymentAmount}
                    onChange={e => setPaymentAmount(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1 text-[11px]">Fecha de pago</label>
                  <input
                    type="text"
                    value={paymentDate}
                    onChange={e => setPaymentDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* FASE 1: EXPLICACIÓN DE LAS FASES / SENTADO EN CÍRCULO */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Fase 1: Explicación de las fases / sentado en círculo
              </h4>
              <p className="text-[11px] text-slate-500">
                {guided.phase1Circle.skipped
                  ? 'Esta fase está marcada como omitida ("No registrada"). Completa cualquier campo para activarla.'
                  : 'Encuadre inicial, escucha y disposición al comenzar la sesión.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">¿Se sentó en el círculo?</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'si', label: 'Sí', tone: 'emerald' },
                  { id: 'con_apoyo', label: 'Con apoyo', tone: 'amber' },
                  { id: 'no', label: 'No', tone: 'rose' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase1Circle: { ...prev.phase1Circle, skipped: false, satInCircle: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase1Circle.satInCircle === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">¿Comprendió y siguió las instrucciones?</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'si', label: 'Sí', tone: 'emerald' },
                  { id: 'a_veces', label: 'A veces', tone: 'amber' },
                  { id: 'no', label: 'No', tone: 'rose' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase1Circle: { ...prev.phase1Circle, skipped: false, followedInstructions: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase1Circle.followedInstructions === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">Atención durante la explicación</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'alta', label: 'Alta', tone: 'emerald' },
                  { id: 'media', label: 'Media', tone: 'amber' },
                  { id: 'baja', label: 'Baja', tone: 'rose' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase1Circle: { ...prev.phase1Circle, skipped: false, attentionLevel: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase1Circle.attentionLevel === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">Tiempo aproximado que se mantuvo</label>
              <input
                type="text"
                value={guided.phase1Circle.attentionDuration || ''}
                onChange={e =>
                  setGuided(prev => ({
                    ...prev,
                    phase1Circle: { ...prev.phase1Circle, skipped: false, attentionDuration: e.target.value }
                  }))
                }
                placeholder="Ej. 3 a 4 minutos"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-bold text-slate-700 block">Participación y comunicación (puedes marcar varias)</label>
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'verbal', label: 'Verbal' },
                { id: 'gestos', label: 'Gestos / mirada' },
                { id: 'escucha_a_otros', label: 'Escucha a otros' }
              ] as const).map(opt => {
                const selected = (guided.phase1Circle.communicationModes || []).includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => {
                        const curr = prev.phase1Circle.communicationModes || [];
                        return {
                          ...prev,
                          phase1Circle: {
                            ...prev.phase1Circle,
                            skipped: false,
                            communicationModes: selected
                              ? curr.filter(c => c !== opt.id)
                              : [...curr, opt.id]
                          }
                        };
                      })
                    }
                    className={optionBtnClass(selected, 'indigo')}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Observación opcional (Fase 1)</label>
            <textarea
              rows={2}
              value={guided.phase1Circle.observation || ''}
              onChange={e =>
                setGuided(prev => ({
                  ...prev,
                  phase1Circle: { ...prev.phase1Circle, skipped: false, observation: e.target.value }
                }))
              }
              placeholder="Ej. Llegó entusiasta, requirió recordatorio visual para esperar turno al hablar..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {renderGroupChildObservationsBlock('phase1Circle')}
        </div>
      )}

      {/* FASE 2: JUEGO */}
      {step === 2 && (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Fase 2: Juego</h4>
            <p className="text-[11px] text-slate-500">
              {guided.phase2Play.skipped
                ? 'Esta fase está marcada como omitida ("No registrada"). Completa cualquier campo para activarla.'
                : 'Modalidad de juego, movimiento, materiales, relación social y respuesta a objetivos.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="font-bold text-slate-700 block">Modalidad de juego (puedes marcar una o varias)</label>
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'libre', label: 'Juego libre' },
                { id: 'guiado', label: 'Juego guiado' },
                { id: 'estructurado', label: 'Juego estructurado' }
              ] as Array<{ id: GuidedPlayModality; label: string }>).map(opt => {
                const selected = (guided.phase2Play.modalities || []).includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => {
                        const curr = prev.phase2Play.modalities || [];
                        return {
                          ...prev,
                          phase2Play: {
                            ...prev.phase2Play,
                            skipped: false,
                            modalities: selected ? curr.filter(m => m !== opt.id) : [...curr, opt.id]
                          }
                        };
                      })
                    }
                    className={optionBtnClass(selected, 'indigo')}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">¿A qué jugó y qué materiales eligió?</label>
            <input
              type="text"
              value={guided.phase2Play.playAndMaterials || ''}
              onChange={e =>
                setGuided(prev => ({
                  ...prev,
                  phase2Play: { ...prev.phase2Play, skipped: false, playAndMaterials: e.target.value }
                }))
              }
              placeholder="Ej. Circuito con colchonetas, túnel de tela, aros y pelotas blandas"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">
                Movimiento (equilibrio, salto, desplazamiento, coordinación, tono y postura)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'logrado', label: 'Logrado', tone: 'emerald' },
                  { id: 'en_proceso', label: 'En proceso', tone: 'amber' },
                  { id: 'dificultad', label: 'Dificultad', tone: 'rose' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase2Play: { ...prev.phase2Play, skipped: false, movementStatus: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase2Play.movementStatus === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">Relación con los objetos, el espacio y el otro</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'solo', label: 'Juega solo' },
                  { id: 'en_paralelo', label: 'En paralelo' },
                  { id: 'con_otros', label: 'Con otros' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase2Play: { ...prev.phase2Play, skipped: false, socialRelation: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase2Play.socialRelation === opt.id, 'indigo')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">
                ¿Cumplió los objetivos de la sesión? Respuesta observada
              </label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'Mejoró', label: 'Mejoró', tone: 'emerald' },
                  { id: 'Se mantuvo', label: 'Se mantuvo', tone: 'amber' },
                  { id: 'Retrocedió', label: 'Retrocedió', tone: 'rose' }
                ] as Array<{ id: SessionPerformanceRating; label: string; tone: 'emerald' | 'amber' | 'rose' }>).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase2Play: { ...prev.phase2Play, skipped: false, metSessionGoals: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase2Play.metSessionGoals === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Qué se trabajó y cómo respondió</label>
              <input
                type="text"
                value={guided.phase2Play.workedAndResponse || ''}
                onChange={e =>
                  setGuided(prev => ({
                    ...prev,
                    phase2Play: { ...prev.phase2Play, skipped: false, workedAndResponse: e.target.value }
                  }))
                }
                placeholder="Ej. Saltos bipodales y turnos; completó 4 circuitos con calma"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <span className="font-bold text-slate-800 block">
              Regulación emocional y conducta (tolerancia a la frustración, cambios y apoyos)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <span className="text-[11px] font-semibold text-slate-600 block mb-1">Tolerancia a frustración</span>
                <div className="flex flex-wrap gap-1">
                  {([
                    { id: 'adecuada', label: 'Adecuada' },
                    { id: 'en_proceso', label: 'En proceso' },
                    { id: 'requiere_apoyo', label: 'Req. apoyo' }
                  ] as const).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setGuided(prev => ({
                          ...prev,
                          phase2Play: { ...prev.phase2Play, skipped: false, frustrationTolerance: opt.id }
                        }))
                      }
                      className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                        guided.phase2Play.frustrationTolerance === opt.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-600 block mb-1">Cambios de actividad</span>
                <div className="flex flex-wrap gap-1">
                  {([
                    { id: 'fluida', label: 'Fluida' },
                    { id: 'con_anticipacion', label: 'Con anticip.' },
                    { id: 'con_dificultad', label: 'Con dif.' }
                  ] as const).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setGuided(prev => ({
                          ...prev,
                          phase2Play: { ...prev.phase2Play, skipped: false, activityTransitions: opt.id }
                        }))
                      }
                      className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                        guided.phase2Play.activityTransitions === opt.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-600 block mb-1">Necesidad de apoyo</span>
                <div className="flex flex-wrap gap-1">
                  {([
                    { id: 'minimo', label: 'Mínimo' },
                    { id: 'moderado', label: 'Moderado' },
                    { id: 'constante', label: 'Constante' }
                  ] as const).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setGuided(prev => ({
                          ...prev,
                          phase2Play: { ...prev.phase2Play, skipped: false, supportNeeded: opt.id }
                        }))
                      }
                      className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                        guided.phase2Play.supportNeeded === opt.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <input
              type="text"
              value={guided.phase2Play.emotionalRegulation || ''}
              onChange={e =>
                setGuided(prev => ({
                  ...prev,
                  phase2Play: { ...prev.phase2Play, skipped: false, emotionalRegulation: e.target.value }
                }))
              }
              placeholder="Observación de regulación emocional / conducta durante el juego (opcional)"
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {renderGroupChildObservationsBlock('phase2Play')}
        </div>
      )}

      {/* FASE 3: REPRESENTACIÓN */}
      {step === 3 && (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Fase 3: Representación</h4>
            <p className="text-[11px] text-slate-500">
              {guided.phase3Representation.skipped
                ? 'Esta fase está marcada como omitida ("No registrada"). Completa cualquier campo para activarla.'
                : 'Capacidad para expresar, simbolizar o relatar lo vivenciado en la sesión.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="font-bold text-slate-700 block">Tipo de representación (puedes marcar una o varias)</label>
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'dibujo', label: 'Dibujo' },
                { id: 'construccion', label: 'Construcción' },
                { id: 'modelado', label: 'Modelado' },
                { id: 'juego_simbolico', label: 'Juego simbólico' },
                { id: 'verbalizacion', label: 'Verbalización' }
              ] as Array<{ id: GuidedRepresentationType; label: string }>).map(opt => {
                const selected = (guided.phase3Representation.representationTypes || []).includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => {
                        const curr = prev.phase3Representation.representationTypes || [];
                        return {
                          ...prev,
                          phase3Representation: {
                            ...prev.phase3Representation,
                            skipped: false,
                            representationTypes: selected ? curr.filter(t => t !== opt.id) : [...curr, opt.id]
                          }
                        };
                      })
                    }
                    className={optionBtnClass(selected, 'indigo')}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">¿Pudo expresar o contar lo que jugó?</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'si', label: 'Sí', tone: 'emerald' },
                  { id: 'con_apoyo', label: 'Con apoyo', tone: 'amber' },
                  { id: 'no', label: 'No', tone: 'rose' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase3Representation: {
                          ...prev.phase3Representation,
                          skipped: false,
                          couldExpressPlay: opt.id
                        }
                      }))
                    }
                    className={optionBtnClass(guided.phase3Representation.couldExpressPlay === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">Nivel de elaboración</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'simple', label: 'Simple' },
                  { id: 'intermedio', label: 'Intermedio' },
                  { id: 'complejo', label: 'Complejo' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase3Representation: {
                          ...prev.phase3Representation,
                          skipped: false,
                          elaborationLevel: opt.id
                        }
                      }))
                    }
                    className={optionBtnClass(guided.phase3Representation.elaborationLevel === opt.id, 'indigo')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Observaciones relevantes: contenidos, emociones, creatividad (opcional)
            </label>
            <textarea
              rows={3}
              value={guided.phase3Representation.observation || ''}
              onChange={e =>
                setGuided(prev => ({
                  ...prev,
                  phase3Representation: { ...prev.phase3Representation, skipped: false, observation: e.target.value }
                }))
              }
              placeholder="Ej. Dibujó el puente de bloques y contó que pasó por encima sin miedo..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {renderGroupChildObservationsBlock('phase3Representation')}
        </div>
      )}

      {/* FASE 4: RELAJACIÓN */}
      {step === 4 && (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Fase 4: Relajación</h4>
            <p className="text-[11px] text-slate-500">
              {guided.phase4Relaxation.skipped
                ? 'Esta fase está marcada como omitida ("No registrada"). Completa cualquier campo para activarla.'
                : 'Regreso a la calma, respiración y respuesta tónico-emocional.'}
            </p>
          </div>

          {preparedStories.length > 0 && (() => {
            const latestStory = preparedStories[0];
            return (
              <div className="p-3.5 bg-cyan-50 border border-cyan-300 rounded-2xl space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-cyan-800 shrink-0" />
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider bg-cyan-700 text-white px-2 py-0.5 rounded-full">
                        Cuento preparado para esta sesión
                      </span>
                      <div className="font-bold text-slate-900 text-xs mt-1">
                        {latestStory.title}{' '}
                        <span className="text-[11px] font-normal text-slate-500">
                          ({formatDateDMY(latestStory.createdDate)} · {latestStory.wordCount} palabras)
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowPreparedStoryReader(v => !v)}
                      className="px-2.5 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white font-bold text-[11px] cursor-pointer"
                    >
                      {showPreparedStoryReader ? 'Ocultar cuento' : 'Leer en sesión'}
                    </button>
                    <button
                      type="button"
                      onClick={() => printRelaxationStory(latestStory, { largeFont: true })}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-cyan-300 text-cyan-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      <span>Letra grande</span>
                    </button>
                  </div>
                </div>
                {showPreparedStoryReader && (
                  <div className="bg-white border border-cyan-200 rounded-xl p-3.5 max-h-64 overflow-y-auto space-y-2 text-sm leading-relaxed text-slate-800 font-serif whitespace-pre-line">
                    {latestStory.storyText}
                    {latestStory.breathingClosingCue && (
                      <div className="pt-2 border-t border-cyan-100 text-xs font-sans font-semibold text-cyan-800 italic">
                        Cierre de respiración: {latestStory.breathingClosingCue}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">¿Aceptó la actividad de relajación?</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'logro', label: 'Logró', tone: 'emerald' },
                  { id: 'con_ayuda', label: 'Con ayuda', tone: 'amber' },
                  { id: 'no_logro', label: 'No logró', tone: 'rose' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase4Relaxation: { ...prev.phase4Relaxation, skipped: false, acceptedActivity: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase4Relaxation.acceptedActivity === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Tiempo aproximado de calma</label>
              <input
                type="text"
                value={guided.phase4Relaxation.calmDuration || ''}
                onChange={e =>
                  setGuided(prev => ({
                    ...prev,
                    phase4Relaxation: { ...prev.phase4Relaxation, skipped: false, calmDuration: e.target.value }
                  }))
                }
                placeholder="Ej. 3 a 5 minutos"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Respuesta corporal y emocional (tono, respiración, regulación)
            </label>
            <input
              type="text"
              value={guided.phase4Relaxation.corporalEmotionalResponse || ''}
              onChange={e =>
                setGuided(prev => ({
                  ...prev,
                  phase4Relaxation: {
                    ...prev.phase4Relaxation,
                    skipped: false,
                    corporalEmotionalResponse: e.target.value
                  }
                }))
              }
              placeholder="Ej. Respiración más lenta, disminuyó tensión en hombros al usar manta"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Observación opcional (Fase 4)</label>
            <textarea
              rows={2}
              value={guided.phase4Relaxation.observation || ''}
              onChange={e =>
                setGuided(prev => ({
                  ...prev,
                  phase4Relaxation: { ...prev.phase4Relaxation, skipped: false, observation: e.target.value }
                }))
              }
              placeholder="Comentarios adicionales del cierre tónico..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {renderGroupChildObservationsBlock('phase4Relaxation')}
        </div>
      )}

      {/* FASE 5: ORDENAR LA SALA */}
      {step === 5 && (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Fase 5: Ordenar la sala</h4>
            <p className="text-[11px] text-slate-500">
              {guided.phase5TidyUp.skipped
                ? 'Esta fase está marcada como omitida ("No registrada"). Completa cualquier campo para activarla.'
                : 'Participación al guardar materiales, cooperación y cierre de la sesión.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">Participación al ordenar</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'activa', label: 'Activa', tone: 'emerald' },
                  { id: 'con_ayuda', label: 'Con ayuda', tone: 'amber' },
                  { id: 'no_participo', label: 'No participó', tone: 'rose' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase5TidyUp: { ...prev.phase5TidyUp, skipped: false, participation: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase5TidyUp.participation === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 block">¿Siguió la consigna de ordenar?</label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'si', label: 'Sí', tone: 'emerald' },
                  { id: 'con_apoyo', label: 'Con apoyo', tone: 'amber' },
                  { id: 'no', label: 'No', tone: 'rose' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setGuided(prev => ({
                        ...prev,
                        phase5TidyUp: { ...prev.phase5TidyUp, skipped: false, followedTidyInstruction: opt.id }
                      }))
                    }
                    className={optionBtnClass(guided.phase5TidyUp.followedTidyInstruction === opt.id, opt.tone)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Cooperación con otros y manejo de la transición</label>
            <input
              type="text"
              value={guided.phase5TidyUp.cooperationAndTransition || ''}
              onChange={e =>
                setGuided(prev => ({
                  ...prev,
                  phase5TidyUp: {
                    ...prev.phase5TidyUp,
                    skipped: false,
                    cooperationAndTransition: e.target.value
                  }
                }))
              }
              placeholder="Ej. Guardó pelotas junto a un compañero y aceptó despedirse con calma"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Observación opcional (Fase 5)</label>
            <textarea
              rows={2}
              value={guided.phase5TidyUp.observation || ''}
              onChange={e =>
                setGuided(prev => ({
                  ...prev,
                  phase5TidyUp: { ...prev.phase5TidyUp, skipped: false, observation: e.target.value }
                }))
              }
              placeholder="Observación breve de transición de cierre..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {renderGroupChildObservationsBlock('phase5TidyUp')}
        </div>
      )}

      {/* PASO 6: CIERRE DE LA NOTA Y RESUMEN EDITABLE */}
      {step === 6 && (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Cierre de la nota</h4>
            <p className="text-[11px] text-slate-500">
              Evalúa el desempeño general por área, registra logros/sugerencias y revisa el resumen editable antes de guardar.
            </p>
          </div>

          {/* Sugerencia automática de objetivo si hay dificultad recurrente con instrucciones en Fase 1 o 2 */}
          {instructionSuggestion.shouldSuggest && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl space-y-2">
              <div className="flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <span className="font-bold text-amber-950 block">
                    Sugerencia automática de objetivo clínico
                  </span>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    {instructionSuggestion.reason} Se sugiere agregar el objetivo:{' '}
                    <strong>"{INSTRUCTION_GOAL_SUGGESTION}"</strong>.
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={goalAddedConfirmation}
                  onClick={async () => {
                    setGuided(prev => ({
                      ...prev,
                      selectedObjectives: Array.from(
                        new Set([...prev.selectedObjectives, INSTRUCTION_GOAL_SUGGESTION])
                      ),
                      suggestedInstructionGoalAccepted: true
                    }));
                    if (onAcceptInstructionGoal) {
                      await onAcceptInstructionGoal(INSTRUCTION_GOAL_SUGGESTION);
                    }
                    setGoalAddedConfirmation(true);
                  }}
                  className="px-3 py-1.5 bg-amber-700 hover:bg-amber-600 text-white rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  {goalAddedConfirmation
                    ? 'Objetivo agregado a la sesión y ficha'
                    : 'Agregar objetivo a la ficha y sesión'}
                </button>
              </div>
            </div>
          )}

          {/* Desempeño general por área (7 áreas) */}
          <div className="space-y-2">
            <label className="font-bold text-slate-700 block">Desempeño general por área</label>
            <div className="space-y-2">
              {GUIDED_CLOSING_AREAS.map(area => {
                const currentRating = guided.closing.areaPerformance[area.key] || 'Se mantuvo';
                const currentNote = guided.closing.areaNotes?.[area.key] || '';
                return (
                  <div
                    key={area.key}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex-1 min-w-0">
                      <span className="font-bold text-slate-800 block">{area.label}</span>
                      <input
                        type="text"
                        value={currentNote}
                        onChange={e =>
                          setGuided(prev => ({
                            ...prev,
                            closing: {
                              ...prev.closing,
                              areaNotes: {
                                ...(prev.closing.areaNotes || {}),
                                [area.key]: e.target.value
                              }
                            }
                          }))
                        }
                        placeholder={`${area.shortDesc} (nota opcional)`}
                        className="w-full mt-1 px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md outline-hidden"
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {(['Mejoró', 'Se mantuvo', 'Retrocedió'] as SessionPerformanceRating[]).map(rating => (
                        <button
                          key={rating}
                          type="button"
                          onClick={() =>
                            setGuided(prev => ({
                              ...prev,
                              closing: {
                                ...prev.closing,
                                areaPerformance: {
                                  ...prev.closing.areaPerformance,
                                  [area.key as GuidedClosingAreaKey]: rating
                                }
                              }
                            }))
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                            currentRating === rating
                              ? rating === 'Mejoró'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : rating === 'Retrocedió'
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {rating}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Logros destacados</label>
              <textarea
                rows={2}
                value={guided.closing.highlightedAchievements}
                onChange={e =>
                  setGuided(prev => ({
                    ...prev,
                    closing: { ...prev.closing, highlightedAchievements: e.target.value }
                  }))
                }
                placeholder="Avances clave de hoy..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Dificultades</label>
              <textarea
                rows={2}
                value={guided.closing.difficulties}
                onChange={e =>
                  setGuided(prev => ({
                    ...prev,
                    closing: { ...prev.closing, difficulties: e.target.value }
                  }))
                }
                placeholder="Aspectos que costaron más..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Sugerencia próxima sesión</label>
              <textarea
                rows={2}
                value={guided.closing.nextSessionSuggestion}
                onChange={e =>
                  setGuided(prev => ({
                    ...prev,
                    closing: { ...prev.closing, nextSessionSuggestion: e.target.value }
                  }))
                }
                placeholder="Propuesta o ajuste para la siguiente..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Resumen de 3 a 5 líneas editable */}
          <div className="p-3 bg-indigo-50/50 border border-indigo-200 rounded-xl space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-bold text-slate-800 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-indigo-600" />
                <span>Resumen automático (3 a 5 líneas, editable — fases omitidas figuran como "No registrada")</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setSummaryManuallyEdited(false);
                  setGuided(prev => ({
                    ...prev,
                    closing: {
                      ...prev.closing,
                      editableSummary: generateGuidedSessionSummary(prev, subjectName)
                    }
                  }));
                }}
                className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
              >
                Regenerar desde fases
              </button>
            </div>
            <textarea
              rows={5}
              required
              value={guided.closing.editableSummary}
              onChange={e => {
                setSummaryManuallyEdited(true);
                setGuided(prev => ({
                  ...prev,
                  closing: { ...prev.closing, editableSummary: e.target.value }
                }));
              }}
              className="w-full px-3 py-2 bg-white border border-indigo-300 rounded-lg text-xs leading-relaxed outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      )}

      {/* Footer navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-2 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep(prev => Math.max(0, prev - 1))}
              className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {step >= 1 && step <= 5 && (
            <button
              type="button"
              onClick={handleSkipCurrentPhase}
              className="px-3.5 py-2 border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Omitir fase</span>
            </button>
          )}

          {step < 6 ? (
            <button
              type="button"
              onClick={() => setStep(prev => Math.min(6, prev + 1))}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Siguiente</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <>
              {targetType === 'paciente' && (
                <button
                  type="button"
                  onClick={() => handleFinalSubmit(true)}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Guardar y Abrir Pauta Semanal</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleFinalSubmit(false)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isEditing ? 'Actualizar Nota Guiada' : 'Guardar Nota Guiada'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

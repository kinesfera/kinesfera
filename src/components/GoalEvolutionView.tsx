import React, { useEffect, useMemo, useState } from 'react';
import {
  ClinicalEvaluations,
  ComprehensiveReport,
  GoalAchievementStatus,
  GoalAreaCategory,
  GoalTrackingIndicatorType,
  HineEvaluationRecord,
  MeasurableGoalRecord,
  ProgressNote,
  User
} from '../types';
import {
  ALL_GOAL_STATUS_OPTIONS,
  GOAL_AREA_OPTIONS,
  HINE_MOTOR_MILESTONE_OPTIONS,
  buildSuggestedGoalsFromInitialReport,
  evaluateMeasurableGoal
} from '../utils/goalEvolutionHelper';
import { HINE_SECTIONS, resolveHineEvaluations } from '../utils/hineHelper';
import { loadHineEvaluationsForPatient } from '../services/hineEvaluationService';
import { formatDateDMY } from '../utils/ageHelper';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  X
} from 'lucide-react';

interface GoalEvolutionViewProps {
  uid: string;
  patients: User[];
  selectedPatientId: string;
  onSelectPatient: (patientId: string) => void;
  evaluationsData: Record<string, ClinicalEvaluations>;
  comprehensiveReports: ComprehensiveReport[];
  progressNotes: ProgressNote[];
  measurableGoals: MeasurableGoalRecord[];
  onSaveGoal: (goal: MeasurableGoalRecord) => Promise<void> | void;
  onDeleteGoal: (goalId: string) => Promise<void> | void;
}

const STATUS_BADGE_STYLES: Record<GoalAchievementStatus, string> = {
  Logrado: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  'En progreso': 'bg-blue-100 text-blue-900 border-blue-300',
  'Sin cambios': 'bg-amber-100 text-amber-900 border-amber-300',
  Retroceso: 'bg-rose-100 text-rose-900 border-rose-300',
  'Sin datos suficientes': 'bg-slate-100 text-slate-700 border-slate-300'
};

export const GoalEvolutionView: React.FC<GoalEvolutionViewProps> = ({
  uid,
  patients,
  selectedPatientId,
  onSelectPatient,
  evaluationsData,
  comprehensiveReports,
  progressNotes,
  measurableGoals,
  onSaveGoal,
  onDeleteGoal
}) => {
  const currentPatient = patients.find(p => p.id === selectedPatientId) || patients[0];
  const currentEval = currentPatient ? evaluationsData[currentPatient.id] : undefined;

  const [hineHistory, setHineHistory] = useState<HineEvaluationRecord[]>([]);
  const [loadingHine, setLoadingHine] = useState(false);

  const [showGoalModal, setShowGoalModal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [formText, setFormText] = useState('');
  const [formArea, setFormArea] = useState<GoalAreaCategory>('Postura');
  const [formIndicator, setFormIndicator] = useState<GoalTrackingIndicatorType>('progress_note');
  const [formHineSections, setFormHineSections] = useState<string[]>([]);
  const [formHineItems, setFormHineItems] = useState<string[]>([]);
  const [formMilestoneKey, setFormMilestoneKey] = useState<string>('');
  const [formPsychomotorArea, setFormPsychomotorArea] = useState<string>('');
  const [formStatusOverride, setFormStatusOverride] = useState<GoalAchievementStatus | ''>('');
  const [formOverrideNote, setFormOverrideNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!currentPatient?.id) {
      setHineHistory([]);
      return;
    }
    let cancelled = false;
    setLoadingHine(true);
    loadHineEvaluationsForPatient(currentPatient.id, uid)
      .then(list => {
        if (!cancelled) setHineHistory(list);
      })
      .catch(() => {
        if (!cancelled) setHineHistory([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHine(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentPatient?.id, uid]);

  const resolvedHineList = useMemo(
    () =>
      resolveHineEvaluations(
        hineHistory,
        currentEval?.hineExam,
        currentEval?.evaluationDate
      ),
    [hineHistory, currentEval?.hineExam, currentEval?.evaluationDate]
  );

  const hasHineData = resolvedHineList.length > 0;

  const patientNotes = useMemo(
    () => (currentPatient ? progressNotes.filter(n => n.patientId === currentPatient.id) : []),
    [progressNotes, currentPatient]
  );

  const patientGoals = useMemo(
    () =>
      currentPatient
        ? measurableGoals.filter(g => g.patientId === currentPatient.id && g.active !== false)
        : [],
    [measurableGoals, currentPatient]
  );

  const evaluatedGoals = useMemo(
    () =>
      patientGoals.map(goal =>
        evaluateMeasurableGoal({
          goal,
          patientNotes,
          hineHistory,
          embeddedHineExam: currentEval?.hineExam,
          fallbackEvalDate: currentEval?.evaluationDate
        })
      ),
    [patientGoals, patientNotes, hineHistory, currentEval?.hineExam, currentEval?.evaluationDate]
  );

  const suggestedFromInitial = useMemo(() => {
    if (!currentPatient) return [];
    return buildSuggestedGoalsFromInitialReport({
      patientId: currentPatient.id,
      userId: uid,
      evaluations: currentEval,
      comprehensiveReports,
      existingGoals: patientGoals,
      hasHine: hasHineData
    });
  }, [currentPatient, uid, currentEval, comprehensiveReports, patientGoals, hasHineData]);

  const counts = useMemo(() => {
    const map: Record<GoalAchievementStatus, number> = {
      Logrado: 0,
      'En progreso': 0,
      'Sin cambios': 0,
      Retroceso: 0,
      'Sin datos suficientes': 0
    };
    evaluatedGoals.forEach(e => {
      map[e.effectiveStatus] = (map[e.effectiveStatus] || 0) + 1;
    });
    return map;
  }, [evaluatedGoals]);

  const resetForm = () => {
    setEditingGoalId(null);
    setFormText('');
    setFormArea(hasHineData ? 'Tono muscular' : 'Postura');
    setFormIndicator(hasHineData ? 'hine_section' : 'progress_note');
    setFormHineSections([]);
    setFormHineItems([]);
    setFormMilestoneKey('');
    setFormPsychomotorArea('');
    setFormStatusOverride('');
    setFormOverrideNote('');
  };

  const openEditGoal = (g: MeasurableGoalRecord) => {
    setEditingGoalId(g.id);
    setFormText(g.text);
    setFormArea((g.area as GoalAreaCategory) || 'Otro');
    setFormIndicator(g.trackingIndicatorType || 'progress_note');
    setFormHineSections(g.linkedHineSectionKeys || []);
    setFormHineItems(g.linkedHineItemKeys || []);
    setFormMilestoneKey(g.linkedMilestoneKey || '');
    setFormPsychomotorArea(g.linkedPsychomotorArea || '');
    setFormStatusOverride(g.statusOverride || '');
    setFormOverrideNote(g.statusOverrideNote || '');
    setShowGoalModal(true);
  };

  const handleSaveGoalForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPatient || !formText.trim()) return;
    const nowIso = new Date().toISOString();
    const existing = patientGoals.find(g => g.id === editingGoalId);
    const goal: MeasurableGoalRecord = {
      id: editingGoalId || `goal_${currentPatient.id}_${Date.now()}`,
      userId: uid,
      patientId: currentPatient.id,
      text: formText.trim(),
      area: formArea,
      trackingIndicatorType: formIndicator,
      linkedHineSectionKeys: formHineSections,
      linkedHineItemKeys: formHineItems,
      linkedMilestoneKey: formMilestoneKey || undefined,
      linkedPsychomotorArea: formPsychomotorArea || undefined,
      source: existing?.source || 'manual',
      statusOverride: formStatusOverride || null,
      statusOverrideNote: formOverrideNote.trim() || undefined,
      statusOverrideDate: formStatusOverride ? nowIso.slice(0, 10) : undefined,
      active: true,
      createdDate: existing?.createdDate || nowIso.slice(0, 10),
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };
    await onSaveGoal(goal);
    setShowGoalModal(false);
    resetForm();
    setNotice('Objetivo medible guardado en Firebase.');
  };

  const handleImportInitialSuggestions = async () => {
    if (suggestedFromInitial.length === 0) return;
    for (const g of suggestedFromInitial) {
      await onSaveGoal(g);
    }
    setNotice(
      `Se registraron ${suggestedFromInitial.length} objetivo(s) desde el informe inicial sin modificar el informe original.`
    );
  };

  const handleQuickOverride = async (
    goal: MeasurableGoalRecord,
    newStatus: GoalAchievementStatus | ''
  ) => {
    const nowIso = new Date().toISOString();
    await onSaveGoal({
      ...goal,
      statusOverride: newStatus || null,
      statusOverrideDate: newStatus ? nowIso.slice(0, 10) : undefined,
      updatedAt: nowIso
    });
    setNotice(
      newStatus
        ? `Estado actualizado manualmente a "${newStatus}".`
        : 'Se restauró el cálculo automático del objetivo.'
    );
  };

  const toggleSelection = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter(i => i !== value) : [...list, value]);
  };

  return (
    <div className="space-y-6">
      {/* Header & Patient Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-700 text-white text-[10px] font-black uppercase tracking-wider">
              Evolución de objetivos
            </span>
            {hasHineData && (
              <span className="px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold">
                HINE disponible ({resolvedHineList.length} eval.)
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900">
            Seguimiento Medible por Objetivos {currentPatient ? `· ${currentPatient.firstName} ${currentPatient.lastName}` : ''}
          </h2>
          <p className="text-xs text-slate-600">
            Vincula cada objetivo del informe inicial con ítems/secciones HINE, hitos motores o notas de progreso. Los ítems sin completar aparecen como &quot;Sin registrar&quot; y nunca se modifican datos antiguos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={currentPatient?.id || ''}
            onChange={e => onSelectPatient(e.target.value)}
            className="text-xs font-bold bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-indigo-500 cursor-pointer"
          >
            {patients.length === 0 ? (
              <option value="">(Sin usuarios registrados)</option>
            ) : (
              patients.map(p => (
                <option key={p.id} value={p.id}>
                  {p.firstName} {p.lastName}
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            disabled={!currentPatient}
            onClick={() => {
              resetForm();
              setShowGoalModal(true);
            }}
            className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo objetivo medible</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI strip */}
      {currentPatient && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          {ALL_GOAL_STATUS_OPTIONS.map(st => (
            <div
              key={st}
              className={`rounded-2xl border p-3 ${STATUS_BADGE_STYLES[st]}`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">{st}</div>
              <div className="text-2xl font-black mt-0.5">{counts[st]}</div>
            </div>
          ))}
        </div>
      )}

      {/* Import suggestions from initial report */}
      {currentPatient && suggestedFromInitial.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-black text-amber-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-700" />
              <span>
                Se detectaron {suggestedFromInitial.length} objetivo(s) del informe inicial sin registrar como medibles
              </span>
            </div>
            <p className="text-amber-800">
              Al importarlos se crean copias en &quot;Objetivos medibles&quot; y el informe inicial permanece intacto.
            </p>
          </div>
          <button
            type="button"
            onClick={handleImportInitialSuggestions}
            className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-600 text-white font-bold shrink-0 cursor-pointer"
          >
            Importar sugeridos ({suggestedFromInitial.length})
          </button>
        </div>
      )}

      {loadingHine && (
        <div className="text-xs text-slate-500">Cargando historial HINE del usuario...</div>
      )}

      {/* Goal cards */}
      {!currentPatient ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-xs">
          Selecciona o registra un usuario para gestionar la evolución de sus objetivos.
        </div>
      ) : evaluatedGoals.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Target className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            Aún no hay objetivos medibles registrados para {currentPatient.firstName}.
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Puedes importar los objetivos del informe inicial o crear uno nuevo vinculado a ítems/secciones HINE, hitos motores o notas de progreso.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {evaluatedGoals.map(ev => {
            const { goal, effectiveStatus, autoStatus, isOverridden, hineRows, hineSeries, timeline } = ev;
            return (
              <div
                key={goal.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4 text-xs"
              >
                {/* Goal Header */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase ${STATUS_BADGE_STYLES[effectiveStatus]}`}
                      >
                        {effectiveStatus}
                      </span>
                      {isOverridden && (
                        <span className="text-[10px] text-slate-500 font-semibold">
                          (Manual · auto: {autoStatus})
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold text-[10px]">
                        {goal.area}
                      </span>
                      {goal.source === 'informe_inicial' && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                          Informe inicial
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-black text-slate-900">{goal.text}</h3>
                    <p className="text-[11px] text-slate-600">
                      <strong>Última evidencia:</strong> {ev.lastEvidenceText}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={goal.statusOverride || ''}
                      onChange={e => handleQuickOverride(goal, e.target.value as GoalAchievementStatus | '')}
                      title="Ajustar estado manualmente o volver a automático"
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      <option value="">Auto ({autoStatus})</option>
                      {ALL_GOAL_STATUS_OPTIONS.map(st => (
                        <option key={st} value={st}>
                          Manual: {st}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => openEditGoal(goal)}
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                      title="Editar objetivo"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(goal.id)}
                      className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                      title="Eliminar objetivo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* HINE Comparison Table + Bar Chart */}
                {hineRows.length > 0 && (
                  <div className="space-y-3">
                    <div className="text-[11px] font-black text-teal-800 uppercase tracking-wider flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>Evolución HINE vinculada (solo puntajes registrados)</span>
                    </div>
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 font-bold">
                          <tr>
                            <th className="py-2 px-3">Indicador</th>
                            <th className="py-2 px-3">Inicial</th>
                            <th className="py-2 px-3">Anterior</th>
                            <th className="py-2 px-3">Actual</th>
                            <th className="py-2 px-3">Cambio</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-[11px]">
                          {hineRows.map(row => (
                            <tr key={row.id}>
                              <td className="py-2 px-3 font-bold text-slate-800">{row.label}</td>
                              <td className="py-2 px-3">
                                <span className="font-mono font-bold">{row.initialDisplay}</span>
                                {row.initialDate && (
                                  <span className="block text-[9px] text-slate-400">
                                    {formatDateDMY(row.initialDate)}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3">
                                <span className="font-mono">{row.previousDisplay}</span>
                                {row.previousDate && (
                                  <span className="block text-[9px] text-slate-400">
                                    {formatDateDMY(row.previousDate)}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3">
                                <span className="font-mono font-bold text-slate-900">{row.currentDisplay}</span>
                                {row.currentDate && (
                                  <span className="block text-[9px] text-slate-400">
                                    {formatDateDMY(row.currentDate)}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3">
                                <span
                                  className={`inline-flex items-center gap-1 font-bold ${
                                    row.trend === 'up'
                                      ? 'text-emerald-700'
                                      : row.trend === 'down'
                                      ? 'text-rose-700'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {row.trend === 'up' && <ArrowUp className="w-3 h-3" />}
                                  {row.trend === 'down' && <ArrowDown className="w-3 h-3" />}
                                  {row.trend === 'equal' && <ArrowRight className="w-3 h-3" />}
                                  {row.changeLabel}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Visual Longitudinal Chart */}
                    {hineSeries.some(pt => pt.value !== null) && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                        <div className="text-[10px] font-bold text-slate-600 uppercase">
                          Gráfico por evaluación ({hineRows.find(r => r.maxScore !== null && r.initialNumeric !== null)?.label})
                        </div>
                        <div className="flex items-end gap-3 h-24 pt-2">
                          {hineSeries.map((pt, i) => {
                            const max = pt.maxScore || 1;
                            const pct = pt.value !== null ? Math.max(8, Math.round((pt.value / max) * 100)) : 0;
                            return (
                              <div key={`${pt.date}_${i}`} className="flex flex-col items-center gap-1 flex-1 min-w-[44px]">
                                <span className="text-[10px] font-mono font-bold text-slate-800">
                                  {pt.value !== null ? `${pt.value}/${max}` : 'S/R'}
                                </span>
                                <div className="w-full max-w-[36px] h-14 bg-slate-200/70 rounded-t-md flex items-end overflow-hidden">
                                  {pt.value !== null && (
                                    <div
                                      className="w-full bg-teal-600 rounded-t-md transition-all"
                                      style={{ height: `${pct}%` }}
                                    />
                                  )}
                                </div>
                                <span className="text-[9px] text-slate-500">{pt.label}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Per-goal Timeline */}
                <div className="space-y-2">
                  <div className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    <span>Línea de tiempo de evidencia ({timeline.length})</span>
                  </div>
                  {timeline.length === 0 ? (
                    <div className="text-[11px] text-slate-400 bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-slate-400" />
                      <span>Sin datos suficientes todavía. Vincula este objetivo en las notas de progreso o en evaluaciones HINE.</span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {timeline.map((item, idx) => (
                        <div
                          key={`${goal.id}_tl_${idx}`}
                          className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-50 border border-slate-100 text-[11px]"
                        >
                          <span className="font-mono font-bold text-slate-700 shrink-0 w-20">
                            {item.date !== 'Sin fecha' ? formatDateDMY(item.date) : 'Sin fecha'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-sm bg-white border border-slate-200 text-[9px] font-bold text-slate-600 shrink-0">
                            {item.source}
                          </span>
                          <span className="text-slate-700 leading-snug">{item.snippet}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Measurable Goal */}
      {showGoalModal && currentPatient && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">
                {editingGoalId ? 'Editar objetivo medible' : 'Registrar objetivo medible'} · {currentPatient.firstName}
              </h3>
              <button type="button" onClick={() => setShowGoalModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGoalForm} className="space-y-4">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Texto del objetivo medible</label>
                <textarea
                  required
                  rows={2}
                  value={formText}
                  onChange={e => setFormText(e.target.value)}
                  placeholder="Ej. Mejorar control cefálico y simetría postural en sedestación con apoyo"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Área</label>
                  <select
                    value={formArea}
                    onChange={e => setFormArea(e.target.value as GoalAreaCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50"
                  >
                    {GOAL_AREA_OPTIONS.map(a => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Indicador de seguimiento</label>
                  <select
                    value={formIndicator}
                    onChange={e => setFormIndicator(e.target.value as GoalTrackingIndicatorType)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50"
                  >
                    <option value="progress_note">Observación en nota de progreso</option>
                    <option value="psychomotor_area">Componente psicomotor (Cierre guiado)</option>
                    <option value="hine_section">Sección HINE (puntaje completo)</option>
                    <option value="hine_item">Ítem específico HINE (0 a 3)</option>
                    <option value="motor_milestone">Hito motor HINE</option>
                  </select>
                </div>
              </div>

              {(formIndicator === 'hine_section' || hasHineData) && (
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 block">Secciones HINE vinculadas (opcional)</label>
                  <div className="flex flex-wrap gap-1.5">
                    {HINE_SECTIONS.map(sec => {
                      const active = formHineSections.includes(sec.key);
                      return (
                        <button
                          key={sec.key}
                          type="button"
                          onClick={() => toggleSelection(formHineSections, sec.key, setFormHineSections)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            active
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {sec.shortTitle} ({sec.maxScore} pts)
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(formIndicator === 'hine_item' || formHineItems.length > 0) && (
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 block">Ítems HINE vinculados (0 a 3 pts)</label>
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50">
                    {HINE_SECTIONS.flatMap(sec =>
                      sec.items.map(item => {
                        const active = formHineItems.includes(item.key);
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => toggleSelection(formHineItems, item.key, setFormHineItems)}
                            className={`text-left px-2 py-1 rounded-md border text-[10px] font-semibold cursor-pointer ${
                              active
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            {sec.shortTitle}: {item.label}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {formIndicator === 'motor_milestone' && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Hito motor HINE</label>
                  <select
                    value={formMilestoneKey}
                    onChange={e => setFormMilestoneKey(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50"
                  >
                    <option value="">Seleccionar hito...</option>
                    {HINE_MOTOR_MILESTONE_OPTIONS.map(m => (
                      <option key={m.key} value={m.key}>{m.label}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Ajuste manual de estado (opcional)</label>
                  <select
                    value={formStatusOverride}
                    onChange={e => setFormStatusOverride(e.target.value as GoalAchievementStatus | '')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50"
                  >
                    <option value="">Automático (según notas y evaluaciones)</option>
                    {ALL_GOAL_STATUS_OPTIONS.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nota del ajuste manual</label>
                  <input
                    type="text"
                    value={formOverrideNote}
                    onChange={e => setFormOverrideNote(e.target.value)}
                    placeholder="Motivo clínico breve..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowGoalModal(false)}
                  className="px-4 py-2 text-slate-600 font-bold hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-700 hover:bg-indigo-600 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Guardar objetivo</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  ClinicalEvaluations,
  ComprehensiveReport,
  HineEvaluationRecord,
  LibraryFileDocument,
  MeasurableGoalRecord,
  ProgressNote,
  PsychomotorParticipant,
  PsychomotorParticipantEvaluation,
  PsychomotorWorkshopGroup,
  PsychomotorWorkshopSession,
  RelaxationStoryRecord,
  ScheduleEntry,
  ScheduleSessionStatus,
  SessionProposalActivity,
  SessionProposalRecord,
  User
} from '../types';
import {
  DAY_OF_WEEK_LABELS,
  buildIndividualSessionProposal,
  buildWorkshopSessionProposal,
  getDayLabel,
  getIsoDayOfWeek
} from '../utils/todaySessionHelper';
import { libraryStorageService } from '../services/libraryStorageService';
import { loadAllHineEvaluations } from '../services/hineEvaluationService';
import { formatDateDMY } from '../utils/ageHelper';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Users,
  X
} from 'lucide-react';

interface TodaySessionViewProps {
  uid: string;
  patients: User[];
  evaluationsData: Record<string, ClinicalEvaluations>;
  comprehensiveReports: ComprehensiveReport[];
  progressNotes: ProgressNote[];
  measurableGoals: MeasurableGoalRecord[];
  workshopGroups: PsychomotorWorkshopGroup[];
  workshopParticipants: PsychomotorParticipant[];
  workshopEvaluations: PsychomotorParticipantEvaluation[];
  workshopSessions: PsychomotorWorkshopSession[];
  relaxationStories: RelaxationStoryRecord[];
  scheduleEntries: ScheduleEntry[];
  sessionProposals: SessionProposalRecord[];
  onSaveScheduleEntry: (entry: ScheduleEntry) => Promise<void> | void;
  onDeleteScheduleEntry: (entryId: string) => Promise<void> | void;
  onSaveSessionProposal: (proposal: SessionProposalRecord) => Promise<void> | void;
  onStartIndividualGuidedNote: (patientId: string, preloadedGoals: string[]) => void;
  onOpenWorkshopTab: (groupId?: string) => void;
}

const SESSION_STATUS_LABELS: Record<ScheduleSessionStatus, { label: string; style: string }> = {
  programada: { label: 'Programada', style: 'bg-blue-50 text-blue-800 border-blue-200' },
  en_curso: { label: 'En curso', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  realizada: { label: 'Realizada', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  reprogramada: { label: 'Reprogramada', style: 'bg-purple-50 text-purple-800 border-purple-200' },
  cancelada: { label: 'Cancelada', style: 'bg-slate-100 text-slate-600 border-slate-200' }
};

export const TodaySessionView: React.FC<TodaySessionViewProps> = ({
  uid,
  patients,
  evaluationsData,
  comprehensiveReports,
  progressNotes,
  measurableGoals,
  workshopGroups,
  workshopParticipants,
  workshopEvaluations,
  workshopSessions,
  relaxationStories,
  scheduleEntries,
  sessionProposals,
  onSaveScheduleEntry,
  onDeleteScheduleEntry,
  onSaveSessionProposal,
  onStartIndividualGuidedNote,
  onOpenWorkshopTab
}) => {
  const todayYmd = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);
  const [viewMode, setViewMode] = useState<'hoy' | 'semana'>('hoy');
  const [notice, setNotice] = useState<string | null>(null);

  const [libraryDocs, setLibraryDocs] = useState<LibraryFileDocument[]>([]);
  const [allHine, setAllHine] = useState<HineEvaluationRecord[]>([]);

  // Minimal Agenda modal
  const [showAgendaModal, setShowAgendaModal] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [agTargetType, setAgTargetType] = useState<'paciente' | 'taller'>('paciente');
  const [agPatientId, setAgPatientId] = useState<string>(patients[0]?.id || '');
  const [agGroupId, setAgGroupId] = useState<string>(workshopGroups[0]?.id || '');
  const [agDayOfWeek, setAgDayOfWeek] = useState<number>(getIsoDayOfWeek(todayYmd));
  const [agTime, setAgTime] = useState<string>('16:00');
  const [agDuration, setAgDuration] = useState<number>(45);
  const [agFrequency, setAgFrequency] = useState<number>(1);
  const [agStatus, setAgStatus] = useState<ScheduleSessionStatus>('programada');
  const [agNotes, setAgNotes] = useState<string>('');

  // Proposal editor modal
  const [editingProposal, setEditingProposal] = useState<SessionProposalRecord | null>(null);

  useEffect(() => {
    if (!uid) return;
    libraryStorageService.loadLibraryFiles(uid).then(setLibraryDocs).catch(() => setLibraryDocs([]));
    loadAllHineEvaluations(uid).then(setAllHine).catch(() => setAllHine([]));
  }, [uid]);

  const selectedDayOfWeek = useMemo(() => getIsoDayOfWeek(selectedDate), [selectedDate]);

  const displayedEntries = useMemo(() => {
    if (viewMode === 'semana') {
      return [...scheduleEntries].sort((a, b) =>
        a.dayOfWeek !== b.dayOfWeek ? a.dayOfWeek - b.dayOfWeek : a.time.localeCompare(b.time)
      );
    }
    return scheduleEntries
      .filter(e => e.specificDate === selectedDate || (!e.specificDate && e.dayOfWeek === selectedDayOfWeek))
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [scheduleEntries, viewMode, selectedDate, selectedDayOfWeek]);

  const buildProposalForEntry = (entry: ScheduleEntry): SessionProposalRecord | null => {
    // Check if clinician already saved/edited/discarded a proposal for this entry & date
    const existing = sessionProposals.find(
      p => p.date === selectedDate && p.scheduleEntryId === entry.id
    );
    if (existing) return existing;

    if (entry.targetType === 'paciente' && entry.patientId) {
      const patient = patients.find(p => p.id === entry.patientId);
      if (!patient) return null;
      const patientHine = allHine.filter(h => h.patientId === patient.id);
      return buildIndividualSessionProposal({
        userId: uid,
        date: selectedDate,
        scheduleEntry: entry,
        patient,
        evaluations: evaluationsData[patient.id],
        comprehensiveReports,
        progressNotes,
        measurableGoals,
        hineHistory: patientHine,
        relaxationStories,
        libraryDocs
      });
    }

    if (entry.targetType === 'taller' && entry.groupId) {
      const group = workshopGroups.find(g => g.id === entry.groupId);
      if (!group) return null;
      return buildWorkshopSessionProposal({
        userId: uid,
        date: selectedDate,
        scheduleEntry: entry,
        group,
        participants: workshopParticipants,
        evaluations: workshopEvaluations,
        sessions: workshopSessions,
        relaxationStories,
        libraryDocs
      });
    }

    return null;
  };

  const openNewAgenda = () => {
    setEditingEntryId(null);
    setAgTargetType(patients.length > 0 ? 'paciente' : 'taller');
    setAgPatientId(patients[0]?.id || '');
    setAgGroupId(workshopGroups[0]?.id || '');
    setAgDayOfWeek(selectedDayOfWeek);
    setAgTime('16:00');
    setAgDuration(45);
    setAgFrequency(1);
    setAgStatus('programada');
    setAgNotes('');
    setShowAgendaModal(true);
  };

  const openEditAgenda = (entry: ScheduleEntry) => {
    setEditingEntryId(entry.id);
    setAgTargetType(entry.targetType);
    setAgPatientId(entry.patientId || patients[0]?.id || '');
    setAgGroupId(entry.groupId || workshopGroups[0]?.id || '');
    setAgDayOfWeek(entry.dayOfWeek);
    setAgTime(entry.time);
    setAgDuration(entry.durationMinutes || 45);
    setAgFrequency(entry.weeklyFrequency || 1);
    setAgStatus(entry.sessionStatus);
    setAgNotes(entry.notes || '');
    setShowAgendaModal(true);
  };

  const handleSaveAgenda = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName =
      agTargetType === 'paciente'
        ? (() => {
            const p = patients.find(x => x.id === agPatientId);
            return p ? `${p.firstName} ${p.lastName}`.trim() : 'Usuario';
          })()
        : workshopGroups.find(g => g.id === agGroupId)?.name || 'Grupo de taller';

    const nowIso = new Date().toISOString();
    const entry: ScheduleEntry = {
      id: editingEntryId || `sched_${Date.now()}`,
      userId: uid,
      targetType: agTargetType,
      patientId: agTargetType === 'paciente' ? agPatientId : undefined,
      groupId: agTargetType === 'taller' ? agGroupId : undefined,
      targetName,
      dayOfWeek: agDayOfWeek,
      time: agTime,
      durationMinutes: agDuration,
      weeklyFrequency: agFrequency,
      sessionStatus: agStatus,
      notes: agNotes.trim() || undefined,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await onSaveScheduleEntry(entry);
    setShowAgendaModal(false);
    setNotice('Sesión guardada en la agenda semanal (Firebase).');
  };

  const handleDiscardProposal = async (proposal: SessionProposalRecord) => {
    const nowIso = new Date().toISOString();
    await onSaveSessionProposal({
      ...proposal,
      status: 'descartada',
      updatedAt: nowIso
    });
    setNotice('Propuesta descartada y decisión guardada en Firebase.');
  };

  const handleRestoreProposal = async (proposal: SessionProposalRecord) => {
    const nowIso = new Date().toISOString();
    await onSaveSessionProposal({
      ...proposal,
      status: 'activa',
      updatedAt: nowIso
    });
    setNotice('Propuesta reactivada.');
  };

  const handleSaveEditedProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProposal) return;
    const nowIso = new Date().toISOString();
    await onSaveSessionProposal({
      ...editingProposal,
      status: 'editada',
      updatedAt: nowIso
    });
    setEditingProposal(null);
    setNotice('Cambios en la propuesta guardados en Firebase.');
  };

  const updateEditingActivity = (
    idx: number,
    patch: Partial<SessionProposalActivity>
  ) => {
    setEditingProposal(prev => {
      if (!prev) return prev;
      const list = [...prev.activitiesByPhase];
      list[idx] = { ...list[idx], ...patch };
      return { ...prev, activitiesByPhase: list };
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-teal-700 text-white text-[10px] font-black uppercase tracking-wider">
              Sesión de hoy
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
              Generación por reglas + Biblioteca (sin depender de IA)
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900">
            Agenda y Propuestas de Sesión · {viewMode === 'hoy' ? `${getDayLabel(selectedDayOfWeek)} ${formatDateDMY(selectedDate)}` : 'Vista semanal'}
          </h2>
          <p className="text-xs text-slate-600">
            Cada tarjeta prioriza objetivos según su estado actual, ajusta dificultad según la sesión previa, sugiere actividades por las 5 fases y vincula el cuento de calma si existe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-300 overflow-hidden text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewMode('hoy')}
              className={`px-3 py-2 cursor-pointer ${viewMode === 'hoy' ? 'bg-teal-700 text-white' : 'bg-white text-slate-700'}`}
            >
              Por día
            </button>
            <button
              type="button"
              onClick={() => setViewMode('semana')}
              className={`px-3 py-2 cursor-pointer ${viewMode === 'semana' ? 'bg-teal-700 text-white' : 'bg-white text-slate-700'}`}
            >
              Semana
            </button>
          </div>

          {viewMode === 'hoy' && (
            <input
              type="date"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              className="text-xs font-bold bg-slate-50 border border-slate-300 rounded-xl px-3 py-2"
            />
          )}

          <button
            type="button"
            onClick={openNewAgenda}
            className="px-3.5 py-2 bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Agendar sesión</span>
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

      {/* Session Cards */}
      {displayedEntries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            No hay sesiones agendadas para {viewMode === 'hoy' ? `${getDayLabel(selectedDayOfWeek)} ${formatDateDMY(selectedDate)}` : 'esta semana'}.
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Agrega tus usuarios o grupos de taller a la agenda semanal mínima para recibir propuestas automáticas listas antes de cada sesión.
          </p>
          <button
            type="button"
            onClick={openNewAgenda}
            className="px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold rounded-xl cursor-pointer"
          >
            + Agendar primera sesión
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {displayedEntries.map(entry => {
            const proposal = buildProposalForEntry(entry);
            const stMeta = SESSION_STATUS_LABELS[entry.sessionStatus];

            return (
              <div
                key={entry.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4 text-xs"
              >
                {/* Card Header */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">
                        {getDayLabel(entry.dayOfWeek)} · {entry.time}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${stMeta.style}`}>
                        {stMeta.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 text-[10px] font-bold flex items-center gap-1">
                        {entry.targetType === 'taller' ? <Users className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                        {entry.targetType === 'taller' ? 'Taller grupal' : 'Individual'} · {entry.durationMinutes} min · {entry.weeklyFrequency}x/sem
                      </span>
                      {proposal?.status === 'editada' && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          Propuesta editada
                        </span>
                      )}
                      {proposal?.status === 'descartada' && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-bold">
                          Propuesta descartada
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-black text-slate-900">{entry.targetName}</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditAgenda(entry)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Horario</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteScheduleEntry(entry.id)}
                      className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                      title="Eliminar de la agenda"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    {entry.targetType === 'paciente' && entry.patientId ? (
                      <button
                        type="button"
                        onClick={() =>
                          onStartIndividualGuidedNote(
                            entry.patientId!,
                            (proposal?.prioritizedGoals || []).slice(0, 3).map(g => g.goalText)
                          )
                        }
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Iniciar nota de sesión</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenWorkshopTab(entry.groupId)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Abrir sesión de taller</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Proposal Content */}
                {!proposal ? (
                  <p className="text-slate-500">El usuario o grupo vinculado ya no existe en el registro actual.</p>
                ) : proposal.status === 'descartada' ? (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
                    <span className="text-slate-600">
                      Has descartado esta propuesta para el {formatDateDMY(proposal.date)}. Aún puedes iniciar la nota de sesión directamente.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRestoreProposal(proposal)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Summary & Complexity */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                        <div className="text-[10px] font-black uppercase text-slate-600">Resumen última sesión</div>
                        <p className="text-slate-800 leading-relaxed">{proposal.lastSessionSummary}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-cyan-50 border border-cyan-200 space-y-1">
                        <div className="text-[10px] font-black uppercase text-cyan-800 flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Ajuste sugerido: {proposal.complexityAdjustment.label}</span>
                        </div>
                        <p className="text-cyan-950 leading-relaxed">{proposal.complexityAdjustment.reason}</p>
                      </div>
                    </div>

                    {/* Prioritized Goals */}
                    {proposal.prioritizedGoals.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-black uppercase text-slate-600">
                          Objetivos priorizados para hoy
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {proposal.prioritizedGoals.slice(0, 4).map((g, idx) => (
                            <div
                              key={idx}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
                                g.priorityLabel === 'Prioridad alta'
                                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                                  : g.priorityLabel === 'Mantención breve'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                  : 'bg-blue-50 border-blue-200 text-blue-900'
                              }`}
                            >
                              <span className="font-black mr-1">{g.priorityLabel} ({g.status}):</span>
                              <span>{g.goalText}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Group adaptations (when relevant) */}
                    {proposal.groupAdaptations && proposal.groupAdaptations.length > 0 && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                        <div className="text-[10px] font-black uppercase text-amber-900">
                          Adaptaciones puntuales en el grupo (solo apoyos relevantes)
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-amber-950 text-[11px]">
                          {proposal.groupAdaptations.map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Suggested Story */}
                    {proposal.suggestedStoryTitle && (
                      <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center gap-2 text-indigo-900 font-bold text-[11px]">
                        <BookOpen className="w-4 h-4 text-indigo-700 shrink-0" />
                        <span>Cuento de relajación sugerido: &quot;{proposal.suggestedStoryTitle}&quot;</span>
                      </div>
                    )}

                    {/* Activities by 5 phases */}
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
                      {proposal.activitiesByPhase.map(act => (
                        <div
                          key={act.id}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-black text-teal-800">{act.phaseLabel}</span>
                            <span className="text-[10px] font-mono font-bold text-slate-500">{act.durationMinutes}m</span>
                          </div>
                          <div className="font-bold text-slate-900 leading-snug">{act.title}</div>
                          <p className="text-[11px] text-slate-600 leading-snug flex-1">{act.description}</p>
                          <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-200/70">
                            <strong>Materiales:</strong> {act.materials}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Proposal Actions */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setEditingProposal(proposal)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar propuesta</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDiscardProposal(proposal)}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Descartar</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Add/Edit Minimal Agenda Entry */}
      {showAgendaModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">
                {editingEntryId ? 'Editar horario' : 'Agendar sesión en agenda semanal'}
              </h3>
              <button type="button" onClick={() => setShowAgendaModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAgenda} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAgTargetType('paciente')}
                  className={`py-2 rounded-xl border font-bold cursor-pointer ${
                    agTargetType === 'paciente' ? 'bg-teal-700 text-white border-teal-700' : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  Usuario individual
                </button>
                <button
                  type="button"
                  onClick={() => setAgTargetType('taller')}
                  className={`py-2 rounded-xl border font-bold cursor-pointer ${
                    agTargetType === 'taller' ? 'bg-teal-700 text-white border-teal-700' : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  Grupo de taller
                </button>
              </div>

              {agTargetType === 'paciente' ? (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Usuario</label>
                  <select
                    required
                    value={agPatientId}
                    onChange={e => setAgPatientId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50"
                  >
                    <option value="">Seleccionar...</option>
                    {patients.map(p => (
                      <option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Grupo de taller</label>
                  <select
                    required
                    value={agGroupId}
                    onChange={e => setAgGroupId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50"
                  >
                    <option value="">Seleccionar...</option>
                    {workshopGroups.map(g => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="col-span-2">
                  <label className="font-bold text-slate-700 block mb-1">Día</label>
                  <select
                    value={agDayOfWeek}
                    onChange={e => setAgDayOfWeek(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50"
                  >
                    {DAY_OF_WEEK_LABELS.map(d => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Hora</label>
                  <input
                    type="time"
                    required
                    value={agTime}
                    onChange={e => setAgTime(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Minutos</label>
                  <input
                    type="number"
                    min={15}
                    max={180}
                    value={agDuration}
                    onChange={e => setAgDuration(Number(e.target.value))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Frecuencia semanal</label>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    value={agFrequency}
                    onChange={e => setAgFrequency(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Estado</label>
                  <select
                    value={agStatus}
                    onChange={e => setAgStatus(e.target.value as ScheduleSessionStatus)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50"
                  >
                    <option value="programada">Programada</option>
                    <option value="en_curso">En curso</option>
                    <option value="realizada">Realizada</option>
                    <option value="reprogramada">Reprogramada</option>
                    <option value="cancelada">Cancelada</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Nota breve (opcional)</label>
                <input
                  type="text"
                  value={agNotes}
                  onChange={e => setAgNotes(e.target.value)}
                  placeholder="Ej. Traer láminas visuales"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowAgendaModal(false)} className="px-4 py-2 font-bold text-slate-600 cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer">
                  <Check className="w-4 h-4" />
                  <span>Guardar en agenda</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Proposal */}
      {editingProposal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">
                Editar propuesta · {editingProposal.targetName}
              </h3>
              <button type="button" onClick={() => setEditingProposal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedProposal} className="space-y-3">
              {editingProposal.activitiesByPhase.map((act, idx) => (
                <div key={act.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-teal-800">{act.phaseLabel}</span>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-500">Min:</span>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={act.durationMinutes}
                        onChange={e => updateEditingActivity(idx, { durationMinutes: Number(e.target.value) })}
                        className="w-16 px-2 py-1 border border-slate-300 rounded-lg bg-white text-[11px]"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={act.title}
                    onChange={e => updateEditingActivity(idx, { title: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                  />
                  <textarea
                    rows={2}
                    value={act.description}
                    onChange={e => updateEditingActivity(idx, { description: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    value={act.materials}
                    onChange={e => updateEditingActivity(idx, { materials: e.target.value })}
                    placeholder="Materiales..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-[11px]"
                  />
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setEditingProposal(null)} className="px-4 py-2 font-bold text-slate-600 cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer">
                  <Save className="w-4 h-4" />
                  <span>Guardar propuesta editada</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

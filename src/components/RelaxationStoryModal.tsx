import React, { useState, useEffect, useMemo } from 'react';
import {
  ProgressNote,
  PsychomotorWorkshopGroup,
  PsychomotorWorkshopSession,
  RelaxationStoryDuration,
  RelaxationStoryLanguageLevel,
  RelaxationStoryRecord,
  RelaxationStoryScope,
  User
} from '../types';
import {
  buildFallbackRelaxationStory,
  countStoryWords,
  downloadRelaxationStoryDocx,
  generateRelaxationStoryWithAI,
  prepareAnonymizedStoryPayload,
  printRelaxationStory,
  sanitizeStoryText
} from '../utils/relaxationStoryHelper';
import { AiErrorDetails, extractAiErrorDisplay } from '../utils/aiRequestHelper';
import { calculatePatientAge, formatDateDMY } from '../utils/ageHelper';
import {
  BookOpen,
  Check,
  Download,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  X
} from 'lucide-react';

interface RelaxationStoryModalProps {
  scope: RelaxationStoryScope;
  patient?: User;
  patientNotes?: ProgressNote[];
  workshopGroup?: PsychomotorWorkshopGroup;
  workshopSessions?: PsychomotorWorkshopSession[];
  participantSensitiveNames?: string[];
  savedStories: RelaxationStoryRecord[];
  initialStory?: RelaxationStoryRecord | null;
  onSaveStory: (story: RelaxationStoryRecord) => Promise<void> | void;
  onDeleteStory?: (storyId: string) => Promise<void> | void;
  onClose: () => void;
}

export const RelaxationStoryModal: React.FC<RelaxationStoryModalProps> = ({
  scope,
  patient,
  patientNotes = [],
  workshopGroup,
  workshopSessions = [],
  participantSensitiveNames = [],
  savedStories,
  initialStory = null,
  onSaveStory,
  onDeleteStory,
  onClose
}) => {
  const sortedNotes = useMemo(
    () => [...patientNotes].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [patientNotes]
  );

  const sortedGroupSessions = useMemo(
    () => [...workshopSessions].sort((a, b) => (b.sessionNumber || 0) - (a.sessionNumber || 0)),
    [workshopSessions]
  );

  const [selectedNoteId, setSelectedNoteId] = useState<string>(() => {
    if (initialStory?.sourceSessionId) return initialStory.sourceSessionId;
    return scope === 'individual' ? sortedNotes[0]?.id || '' : sortedGroupSessions[0]?.id || '';
  });

  const [characterMode, setCharacterMode] = useState<'ficticio' | 'primer_nombre'>(
    initialStory?.characterMode || 'ficticio'
  );
  const [fictionalName, setFictionalName] = useState<string>(
    initialStory?.characterMode === 'ficticio' ? initialStory.characterDisplayName : 'Lumi el pequeño ciervo'
  );
  const [customTopic, setCustomTopic] = useState<string>(initialStory?.customTopicUsed || '');
  const [duration, setDuration] = useState<RelaxationStoryDuration>(initialStory?.duration || 'corto');
  const [languageLevel, setLanguageLevel] = useState<RelaxationStoryLanguageLevel>(
    initialStory?.languageLevel || 'simple'
  );
  const [readAloudMode, setReadAloudMode] = useState<boolean>(initialStory?.readAloudMode ?? true);

  const [storyTitle, setStoryTitle] = useState<string>(initialStory?.title || '');
  const [storyText, setStoryText] = useState<string>(initialStory?.storyText || '');
  const [breathingCue, setBreathingCue] = useState<string>(initialStory?.breathingClosingCue || '');
  const [editingStoryId, setEditingStoryId] = useState<string | null>(initialStory?.id || null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [retryingStatusMsg, setRetryingStatusMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<AiErrorDetails | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [largeFontPreview, setLargeFontPreview] = useState(false);
  const [generatedWithoutAI, setGeneratedWithoutAI] = useState<boolean>(
    Boolean(initialStory?.generatedWithoutAI)
  );

  const targetLabel =
    scope === 'individual'
      ? patient
        ? `${patient.firstName} ${patient.lastName}`
        : 'Usuario'
      : workshopGroup?.name || 'Grupo de Taller';

  const ageReferenceText =
    scope === 'individual'
      ? patient?.birthDate
        ? calculatePatientAge(patient.birthDate).ageText
        : 'Edad no registrada'
      : workshopGroup?.ageRangeLabel || 'Grupo infantil';

  const hasAvailableNote =
    scope === 'individual' ? sortedNotes.length > 0 : sortedGroupSessions.length > 0;

  const selectedIndividualNote = sortedNotes.find(n => n.id === selectedNoteId);
  const selectedWorkshopSession = sortedGroupSessions.find(s => s.id === selectedNoteId);

  useEffect(() => {
    if (initialStory) {
      setStoryTitle(initialStory.title);
      setStoryText(initialStory.storyText);
      setBreathingCue(initialStory.breathingClosingCue || '');
      setEditingStoryId(initialStory.id);
    }
  }, [initialStory]);

  const handleGenerate = async () => {
    setErrorMsg(null);
    setErrorDetails(null);
    setStatusMsg(null);
    setRetryingStatusMsg(null);

    if (!selectedIndividualNote && !selectedWorkshopSession && !customTopic.trim()) {
      setErrorMsg(
        'No hay una nota de sesión seleccionada. Selecciona una sesión anterior o escribe un tema para el cuento.'
      );
      return;
    }

    setIsGenerating(true);
    try {
      const payload = prepareAnonymizedStoryPayload({
        mode: scope,
        patient,
        group: workshopGroup,
        selectedNote: selectedIndividualNote,
        selectedWorkshopSession,
        participantSensitiveNames,
        characterMode,
        fictionalName,
        customTopic,
        duration,
        languageLevel,
        readAloudMode
      });

      const generated = await generateRelaxationStoryWithAI(payload, {
        onStatusChange: msg => setRetryingStatusMsg(msg)
      });
      setStoryTitle(generated.title);
      setStoryText(generated.storyText);
      setBreathingCue(generated.breathingClosingCue);
      setGeneratedWithoutAI(false);
      setEditingStoryId(null);
      setStatusMsg(
        `Cuento generado (${generated.wordCount} palabras · ~${generated.readingMinutes} min). Puedes editarlo antes de guardar o exportar.`
      );
    } catch (err: unknown) {
      console.error('Error al generar cuento con IA:', err);
      const details = extractAiErrorDisplay(err, 'Error al generar el cuento con IA.');
      setErrorMsg(details.message);
      setErrorDetails(details);
    } finally {
      setRetryingStatusMsg(null);
      setIsGenerating(false);
    }
  };

  const handleUseFallbackTemplate = () => {
    setErrorMsg(null);
    setErrorDetails(null);
    const payload = prepareAnonymizedStoryPayload({
      mode: scope,
      patient,
      group: workshopGroup,
      selectedNote: selectedIndividualNote,
      selectedWorkshopSession,
      participantSensitiveNames,
      characterMode,
      fictionalName,
      customTopic,
      duration,
      languageLevel,
      readAloudMode
    });
    const fallback = buildFallbackRelaxationStory(payload);
    setStoryTitle(fallback.title);
    setStoryText(fallback.storyText);
    setBreathingCue(fallback.breathingClosingCue);
    setGeneratedWithoutAI(true);
    setEditingStoryId(null);
    setStatusMsg(
      `Plantilla creada SIN IA (${fallback.wordCount} palabras · ~${fallback.readingMinutes} min). Puedes editarla libremente y guardarla en Firebase.`
    );
  };

  const handleSaveForLater = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const rec = buildCurrentRecord({ pendingGeneration: true });
      await onSaveStory(rec);
      setEditingStoryId(rec.id);
      setStatusMsg('Parámetros guardados como pendiente ("Generar más tarde"). Puedes volver cuando quieras.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el borrador pendiente.');
    } finally {
      setIsSaving(false);
    }
  };

  const buildCurrentRecord = (overrides?: { pendingGeneration?: boolean }): RelaxationStoryRecord => {
    const nowIso = new Date().toISOString();
    const todayYmd = nowIso.slice(0, 10);
    const cleanText = sanitizeStoryText(storyText);
    const charDisplay =
      scope === 'grupal'
        ? 'Aventura grupal compartida'
        : characterMode === 'primer_nombre'
        ? (patient?.firstName || 'Niño').trim().split(/\s+/)[0]
        : fictionalName.trim() || 'Lumi';

    return {
      id: editingStoryId || `story_${Date.now()}`,
      userId: '',
      scope,
      patientId: scope === 'individual' ? patient?.id : undefined,
      groupId: scope === 'grupal' ? workshopGroup?.id : undefined,
      targetLabel,
      sourceSessionId: selectedNoteId || undefined,
      sourceSessionDate:
        scope === 'individual'
          ? selectedIndividualNote?.date
          : selectedWorkshopSession?.date,
      customTopicUsed: customTopic.trim() || undefined,
      characterMode: scope === 'grupal' ? 'ficticio' : characterMode,
      characterDisplayName: charDisplay,
      ageReferenceText,
      duration,
      languageLevel,
      readAloudMode,
      title: sanitizeStoryText(storyTitle || (overrides?.pendingGeneration ? 'Cuento pendiente por generar' : 'Cuento de calma para la sesión')),
      storyText: cleanText,
      wordCount: countStoryWords(cleanText),
      breathingClosingCue: sanitizeStoryText(breathingCue),
      createdDate: todayYmd,
      generatedWithoutAI,
      pendingGeneration: overrides?.pendingGeneration ?? false,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  };

  const handleSave = async () => {
    if (!storyText.trim()) {
      setErrorMsg('Genera o escribe el texto del cuento antes de guardarlo.');
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    setErrorDetails(null);
    try {
      const rec = buildCurrentRecord();
      await onSaveStory(rec);
      setEditingStoryId(rec.id);
      setStatusMsg('Cuento guardado en Firebase con fecha. Quedará disponible en Fase 4 (Relajación).');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el cuento en Firebase.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadSaved = (saved: RelaxationStoryRecord) => {
    setEditingStoryId(saved.id);
    setStoryTitle(saved.title);
    setStoryText(saved.storyText);
    setBreathingCue(saved.breathingClosingCue || '');
    setDuration(saved.duration);
    setLanguageLevel(saved.languageLevel);
    setReadAloudMode(saved.readAloudMode);
    setCharacterMode(saved.characterMode);
    if (saved.characterMode === 'ficticio') setFictionalName(saved.characterDisplayName);
    setCustomTopic(saved.customTopicUsed || '');
    setGeneratedWithoutAI(Boolean(saved.generatedWithoutAI));
    setStatusMsg(`Cargado cuento del ${formatDateDMY(saved.createdDate)} para editar o leer.`);
  };

  const wordCount = countStoryWords(storyText);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95">
        {/* Header */}
        <div className="bg-gradient-to-r from-cyan-800 via-teal-800 to-slate-900 text-white px-6 py-4 flex items-center justify-between gap-4 shrink-0">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                Fase 4 · Relajación
              </span>
              <span className="text-[11px] text-cyan-100 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                <span>Privacidad activa (sin RUT, apellidos ni diagnósticos a la IA)</span>
              </span>
            </div>
            <h3 className="text-lg font-black tracking-tight">
              Cuento de Relajación para la Próxima Sesión · {targetLabel}
            </h3>
            <p className="text-xs text-cyan-100/90">
              Modalidad: <strong>{scope === 'grupal' ? 'Grupal (aventura compartida)' : 'Individual'}</strong> · Edad ref.:{' '}
              <strong>{ageReferenceText}</strong> · 300 a 500 palabras (3–5 min)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          {/* Left column: Parameters & History */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <h4 className="font-black text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-cyan-700" />
                <span>1. Base del cuento y personalización</span>
              </h4>

              {/* Session selector */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {hasAvailableNote
                    ? 'Nota de sesión anterior utilizada como base'
                    : 'Sin notas previas registradas — escribe un tema abajo'}
                </label>
                {hasAvailableNote ? (
                  <select
                    value={selectedNoteId}
                    onChange={e => setSelectedNoteId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-800 font-semibold outline-hidden focus:ring-2 focus:ring-cyan-500"
                  >
                    <option value="">(Solo usar tema escrito manualmente)</option>
                    {scope === 'individual'
                      ? sortedNotes.map(n => (
                          <option key={n.id} value={n.id}>
                            {formatDateDMY(n.date)} · {n.mode === 'guiada_fases' ? 'Guiada por fases' : 'Nota libre'} —{' '}
                            {(n.guidedSession?.phase2Play?.playAndMaterials || n.notes).slice(0, 48)}
                          </option>
                        ))
                      : sortedGroupSessions.map(s => (
                          <option key={s.id} value={s.id}>
                            Sesión #{s.sessionNumber} ({formatDateDMY(s.date)}) — {s.topicOrActivity.slice(0, 45)}
                          </option>
                        ))}
                  </select>
                ) : (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                    Aún no hay sesiones guardadas. Escribe un tema de juego o calma para crear el cuento.
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Tema adicional o específico {hasAvailableNote ? '(opcional)' : '(requerido si no hay nota)'}
                </label>
                <input
                  type="text"
                  value={customTopic}
                  onChange={e => setCustomTopic(e.target.value)}
                  placeholder="Ej. Juego con cojines suaves, respiración como globo tibio, seguir turnos..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white outline-hidden focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              {/* Character mode */}
              {scope === 'individual' ? (
                <div className="space-y-2">
                  <label className="font-bold text-slate-700 block">Personaje central</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCharacterMode('ficticio')}
                      className={`px-3 py-2 rounded-xl border font-bold cursor-pointer ${
                        characterMode === 'ficticio'
                          ? 'bg-cyan-700 text-white border-cyan-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Nombre ficticio
                    </button>
                    <button
                      type="button"
                      onClick={() => setCharacterMode('primer_nombre')}
                      className={`px-3 py-2 rounded-xl border font-bold cursor-pointer ${
                        characterMode === 'primer_nombre'
                          ? 'bg-cyan-700 text-white border-cyan-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Solo primer nombre ({patient?.firstName?.split(/\s+/)[0] || 'Niño'})
                    </button>
                  </div>
                  {characterMode === 'ficticio' && (
                    <input
                      type="text"
                      value={fictionalName}
                      onChange={e => setFictionalName(e.target.value)}
                      placeholder="Nombre del personaje (ej. Lumi la tortuguita)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white outline-hidden focus:ring-2 focus:ring-cyan-500"
                    />
                  )}
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px]">
                  <strong>Modo Grupal:</strong> construye una aventura compartida cooperativa sin destacar a ningún niño por dificultades.
                </div>
              )}

              {/* Duration & Language */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Duración (300–500 pal.)</label>
                  <select
                    value={duration}
                    onChange={e => setDuration(e.target.value as RelaxationStoryDuration)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-xl bg-white font-semibold"
                  >
                    <option value="corto">Corto (~3 min / 320 pal.)</option>
                    <option value="medio">Medio (~4–5 min / 450 pal.)</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nivel de lenguaje</label>
                  <select
                    value={languageLevel}
                    onChange={e => setLanguageLevel(e.target.value as RelaxationStoryLanguageLevel)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-xl bg-white font-semibold"
                  >
                    <option value="inicial">Inicial (frases muy breves)</option>
                    <option value="simple">Simple (cercano y claro)</option>
                    <option value="expresivo">Expresivo (imágenes calmas)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 p-2.5 bg-white border border-slate-200 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={readAloudMode}
                  onChange={e => setReadAloudMode(e.target.checked)}
                  className="rounded text-cyan-700"
                />
                <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-cyan-700" />
                  <span>Modo lectura en voz alta (con pausas marcadas)</span>
                </span>
              </label>

              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="w-full py-2.5 px-4 bg-cyan-700 hover:bg-cyan-600 disabled:opacity-60 text-white font-black rounded-xl shadow-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{retryingStatusMsg || 'Creando cuento tranquilo...'}</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>{storyText ? 'Regenerar cuento con IA' : 'Generar cuento para la próxima sesión'}</span>
                  </>
                )}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleUseFallbackTemplate}
                  disabled={isGenerating}
                  className="py-2 px-3 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Usar plantilla sin IA</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveForLater}
                  disabled={isSaving || isGenerating}
                  className="py-2 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Generar más tarde</span>
                </button>
              </div>
              {isGenerating && retryingStatusMsg && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700 shrink-0" />
                  <span>{retryingStatusMsg}</span>
                </div>
              )}
            </div>

            {/* Saved History */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-black text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-slate-600" />
                  <span>Cuentos guardados ({savedStories.length})</span>
                </h4>
              </div>

              {savedStories.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  Aún no hay cuentos guardados en Firebase para este {scope === 'grupal' ? 'grupo' : 'usuario'}.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {savedStories.map(s => (
                    <div
                      key={s.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                        editingStoryId === s.id
                          ? 'bg-cyan-50 border-cyan-300'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadSaved(s)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span className="truncate">{s.title}</span>
                          {s.pendingGeneration && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-amber-100 text-amber-900 text-[9px] font-bold shrink-0">
                              Pendiente
                            </span>
                          )}
                          {!s.pendingGeneration && s.generatedWithoutAI && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-800 text-[9px] font-bold shrink-0">
                              Sin IA
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatDateDMY(s.createdDate)} · {s.wordCount} palabras ·{' '}
                          {s.readAloudMode ? 'Lectura en voz alta' : 'Texto continuo'}
                        </div>
                      </button>
                      {onDeleteStory && (
                        <button
                          type="button"
                          onClick={() => onDeleteStory(s.id)}
                          title="Eliminar cuento guardado"
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right column: Editable Story + Exports */}
          <div className="lg:col-span-7 flex flex-col space-y-3">
            {isGenerating && retryingStatusMsg && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-amber-700 shrink-0" />
                <span>{retryingStatusMsg}</span>
              </div>
            )}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{errorMsg}</span>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleUseFallbackTemplate}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Usar plantilla sin IA</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveForLater}
                      disabled={isSaving}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Generar más tarde
                    </button>
                    <button
                      type="button"
                      onClick={handleGenerate}
                      disabled={isGenerating}
                      className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reintentar</span>
                    </button>
                  </div>
                </div>
                {errorDetails &&
                  (errorDetails.statusCode !== undefined ||
                    errorDetails.code ||
                    errorDetails.technicalMessage) && (
                    <details className="mt-2 pt-2 border-t border-rose-200/80 text-[11px] font-normal text-rose-900">
                      <summary className="cursor-pointer font-bold select-none">
                        Detalles técnicos
                        {errorDetails.statusCode !== undefined && (
                          <span className="ml-1.5 font-mono text-[10px] px-1.5 py-0.5 rounded-sm bg-rose-100 border border-rose-200">
                            {errorDetails.statusCode === 0 ? 'RED' : `HTTP ${errorDetails.statusCode}`}
                          </span>
                        )}
                      </summary>
                      <div className="mt-1.5 space-y-1 font-mono text-[10px] bg-white/80 border border-rose-200 rounded-lg p-2 break-words">
                        <div>
                          <strong>Código:</strong>{' '}
                          {errorDetails.statusCode !== undefined
                            ? errorDetails.statusCode === 0
                              ? 'Error de red'
                              : `HTTP ${errorDetails.statusCode}`
                            : 'Sin código'}
                          {errorDetails.code ? ` (${errorDetails.code})` : ''}
                        </div>
                        {errorDetails.technicalMessage && (
                          <div>
                            <strong>Mensaje original:</strong> {errorDetails.technicalMessage}
                          </div>
                        )}
                      </div>
                    </details>
                  )}
              </div>
            )}
            {statusMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 flex-1 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-black text-slate-800 uppercase tracking-wider">
                  2. Cuento editable para Fase 4
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      wordCount >= 300 && wordCount <= 500
                        ? 'bg-emerald-100 text-emerald-800'
                        : wordCount > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {wordCount} palabras ({Math.max(1, Math.round(wordCount / 100))} min)
                  </span>
                  <button
                    type="button"
                    onClick={() => setLargeFontPreview(v => !v)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      largeFontPreview
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-300'
                    }`}
                  >
                    {largeFontPreview ? 'Vista normal' : 'Vista letra grande'}
                  </button>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Título del cuento</label>
                <input
                  type="text"
                  value={storyTitle}
                  onChange={e => setStoryTitle(e.target.value)}
                  placeholder="Título del cuento..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold text-slate-900 outline-hidden focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <div className="flex-1 flex flex-col">
                <label className="font-bold text-slate-700 block mb-1">Texto del cuento (editable)</label>
                <textarea
                  value={storyText}
                  onChange={e => setStoryText(e.target.value)}
                  rows={14}
                  placeholder="Haz clic en 'Generar cuento para la próxima sesión' o redacta tu propio texto de relajación..."
                  className={`w-full flex-1 px-3.5 py-3 border border-slate-300 rounded-xl outline-hidden focus:ring-2 focus:ring-cyan-500 leading-relaxed ${
                    largeFontPreview ? 'text-base sm:text-lg font-serif bg-amber-50/30' : 'text-xs sm:text-sm'
                  }`}
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Cierre guiado de respiración</label>
                <input
                  type="text"
                  value={breathingCue}
                  onChange={e => setBreathingCue(e.target.value)}
                  placeholder="Ej. Inhala suave como una nube blanca... exhala lento sintiendo la colchoneta..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-cyan-900 bg-cyan-50/40 font-medium outline-hidden focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              {/* Action Toolbar */}
              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving || !storyText.trim()}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Guardar en ficha / grupo</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!storyText.trim()}
                    onClick={() => printRelaxationStory(buildCurrentRecord(), { largeFont: false })}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>

                  <button
                    type="button"
                    disabled={!storyText.trim()}
                    onClick={() => downloadRelaxationStoryDocx(buildCurrentRecord(), { largeFont: false })}
                    className="px-3 py-2 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-blue-800 border border-blue-200 font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Word (.docx)</span>
                  </button>

                  <button
                    type="button"
                    disabled={!storyText.trim()}
                    onClick={() => printRelaxationStory(buildCurrentRecord(), { largeFont: true })}
                    className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                    title="Imprimir en letra grande (20pt) para leer con calma durante la Fase 4"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir en letra grande</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

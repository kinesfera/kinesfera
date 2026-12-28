import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AutoMonthlyContentPiece,
  AutoMonthlyContentPlan
} from '../types';
import { AnonymizedClinicalMarketingInsights } from '../utils/clinicalMarketingInsightsHelper';
import {
  buildFallbackMonthlyPlan,
  downloadAutoMonthlyPlanDocx,
  downloadAutoMonthlyPlanMarkdown,
  generateAutoMonthlyContentPlan,
  getCurrentMonthKeyAndLabel,
  printAutoMonthlyPlanPDF
} from '../utils/monthlyAutoPlanHelper';
import { AiErrorDetails, extractAiErrorDisplay } from '../utils/aiRequestHelper';
import { auth } from '../services/firebase';
import { formatDateDMY } from '../utils/ageHelper';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  Check,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  MessageSquare,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Video
} from 'lucide-react';

interface AutoMonthlyMarketingPanelProps {
  clinicalInsights: AnonymizedClinicalMarketingInsights;
  savedPlans: AutoMonthlyContentPlan[];
  onSavePlan: (plan: AutoMonthlyContentPlan) => Promise<void> | void;
}

type PlanBucketKey =
  | 'weeklyCalendar'
  | 'anonymousAchievementPosts'
  | 'educationalFamilyThemes'
  | 'seasonalWorkshopIdeas'
  | 'videoReelIdeas'
  | 'acquisitionMessages';

export const AutoMonthlyMarketingPanel: React.FC<AutoMonthlyMarketingPanelProps> = ({
  clinicalInsights,
  savedPlans,
  onSavePlan
}) => {
  const currentMonth = useMemo(() => getCurrentMonthKeyAndLabel(), []);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonth.monthKey);
  const [draftPlan, setDraftPlan] = useState<AutoMonthlyContentPlan | null>(null);
  const [activeBucket, setActiveBucket] = useState<PlanBucketKey>('weeklyCalendar');

  const [isGenerating, setIsGenerating] = useState(false);
  const [retryingStatusMsg, setRetryingStatusMsg] = useState<string | null>(null);
  const [lastAttemptedMode, setLastAttemptedMode] = useState<'automatico' | 'regenerado'>('automatico');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<AiErrorDetails | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const autoAttemptedRef = useRef<string | null>(null);

  const existingSelectedPlan = useMemo(
    () => savedPlans.find(p => p.monthKey === selectedMonthKey) || null,
    [savedPlans, selectedMonthKey]
  );

  // Keep draft synchronized with saved plan when switching months
  useEffect(() => {
    if (existingSelectedPlan) {
      setDraftPlan(existingSelectedPlan);
    } else if (draftPlan && draftPlan.monthKey !== selectedMonthKey) {
      setDraftPlan(null);
    }
  }, [existingSelectedPlan, selectedMonthKey]);

  const runGeneration = async (mode: 'automatico' | 'regenerado') => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setErrorMsg('Inicia sesión en Firebase para generar y guardar la planificación mensual.');
      return;
    }

    setLastAttemptedMode(mode);
    setIsGenerating(true);
    setRetryingStatusMsg(null);
    setErrorMsg(null);
    setErrorDetails(null);
    setStatusMsg(null);

    try {
      const targetMeta =
        selectedMonthKey === currentMonth.monthKey
          ? currentMonth
          : { monthKey: selectedMonthKey, monthLabel: selectedMonthKey };

      const generated = await generateAutoMonthlyContentPlan({
        userId: uid,
        targetMonth: targetMeta.monthKey,
        targetMonthLabel: targetMeta.monthLabel,
        mode,
        clinicalInsights,
        priorPlans: savedPlans,
        onStatusChange: msg => setRetryingStatusMsg(msg)
      });

      await onSavePlan(generated);
      setDraftPlan(generated);
      setStatusMsg(
        mode === 'automatico'
          ? `Borrador automático de ${generated.monthLabel} generado y guardado en Firebase para tu revisión.`
          : `Planificación de ${generated.monthLabel} regenerada y guardada con nuevas ideas.`
      );
    } catch (err: unknown) {
      console.error('Error al generar planificación mensual con IA:', err);
      const details = extractAiErrorDisplay(
        err,
        'No se pudo generar la planificación mensual automática.'
      );
      setErrorMsg(details.message);
      setErrorDetails(details);
    } finally {
      setRetryingStatusMsg(null);
      setIsGenerating(false);
    }
  };

  const handleCreateFallbackDraft = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setErrorMsg('Inicia sesión en Firebase para crear y guardar el borrador sin IA.');
      return;
    }
    setErrorMsg(null);
    setErrorDetails(null);
    setIsSaving(true);
    try {
      const targetMeta =
        selectedMonthKey === currentMonth.monthKey
          ? currentMonth
          : { monthKey: selectedMonthKey, monthLabel: selectedMonthKey };
      const fallback = await buildFallbackMonthlyPlan({
        userId: uid,
        targetMonth: targetMeta.monthKey,
        targetMonthLabel: targetMeta.monthLabel,
        clinicalInsights,
        priorPlans: savedPlans
      });
      await onSavePlan(fallback);
      setDraftPlan(fallback);
      setStatusMsg(
        `Borrador SIN IA de ${fallback.monthLabel} creado y guardado en Firebase. Puedes editarlo o regenerar con IA más tarde.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo crear el borrador sin IA.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveForLater = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setErrorMsg(null);
    setErrorDetails(null);
    setIsSaving(true);
    try {
      const targetMeta =
        selectedMonthKey === currentMonth.monthKey
          ? currentMonth
          : { monthKey: selectedMonthKey, monthLabel: selectedMonthKey };
      const nowIso = new Date().toISOString();
      const pending: AutoMonthlyContentPlan = draftPlan
        ? { ...draftPlan, pendingGeneration: true, updatedAt: nowIso }
        : {
            id: targetMeta.monthKey,
            userId: uid,
            monthKey: targetMeta.monthKey,
            monthLabel: targetMeta.monthLabel,
            generatedDate: nowIso.slice(0, 10),
            generationMode: 'automatico',
            pendingGeneration: true,
            generatedWithoutAI: true,
            monthSummary: `Pendiente por generar para ${targetMeta.monthLabel}. Puedes crear un borrador sin IA o reintentar con IA más tarde.`,
            seasonalAndTrendInsights: [],
            competitorGapAnalysis: [],
            weeklyCalendar: [],
            educationalFamilyThemes: [],
            seasonalWorkshopIdeas: [],
            videoReelIdeas: [],
            acquisitionMessages: [],
            anonymousAchievementPosts: [],
            webSources: [],
            libraryDocsUsed: [],
            priorMonthsAvoided: [],
            createdAt: nowIso,
            updatedAt: nowIso
          };
      await onSavePlan(pending);
      setDraftPlan(pending);
      setStatusMsg(`Guardado como pendiente ("Generar más tarde") para ${pending.monthLabel}.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar como pendiente.');
    } finally {
      setIsSaving(false);
    }
  };

  // Auto-generate at most once per current month per session if no saved plan exists for current YYYY-MM
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const hasCurrentMonth = savedPlans.some(p => p.monthKey === currentMonth.monthKey);
    const guardKey = `kinesfera_auto_plan_attempted_${uid}_${currentMonth.monthKey}`;
    let alreadyAttemptedInSession = false;
    try {
      alreadyAttemptedInSession = window.sessionStorage.getItem(guardKey) === '1';
    } catch {
      alreadyAttemptedInSession = false;
    }
    if (!hasCurrentMonth && autoAttemptedRef.current !== guardKey && !alreadyAttemptedInSession && !isGenerating) {
      autoAttemptedRef.current = guardKey;
      try {
        window.sessionStorage.setItem(guardKey, '1');
      } catch {
        // Ignore storage errors
      }
      runGeneration('automatico');
    }
  }, [savedPlans, currentMonth.monthKey]);

  const handlePieceFieldChange = (
    bucket: PlanBucketKey,
    index: number,
    field: keyof AutoMonthlyContentPiece,
    value: string
  ) => {
    setDraftPlan(prev => {
      if (!prev) return prev;
      const list = [...(prev[bucket] || [])];
      list[index] = {
        ...list[index],
        [field]: value,
        status: 'Editado'
      };
      return {
        ...prev,
        [bucket]: list,
        updatedAt: new Date().toISOString()
      };
    });
  };

  const handleSaveEdits = async () => {
    if (!draftPlan) return;
    setIsSaving(true);
    setErrorMsg(null);
    setErrorDetails(null);
    try {
      await onSavePlan({
        ...draftPlan,
        updatedAt: new Date().toISOString()
      });
      setStatusMsg(`Cambios de ${draftPlan.monthLabel} guardados en Firebase.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando cambios en Firebase.');
    } finally {
      setIsSaving(false);
    }
  };

  const monthOptions = useMemo(() => {
    const keys = new Set<string>([currentMonth.monthKey, ...savedPlans.map(p => p.monthKey)]);
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [currentMonth.monthKey, savedPlans]);

  const bucketMeta: { key: PlanBucketKey; label: string; icon: React.ReactNode }[] = [
    { key: 'weeklyCalendar', label: 'Calendario Semanal', icon: <Calendar className="w-3.5 h-3.5" /> },
    {
      key: 'anonymousAchievementPosts',
      label: 'Logros Anónimos (3-5)',
      icon: <Award className="w-3.5 h-3.5" />
    },
    {
      key: 'educationalFamilyThemes',
      label: 'Temas Educativos Familias',
      icon: <BookOpen className="w-3.5 h-3.5" />
    },
    {
      key: 'seasonalWorkshopIdeas',
      label: 'Talleres de la Época',
      icon: <Sparkles className="w-3.5 h-3.5" />
    },
    { key: 'videoReelIdeas', label: 'Videos / Reels', icon: <Video className="w-3.5 h-3.5" /> },
    {
      key: 'acquisitionMessages',
      label: 'Captación de Usuarios',
      icon: <MessageSquare className="w-3.5 h-3.5" />
    }
  ];

  return (
    <div className="bg-white border-2 border-indigo-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-700 text-white text-[10px] font-black uppercase tracking-wider">
              Planificación Mensual Automática (IA + Web en Vivo)
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>100% anónimo · Sin nombres, diagnósticos ni actas escolares</span>
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-slate-900">
            Calendario y Estrategia del Mes · {draftPlan?.monthLabel || currentMonth.monthLabel}
          </h3>
          <p className="text-xs text-slate-600 max-w-3xl">
            Combina datos propios anonimizados, búsqueda web en tiempo real (estacionalidad, tendencias y vacíos de contenido de referentes sin copiar) y documentos de negocio en Biblioteca, evitando repetir temas de meses anteriores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={selectedMonthKey}
            onChange={e => setSelectedMonthKey(e.target.value)}
            className="text-xs font-bold bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 outline-hidden focus:ring-2 focus:ring-indigo-500"
          >
            {monthOptions.map(mk => {
              const found = savedPlans.find(p => p.monthKey === mk);
              return (
                <option key={mk} value={mk}>
                  {found?.monthLabel || mk} {mk === currentMonth.monthKey ? '(Mes actual)' : ''}
                </option>
              );
            })}
          </select>

          <button
            type="button"
            disabled={isGenerating}
            onClick={() => runGeneration('regenerado')}
            className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 disabled:opacity-60 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{draftPlan ? 'Regenerar' : 'Generar mes actual'}</span>
          </button>

          <button
            type="button"
            disabled={isGenerating || isSaving}
            onClick={handleCreateFallbackDraft}
            className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center gap-1 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Crear borrador sin IA</span>
          </button>

          <button
            type="button"
            disabled={isGenerating || isSaving}
            onClick={handleSaveForLater}
            className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-xs cursor-pointer"
          >
            Generar más tarde
          </button>

          {draftPlan && (
            <>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveEdits}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Guardar cambios</span>
              </button>

              <button
                type="button"
                onClick={() => downloadAutoMonthlyPlanDocx(draftPlan)}
                className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Word (.docx)</span>
              </button>

              <button
                type="button"
                onClick={() => printAutoMonthlyPlanPDF(draftPlan)}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={() => downloadAutoMonthlyPlanMarkdown(draftPlan)}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>.md</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Notices */}
      {isGenerating && (
        <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-bold flex items-center gap-2.5">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-700 shrink-0" />
          <span>
            {retryingStatusMsg ||
              'Consultando tendencias web actuales, documentos de Biblioteca y métricas anónimas de Kinesfera para construir el borrador del mes...'}
          </span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCreateFallbackDraft}
                disabled={isSaving || isGenerating}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Crear borrador sin IA</span>
              </button>
              <button
                type="button"
                onClick={handleSaveForLater}
                disabled={isSaving || isGenerating}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Generar más tarde
              </button>
              <button
                type="button"
                onClick={() => runGeneration(lastAttemptedMode)}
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
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {draftPlan && (
        <div className="space-y-5 text-xs">
          {/* Executive Summary & 3 Sources Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-black text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-2">
                  <span>Resumen Estratégico del Mes (editable)</span>
                  {draftPlan.generatedWithoutAI && !draftPlan.pendingGeneration && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold normal-case">
                      Borrador sin IA
                    </span>
                  )}
                  {draftPlan.pendingGeneration && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold normal-case">
                      Pendiente para más tarde
                    </span>
                  )}
                </span>
                <span className="text-[11px] text-slate-500">
                  Fecha: {formatDateDMY(draftPlan.generatedDate)}
                </span>
              </div>
              <textarea
                rows={3}
                value={draftPlan.monthSummary}
                onChange={e =>
                  setDraftPlan(prev => (prev ? { ...prev, monthSummary: e.target.value } : prev))
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
              {draftPlan.priorMonthsAvoided.length > 0 && (
                <div className="text-[11px] text-slate-500">
                  <strong>Regla no repetición activa:</strong> se excluyeron {draftPlan.priorMonthsAvoided.length} temas usados en meses anteriores.
                </div>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
              <span className="font-black text-slate-800 uppercase tracking-wider text-[11px] block">
                Fuentes combinadas
              </span>
              <div className="text-[11px] text-slate-700 space-y-1">
                <div>
                  <strong>1. Datos propios anónimos:</strong> {clinicalInsights.totalUsers} usuarios ·{' '}
                  {clinicalInsights.totalSessionsLogged} sesiones · {clinicalInsights.workshopSummary.activeGroups} talleres.
                </div>
                <div>
                  <strong>2. Biblioteca (negocio):</strong> {draftPlan.libraryDocsUsed.length} documento(s) integrado(s).
                </div>
                <div>
                  <strong>3. Búsqueda web en vivo:</strong> {draftPlan.webSources.length} fuente(s) citada(s).
                </div>
              </div>
            </div>
          </div>

          {/* Seasonal Insights, Competitor Gaps & Cited Web Sources */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-4 space-y-2">
              <h4 className="font-black text-sky-950 flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-sky-700" />
                <span>Estacionalidad, Tendencias y Vacíos frente a Competidores (100% original)</span>
              </h4>
              {draftPlan.seasonalAndTrendInsights.map((ins, i) => (
                <div key={i} className="bg-white border border-sky-100 rounded-xl p-2.5 text-[11px]">
                  <div className="font-semibold text-slate-900">{ins.insight}</div>
                  {ins.sourceHint && <div className="text-slate-500 mt-0.5">Referencia: {ins.sourceHint}</div>}
                </div>
              ))}
              {draftPlan.competitorGapAnalysis.map((gap, i) => (
                <div key={i} className="bg-white border border-indigo-100 rounded-xl p-2.5 text-[11px] space-y-0.5">
                  <div className="text-slate-600">
                    <strong>Observación del rubro:</strong> {gap.observation}
                  </div>
                  <div className="text-indigo-900 font-semibold">
                    <strong>Enfoque original Kinesfera:</strong> {gap.kinesferaDifferentiator}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
              <h4 className="font-black text-slate-900 flex items-center gap-1.5">
                <ExternalLink className="w-4 h-4 text-indigo-600" />
                <span>Fuentes Web Citadas ({draftPlan.webSources.length})</span>
              </h4>
              {draftPlan.webSources.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No se adjuntaron URLs externas en esta ejecución. Puedes regenerar cuando tengas conexión a Google Search grounding.
                </p>
              ) : (
                <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {draftPlan.webSources.map((src, idx) => (
                    <li key={idx} className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-indigo-700 hover:underline flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Section Switcher Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
            {bucketMeta.map(b => {
              const count = (draftPlan[b.key] || []).length;
              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setActiveBucket(b.key)}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                    activeBucket === b.key
                      ? 'bg-indigo-700 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {b.icon}
                  <span>{b.label}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-[10px] font-mono">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Editable Content Pieces Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(draftPlan[activeBucket] || []).map((piece, idx) => (
              <div key={piece.id} className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-bold">
                      #{idx + 1}
                    </span>
                    {(piece.weekLabel || piece.dayAndChannel || piece.channel) && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-900 text-[10px] font-bold">
                        {[piece.weekLabel, piece.dayAndChannel, piece.channel].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </div>
                  {piece.backingMetric && (
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                      Respaldo: {piece.backingMetric}
                    </span>
                  )}
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">Título</label>
                  <input
                    type="text"
                    value={piece.title}
                    onChange={e => handlePieceFieldChange(activeBucket, idx, 'title', e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 outline-hidden focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">Objetivo</label>
                    <input
                      type="text"
                      value={piece.objective}
                      onChange={e => handlePieceFieldChange(activeBucket, idx, 'objective', e.target.value)}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">Formato</label>
                    <input
                      type="text"
                      value={piece.format}
                      onChange={e => handlePieceFieldChange(activeBucket, idx, 'format', e.target.value)}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">Público</label>
                    <input
                      type="text"
                      value={piece.audience}
                      onChange={e => handlePieceFieldChange(activeBucket, idx, 'audience', e.target.value)}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">Texto sugerido</label>
                  <textarea
                    rows={3}
                    value={piece.suggestedText}
                    onChange={e => handlePieceFieldChange(activeBucket, idx, 'suggestedText', e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] leading-relaxed"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

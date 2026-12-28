import {
  AreaComparisonStatus,
  ClinicalEvaluations,
  ComprehensiveReport,
  CranialMeasurements,
  DaFonsecaBPM,
  GoalAchievementStatus,
  HineEvaluationRecord,
  MeasurableGoalRecord,
  PatientAnamnesis,
  ProgressChartSeries,
  ProgressGoalAnalysis,
  ProgressMetricRow,
  ProgressNote,
  ProgressOutcomeStatus,
  ProgressReportRecord,
  SPMEvaluationRecord,
  SessionPatternInsights,
  User
} from '../types';
import { calculatePatientAge, formatDateDMY } from './ageHelper';
import { evaluateCranialMeasurements, formatDecimalES } from './cranialHelper';
import { evaluateHINE, resolveHineEvaluations } from './hineHelper';
import { resolveClinicalSPMForDisplay } from './spmScoringHelper';
import { getSPMQuestions } from '../data/spmQuestionnaires';
import { extractGuidedPhaseEvidenceForReport, sanitizeGuidedText } from './guidedSessionHelper';
import { evaluateMeasurableGoal } from './goalEvolutionHelper';

export function sanitizeFamilyLanguage(text: string): string {
  return (text || '')
    .replace(/óptima integración sensorio-?motriz/gi, 'óptimo desarrollo en psicomotricidad')
    .replace(/integración sensorio-?motriz/gi, 'psicomotricidad')
    .replace(/integración sensorial/gi, 'psicomotricidad')
    .replace(/\bPacientes\b/g, 'Usuarios')
    .replace(/\bpacientes\b/g, 'usuarios')
    .replace(/\bPaciente\b/g, 'Usuario')
    .replace(/\bpaciente\b/g, 'usuario')
    .trim();
}

/**
 * Convierte fechas en formato YYYY-MM-DD, ISO, DD-MM-YYYY o DD/MM/YYYY a timestamp UTC ordenable.
 * Retorna 0 si la fecha no es válida.
 */
export function parseDateSortable(dateStr?: string): number {
  if (!dateStr || typeof dateStr !== 'string') return 0;
  const trimmed = dateStr.trim();
  if (!trimmed) return 0;

  // YYYY-MM-DD or ISO starting with YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return Date.UTC(Number(y), Number(m) - 1, Number(d));
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return Date.UTC(Number(y), Number(m) - 1, Number(d));
  }

  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? 0 : parsed;
}

const SPANISH_STOPWORDS = new Set([
  'para', 'como', 'desde', 'hasta', 'sobre', 'entre', 'mediante', 'traves', 'través',
  'lograr', 'mejorar', 'favorecer', 'fortalecer', 'optimizar', 'potenciar', 'mantener',
  'desarrollar', 'consolidar', 'aumentar', 'disminuir', 'promover', 'trabajar', 'apoyar',
  'usuario', 'paciente', 'nino', 'niño', 'nina', 'niña', 'bebe', 'bebé', 'escolar',
  'hogar', 'casa', 'sesion', 'sesión', 'sesiones', 'semanas', 'corto', 'largo', 'plazo',
  'forma', 'manera', 'mayor', 'menor', 'durante', 'actividades', 'rutinas', 'diarias',
  'objetivo', 'objetivos', 'meta', 'metas', 'cada', 'todo', 'toda', 'todos', 'estas', 'este'
]);

function normalizeTextForMatch(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractClinicalTokens(text: string): string[] {
  const norm = normalizeTextForMatch(text);
  if (!norm) return [];
  return Array.from(
    new Set(
      norm
        .split(' ')
        .filter(w => w.length >= 4 && !SPANISH_STOPWORDS.has(w))
    )
  );
}

function makeDeltaMeta(
  initialNum: number | null,
  previousNum: number | null,
  currentNum: number | null,
  mode: 'higher-better' | 'lower-better' | 'target-80',
  unit: string
): {
  changeLabel: string;
  direction: 'up' | 'down' | 'equal';
  clinicalOutcome: ProgressOutcomeStatus;
} {
  if (initialNum === null || currentNum === null) {
    return {
      changeLabel: 'Sin datos',
      direction: 'equal',
      clinicalOutcome: 'igual'
    };
  }

  const diff = Number((currentNum - initialNum).toFixed(1));
  if (Math.abs(diff) < 0.05) {
    return {
      changeLabel: `= Sin variación (0${unit})`,
      direction: 'equal',
      clinicalOutcome: 'igual'
    };
  }

  const direction: 'up' | 'down' = diff > 0 ? 'up' : 'down';
  const sign = diff > 0 ? '+' : '';
  const arrow = diff > 0 ? '▲' : '▼';

  let clinicalOutcome: ProgressOutcomeStatus = 'igual';
  if (mode === 'higher-better') {
    clinicalOutcome = diff > 0 ? 'mejora' : 'retroceso';
  } else if (mode === 'lower-better') {
    clinicalOutcome = diff < 0 ? 'mejora' : 'retroceso';
  } else {
    // Target norm ~80% for Cephalic Index (75-85% normal range)
    const distBase = Math.abs(initialNum - 80);
    const distCurr = Math.abs(currentNum - 80);
    if (Math.abs(distCurr - distBase) < 0.3) clinicalOutcome = 'igual';
    else clinicalOutcome = distCurr < distBase ? 'mejora' : 'retroceso';
  }

  // Keep reference to previousNum available if needed without inventing change
  void previousNum;

  return {
    changeLabel: `${arrow} ${sign}${formatDecimalES(diff, unit.includes('%') || unit === 'mm' ? 1 : 0)}${unit}`,
    direction,
    clinicalOutcome
  };
}

function extractCranialStageValues(c?: CranialMeasurements | null) {
  if (!c) {
    return {
      init: { ic: null as number | null, diff: null as number | null, cvai: null as number | null, rotR: null as number | null, rotL: null as number | null },
      inter: { ic: null as number | null, diff: null as number | null, cvai: null as number | null, rotR: null as number | null, rotL: null as number | null },
      curr: { ic: null as number | null, diff: null as number | null, cvai: null as number | null, rotR: null as number | null, rotL: null as number | null },
      hasFollowUpCranial: false
    };
  }

  const evalInit = evaluateCranialMeasurements(c, 'initial');
  const evalInter = evaluateCranialMeasurements(c, 'intermediate');
  const evalFinal = evaluateCranialMeasurements(c, 'final');

  const hasCranialStageData = (ev: typeof evalInit) =>
    ev.cephalicIndex !== null || ev.differenceMm !== null || ev.cvaiPercent !== null;

  const hasFollowUpCranial = hasCranialStageData(evalFinal) || hasCranialStageData(evalInter);
  const currEval = hasCranialStageData(evalFinal)
    ? evalFinal
    : evalInter;

  const cExt = c as CranialMeasurements & {
    cervicalRomRightDegIntermediate?: number;
    cervicalRomLeftDegIntermediate?: number;
  };

  const followRotR =
    typeof c.cervicalRomRightDegFinal === 'number'
      ? c.cervicalRomRightDegFinal
      : typeof cExt.cervicalRomRightDegIntermediate === 'number'
      ? cExt.cervicalRomRightDegIntermediate
      : null;

  const followRotL =
    typeof c.cervicalRomLeftDegFinal === 'number'
      ? c.cervicalRomLeftDegFinal
      : typeof cExt.cervicalRomLeftDegIntermediate === 'number'
      ? cExt.cervicalRomLeftDegIntermediate
      : null;

  return {
    init: {
      ic: evalInit.cephalicIndex,
      diff: evalInit.differenceMm,
      cvai: evalInit.cvaiPercent,
      rotR: typeof c.cervicalRomRightDegInitial === 'number' ? c.cervicalRomRightDegInitial : null,
      rotL: typeof c.cervicalRomLeftDegInitial === 'number' ? c.cervicalRomLeftDegInitial : null
    },
    inter: {
      ic: hasCranialStageData(evalInter) ? evalInter.cephalicIndex : null,
      diff: hasCranialStageData(evalInter) ? evalInter.differenceMm : null,
      cvai: hasCranialStageData(evalInter) ? evalInter.cvaiPercent : null,
      rotR: typeof cExt.cervicalRomRightDegIntermediate === 'number' ? cExt.cervicalRomRightDegIntermediate : null,
      rotL: typeof cExt.cervicalRomLeftDegIntermediate === 'number' ? cExt.cervicalRomLeftDegIntermediate : null
    },
    curr: {
      ic: hasFollowUpCranial ? currEval.cephalicIndex : null,
      diff: hasFollowUpCranial ? currEval.differenceMm : null,
      cvai: hasFollowUpCranial ? currEval.cvaiPercent : null,
      rotR: followRotR,
      rotL: followRotL
    },
    hasFollowUpCranial
  };
}

function parseGoalLines(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(/\n+/)
    .map(l => l.replace(/^\s*(?:\d+[\.\)\-]|[-•*])\s*/, '').trim())
    .filter(l => l.length >= 6);
}

function collectInitialGoals(
  initialReport: ComprehensiveReport | null,
  evaluations: ClinicalEvaluations | null,
  notes: ProgressNote[]
): Array<{ goalText: string; source: ProgressGoalAnalysis['source'] }> {
  const seen = new Set<string>();
  const collected: Array<{ goalText: string; source: ProgressGoalAnalysis['source'] }> = [];

  const pushUnique = (text: string, source: ProgressGoalAnalysis['source']) => {
    const clean = sanitizeFamilyLanguage(text).trim();
    if (clean.length < 5) return;
    const key = normalizeTextForMatch(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    collected.push({ goalText: clean, source });
  };

  (initialReport?.interventionGoals || []).forEach(g => pushUnique(g, 'Informe Inicial'));
  (evaluations?.interventionGoals || []).forEach(g => pushUnique(g, 'Informe Inicial'));

  parseGoalLines(initialReport?.evaluations?.therapeuticGoalsShortTerm).forEach(g =>
    pushUnique(g, 'Evaluación Corto Plazo')
  );
  parseGoalLines(evaluations?.therapeuticGoalsShortTerm).forEach(g =>
    pushUnique(g, 'Evaluación Corto Plazo')
  );

  parseGoalLines(initialReport?.evaluations?.therapeuticGoalsLongTerm).forEach(g =>
    pushUnique(g, 'Evaluación Largo Plazo')
  );
  parseGoalLines(evaluations?.therapeuticGoalsLongTerm).forEach(g =>
    pushUnique(g, 'Evaluación Largo Plazo')
  );

  // Only if NO goals exist in the initial report / evaluation, list worked goals from notes as fallback
  if (collected.length === 0) {
    notes.forEach(n => {
      (n.workedGoals || []).forEach(wg => pushUnique(wg, 'Sesiones'));
    });
  }

  return collected;
}

function analyzeGoalsAgainstNotes(
  initialGoals: Array<{ goalText: string; source: ProgressGoalAnalysis['source'] }>,
  periodNotes: ProgressNote[]
): ProgressGoalAnalysis[] {
  return initialGoals.map((item, idx) => {
    const goalTokens = extractClinicalTokens(item.goalText);
    const goalNorm = normalizeTextForMatch(item.goalText);

    interface MatchedEvidence {
      dateDMY: string;
      rating?: 'Mejoró' | 'Se mantuvo' | 'Retrocedió';
      snippet: string;
      noteTextNorm: string;
    }

    const matched: MatchedEvidence[] = [];

    periodNotes.forEach(note => {
      const dateDMY = formatDateDMY(note.date || '');
      const workedList = [
        ...(note.workedGoals || []),
        ...(note.guidedSession?.selectedObjectives || [])
      ];
      const areaOutcomes = note.areaOutcomes || [];

      let explicitGoalHit = false;
      for (const wg of workedList) {
        const wgNorm = normalizeTextForMatch(wg);
        const wgTokens = extractClinicalTokens(wg);
        const overlap = wgTokens.filter(t => goalTokens.includes(t)).length;
        if (
          wgNorm === goalNorm ||
          (wgNorm.length >= 6 && (goalNorm.includes(wgNorm) || wgNorm.includes(goalNorm))) ||
          overlap >= 2 ||
          (goalTokens.length <= 2 && overlap >= 1)
        ) {
          explicitGoalHit = true;
          break;
        }
      }

      let matchedOutcome: { rating: 'Mejoró' | 'Se mantuvo' | 'Retrocedió'; detail: string } | null = null;
      for (const ao of areaOutcomes) {
        const r = ao.rating || ((ao as unknown as { performance?: 'Mejoró' | 'Se mantuvo' | 'Retrocedió' }).performance ?? 'Se mantuvo');
        const aoText = `${ao.goalWorked || ''} ${ao.area || ''} ${ao.observation || ''}`;
        const aoTokens = extractClinicalTokens(aoText);
        const overlap = aoTokens.filter(t => goalTokens.includes(t)).length;
        if (overlap >= 1 || (explicitGoalHit && areaOutcomes.length === 1)) {
          matchedOutcome = {
            rating: r,
            detail: `${ao.area} (${r})${ao.observation ? `: ${ao.observation}` : ''}`
          };
          break;
        }
      }

      const gs = note.guidedSession;
      const guidedBodyText = gs
        ? [
            gs.phase1Circle && !gs.phase1Circle.skipped ? gs.phase1Circle.observation || '' : '',
            gs.phase2Play && !gs.phase2Play.skipped ? `${gs.phase2Play.playAndMaterials || ''} ${gs.phase2Play.workedAndResponse || ''} ${gs.phase2Play.observation || ''}` : '',
            gs.phase3Representation && !gs.phase3Representation.skipped ? gs.phase3Representation.observation || '' : '',
            gs.phase4Relaxation && !gs.phase4Relaxation.skipped ? gs.phase4Relaxation.corporalEmotionalResponse || '' : '',
            gs.phase5TidyUp && !gs.phase5TidyUp.skipped ? gs.phase5TidyUp.observation || '' : '',
            gs.closing?.highlightedAchievements || '',
            gs.closing?.difficulties || ''
          ].join(' ')
        : '';

      const bodyNorm = normalizeTextForMatch(`${note.notes || ''} ${note.sessionObservations || ''} ${guidedBodyText}`);
      const bodyTokenHits = goalTokens.filter(t => bodyNorm.includes(t)).length;
      const bodyHit = goalTokens.length > 0 && (bodyTokenHits >= 2 || (goalTokens.length <= 2 && bodyTokenHits >= 1));

      if (explicitGoalHit || matchedOutcome || bodyHit) {
        const rawExcerpt =
          matchedOutcome?.detail ||
          (gs?.phase2Play && !gs.phase2Play.skipped && gs.phase2Play.workedAndResponse?.trim()) ||
          note.sessionObservations?.trim() ||
          note.notes?.trim() ||
          '';
        const shortExcerpt =
          rawExcerpt.length > 150 ? `${rawExcerpt.slice(0, 147)}...` : rawExcerpt;

        // If goal matched explicitly and note had outcomes, summarize dominant rating when no specific area matched
        let inferredRating = matchedOutcome?.rating;
        if (!inferredRating && areaOutcomes.length > 0 && explicitGoalHit) {
          const ratings = areaOutcomes.map(
            a => a.rating || ((a as unknown as { performance?: 'Mejoró' | 'Se mantuvo' | 'Retrocedió' }).performance ?? 'Se mantuvo')
          );
          if (ratings.includes('Retrocedió')) inferredRating = 'Retrocedió';
          else if (ratings.includes('Mejoró')) inferredRating = 'Mejoró';
          else inferredRating = 'Se mantuvo';
        }

        matched.push({
          dateDMY,
          rating: inferredRating,
          snippet: sanitizeFamilyLanguage(shortExcerpt),
          noteTextNorm: bodyNorm
        });
      }
    });

    if (matched.length === 0) {
      return {
        id: `goal_${idx + 1}`,
        goalText: item.goalText,
        source: item.source,
        status: 'Sin datos suficientes',
        evidenceFromNotes: 'Sin datos suficientes en las notas de sesión del período para evaluar este objetivo.',
        sessionDatesMatched: [],
        whatRemains: 'Sin datos registrados: abordar y documentar este objetivo en las próximas sesiones.'
      };
    }

    const improvedCount = matched.filter(m => m.rating === 'Mejoró').length;
    const regressedCount = matched.filter(m => m.rating === 'Retrocedió').length;
    const maintainedCount = matched.filter(m => m.rating === 'Se mantuvo').length;
    const latest = matched[matched.length - 1];
    const hasMasteryCue = /\b(logr[aoó]|consolid|independient|autonom|domin[aoó]|sin dificultad|sin apoyo|cumplid)\b/.test(
      latest.noteTextNorm
    );
    const hasRegressionCue = /\b(retroces|empeor|mayor dificultad|perdida|rechaz|llanto intenso)\b/.test(
      latest.noteTextNorm
    );

    let status: GoalAchievementStatus = 'En progreso';
    let whatRemains = 'Continuar consolidando la destreza en sesiones y rutinas del hogar.';

    if (latest.rating === 'Retrocedió' || (regressedCount > improvedCount && regressedCount > 0) || hasRegressionCue) {
      status = 'Retroceso';
      whatRemains = `Estabilizar retroceso observado el ${latest.dateDMY} reduciendo exigencia y entregando mayor apoyo postural/lúdico.`;
    } else if (hasMasteryCue && (improvedCount >= 1 || regressedCount === 0)) {
      status = 'Logrado';
      whatRemains = 'Objetivo consolidado según registros de sesión; mantener en actividades cotidianas y avanzar al siguiente desafío.';
    } else if (improvedCount >= 2 && latest.rating === 'Mejoró') {
      status = 'Logrado';
      whatRemains = 'Avance sostenido confirmado en múltiples sesiones; transferir logro a contextos espontáneos.';
    } else if (improvedCount >= 1) {
      status = 'En progreso';
      whatRemains = 'Avance parcial documentado; falta consolidar automatización con menor apoyo y variabilidad de entorno.';
    } else if (maintainedCount > 0) {
      status = 'Sin cambios';
      whatRemains = 'Se mantiene en nivel basal sin progresión significativa; ajustar actividad o carga lúdica en próximas sesiones.';
    } else {
      status = 'En progreso';
      whatRemains = 'Trabajado en sesión; registrar explícitamente desempeño (Mejoró / Se mantuvo / Retrocedió) para objetivar cierre.';
    }

    const evidenceLines = matched
      .slice(-3)
      .map(m => `[${m.dateDMY}] ${m.snippet}`)
      .join(' · ');

    return {
      id: `goal_${idx + 1}`,
      goalText: item.goalText,
      source: item.source,
      status,
      evidenceFromNotes: evidenceLines,
      sessionDatesMatched: Array.from(new Set(matched.map(m => m.dateDMY))),
      whatRemains
    };
  });
}

function detectSessionPatterns(
  periodNotes: ProgressNote[],
  goalAnalyses: ProgressGoalAnalysis[],
  evaluations: ClinicalEvaluations | null,
  anamnesis: PatientAnamnesis | null
): SessionPatternInsights {
  const areaStats = new Map<
    string,
    {
      improved: number;
      maintained: number;
      regressed: number;
      improvedDates: string[];
      maintainedDates: string[];
      regressedDetails: string[];
      ratingsSeq: Array<'Mejoró' | 'Se mantuvo' | 'Retrocedió'>;
    }
  >();

  periodNotes.forEach(note => {
    const dateDMY = formatDateDMY(note.date || '');
    (note.areaOutcomes || []).forEach(ao => {
      const areaName = sanitizeFamilyLanguage(ao.area || '').trim();
      if (!areaName) return;
      const r =
        ao.rating ||
        ((ao as unknown as { performance?: 'Mejoró' | 'Se mantuvo' | 'Retrocedió' }).performance ?? 'Se mantuvo');

      const entry = areaStats.get(areaName) || {
        improved: 0,
        maintained: 0,
        regressed: 0,
        improvedDates: [],
        maintainedDates: [],
        regressedDetails: [],
        ratingsSeq: []
      };

      entry.ratingsSeq.push(r);
      if (r === 'Mejoró') {
        entry.improved += 1;
        entry.improvedDates.push(dateDMY);
      } else if (r === 'Retrocedió') {
        entry.regressed += 1;
        entry.regressedDetails.push(`${dateDMY}${ao.observation ? ` (${sanitizeFamilyLanguage(ao.observation)})` : ''}`);
      } else {
        entry.maintained += 1;
        entry.maintainedDates.push(dateDMY);
      }
      areaStats.set(areaName, entry);
    });
  });

  const sustainedProgress: string[] = [];
  const stagnations: string[] = [];
  const regressions: string[] = [];

  areaStats.forEach((st, area) => {
    if (st.improved >= 2 || (st.improved >= 1 && st.regressed === 0 && st.ratingsSeq[st.ratingsSeq.length - 1] === 'Mejoró')) {
      sustainedProgress.push(`${area}: avance registrado en ${st.improved} registro(s) (${st.improvedDates.slice(-3).join(', ')}).`);
    }
    if (st.maintained >= 2 && st.improved === 0 && st.regressed === 0) {
      stagnations.push(`${area}: se mantuvo estable sin variación en ${st.maintained} registros (${st.maintainedDates.slice(-3).join(', ')}).`);
    }
    if (st.regressed > 0) {
      regressions.push(`${area}: retroceso registrado en ${st.regressedDetails.join('; ')}.`);
    }
  });

  // Unworked areas: goals without session evidence + initial altered clinical findings not referenced in period notes
  const unworkedAreas: string[] = [];
  goalAnalyses
    .filter(g => g.status === 'Sin datos suficientes')
    .forEach(g => {
      unworkedAreas.push(`Objetivo inicial sin trabajo documentado en notas: "${g.goalText}".`);
    });

  const allNotesNormalized = normalizeTextForMatch(
    periodNotes
      .map(n => {
        const gs = n.guidedSession;
        const guidedText = gs
          ? `${gs.phase2Play?.playAndMaterials || ''} ${gs.phase2Play?.workedAndResponse || ''} ${gs.closing?.highlightedAchievements || ''} ${gs.closing?.difficulties || ''}`
          : '';
        return `${n.notes || ''} ${n.sessionObservations || ''} ${guidedText} ${(n.workedGoals || []).join(' ')} ${(n.areaOutcomes || [])
          .map(a => `${a.area} ${a.goalWorked || ''} ${a.observation || ''}`)
          .join(' ')}`;
      })
      .join(' ')
  );

  // Análisis específico por fase de sesión en notas guiadas (solo datos registrados)
  const guidedNotes = periodNotes.filter(n => n.mode === 'guiada_fases' && n.guidedSession);
  if (guidedNotes.length > 0) {
    const p1HighDates = guidedNotes
      .filter(n => !n.guidedSession!.phase1Circle.skipped && n.guidedSession!.phase1Circle.satInCircle === 'si' && n.guidedSession!.phase1Circle.followedInstructions === 'si')
      .map(n => formatDateDMY(n.date || ''));
    if (p1HighDates.length > 0) {
      sustainedProgress.push(`Fase 1 (Círculo inicial): sentado y seguimiento de instrucciones logrado en ${p1HighDates.slice(-3).join(', ')}.`);
    }

    const p2Dates = guidedNotes
      .filter(n => !n.guidedSession!.phase2Play.skipped && (n.guidedSession!.phase2Play.metSessionGoals === 'Mejoró' || n.guidedSession!.phase2Play.movementStatus === 'logrado'))
      .map(n => formatDateDMY(n.date || ''));
    if (p2Dates.length > 0) {
      sustainedProgress.push(`Fase 2 (Juego psicomotriz): logro motor o avance en objetivos registrado en ${p2Dates.slice(-3).join(', ')}.`);
    }

    const p4CalmDates = guidedNotes
      .filter(n => !n.guidedSession!.phase4Relaxation.skipped && n.guidedSession!.phase4Relaxation.acceptedActivity === 'logro')
      .map(n => formatDateDMY(n.date || ''));
    if (p4CalmDates.length > 0) {
      sustainedProgress.push(`Fase 4 (Relajación): calma corporal lograda en ${p4CalmDates.slice(-3).join(', ')}.`);
    }

    const p2RegressDates = guidedNotes
      .filter(n => !n.guidedSession!.phase2Play.skipped && n.guidedSession!.phase2Play.metSessionGoals === 'Retrocedió')
      .map(n => formatDateDMY(n.date || ''));
    if (p2RegressDates.length > 0) {
      regressions.push(`Fase 2 (Juego): retroceso o mayor dificultad observada el ${p2RegressDates.join(', ')}.`);
    }

    const phaseCounts = {
      'Fase 1 (Círculo)': guidedNotes.filter(n => !n.guidedSession!.phase1Circle.skipped).length,
      'Fase 2 (Juego)': guidedNotes.filter(n => !n.guidedSession!.phase2Play.skipped).length,
      'Fase 3 (Representación)': guidedNotes.filter(n => !n.guidedSession!.phase3Representation.skipped).length,
      'Fase 4 (Relajación)': guidedNotes.filter(n => !n.guidedSession!.phase4Relaxation.skipped).length,
      'Fase 5 (Ordenar la sala)': guidedNotes.filter(n => !n.guidedSession!.phase5TidyUp.skipped).length
    };
    Object.entries(phaseCounts).forEach(([label, count]) => {
      if (count === 0) {
        unworkedAreas.push(`${label}: No registrada (omitida en las notas guiadas del período).`);
      }
    });
  }

  const checkClinicalDomainWorked = (label: string, tokens: string[]) => {
    if (periodNotes.length === 0) {
      unworkedAreas.push(`${label}: Sin datos de sesiones registradas en el período.`);
      return;
    }
    const found = tokens.some(t => allNotesNormalized.includes(t));
    if (!found) {
      unworkedAreas.push(`${label} (con hallazgo en evaluación inicial): sin menciones registradas en las notas de sesión.`);
    }
  };

  if (anamnesis?.cranialMeasurements) {
    const cr = evaluateCranialMeasurements(anamnesis.cranialMeasurements, 'initial');
    if ((cr.differenceMm !== null && cr.differenceMm >= 3) || (cr.cephalicIndex !== null && (cr.cephalicIndex < 75 || cr.cephalicIndex > 85))) {
      checkClinicalDomainWorked('Simetría craneal / control cefálico-cervical', ['crane', 'plagio', 'braqui', 'cervical', 'cuello', 'cefalic', 'tummy']);
    }
  }

  const bpm = evaluations?.daFonsecaBpm;
  if (bpm) {
    if (typeof bpm.equilibriumScore === 'number' && bpm.equilibriumScore <= 2) {
      checkClinicalDomainWorked('Equilibrio y control postural (BPM ≤ 2)', ['equilibrio', 'postural', 'balance']);
    }
    if (typeof bpm.finePraxiaScore === 'number' && bpm.finePraxiaScore <= 2) {
      checkClinicalDomainWorked('Praxia fina / coordinación manual (BPM ≤ 2)', ['fina', 'manual', 'bimanual', 'pinza', 'lapiz', 'praxia']);
    }
    if (typeof bpm.spatialTemporalScore === 'number' && bpm.spatialTemporalScore <= 2) {
      checkClinicalDomainWorked('Estructuración espacio-temporal (BPM ≤ 2)', ['espaci', 'temporal', 'ritmo', 'secuencia']);
    }
  }

  return {
    sustainedProgress,
    stagnations,
    regressions,
    unworkedAreas: Array.from(new Set(unworkedAreas))
  };
}

export function buildProgressReportDraft(params: {
  patient: User;
  anamnesis?: PatientAnamnesis | null;
  evaluations?: ClinicalEvaluations | null;
  progressNotes: ProgressNote[];
  comprehensiveReports?: ComprehensiveReport[];
  hineHistory?: HineEvaluationRecord[];
  spmRecords?: SPMEvaluationRecord[];
  previousReports?: ProgressReportRecord[];
  measurableGoals?: MeasurableGoalRecord[];
  clinicianName?: string;
  clinicianSpecialty?: string;
  clinicianRegistry?: string;
  institution?: string;
}): ProgressReportRecord {
  const {
    patient,
    anamnesis,
    evaluations,
    progressNotes,
    comprehensiveReports = [],
    hineHistory = [],
    spmRecords = [],
    previousReports = [],
    measurableGoals = [],
    clinicianName = 'Aldo Olivares Araya',
    clinicianSpecialty = 'Kinesiología Pediátrica y Psicomotricidad',
    clinicianRegistry = 'Registro SIS 515956',
    institution = 'Centro Clínico Kinesfera'
  } = params;

  const todayISO = new Date().toISOString().slice(0, 10);
  const fullName = `${patient.firstName} ${patient.lastName || ''}`.trim();
  const ageInfo = calculatePatientAge(patient.birthDate);

  const patientCompReports = [...comprehensiveReports]
    .filter(r => r.patientId === patient.id)
    .sort((a, b) => parseDateSortable(a.dateGenerated) - parseDateSortable(b.dateGenerated));
  const initialCompReport = patientCompReports[0] || null;

  const effectiveAnamnesis = anamnesis || initialCompReport?.anamnesis || null;
  const effectiveEvaluations = evaluations || initialCompReport?.evaluations || null;

  const diagnosis =
    sanitizeFamilyLanguage(
      patient.diagnosis?.trim() ||
        effectiveAnamnesis?.medicalDiagnoses?.trim() ||
        effectiveAnamnesis?.consultationReason?.trim() ||
        ''
    ) || 'Sin datos';

  const patientNotesAll = [...progressNotes]
    .filter(n => n.patientId === patient.id)
    .sort((a, b) => parseDateSortable(a.date) - parseDateSortable(b.date));

  const sortedPrevReports = [...previousReports]
    .filter(r => r.patientId === patient.id)
    .sort((a, b) => parseDateSortable(b.createdDate) - parseDateSortable(a.createdDate));

  const latestPrevReport = sortedPrevReports[0] || null;
  const initialEvalDateRaw =
    effectiveEvaluations?.evaluationDate ||
    effectiveAnamnesis?.evaluationDate ||
    initialCompReport?.dateGenerated ||
    patientNotesAll[0]?.date ||
    '';

  const periodStartDate = latestPrevReport?.createdDate || initialEvalDateRaw || 'Sin datos';
  const periodEndDate = todayISO;

  // Sesiones del período analizado (desde último informe de progreso si existe, o desde el inicio)
  const cutoffTs = latestPrevReport?.createdDate ? parseDateSortable(latestPrevReport.createdDate) : 0;
  const periodNotes =
    cutoffTs > 0
      ? patientNotesAll.filter(n => parseDateSortable(n.date) > cutoffTs)
      : patientNotesAll;

  // Para cálculo del período: usar las notas del período; si todas existían antes del último informe, queda 0 en este corte
  const interval = Math.max(1, Number(patient.progressReportIntervalSessions) || 10);
  const sessionsCompleted = periodNotes.length;
  const totalSessionsAllTime = patientNotesAll.length;

  const notesWithAttendance = periodNotes.filter(
    n => Boolean(n.attendanceStatus || n.guidedSession?.attendanceStatus)
  );
  let attendancePercent = 0;
  if (notesWithAttendance.length > 0) {
    const attended = notesWithAttendance.filter(
      n => (n.attendanceStatus || n.guidedSession?.attendanceStatus) === 'presente'
    ).length;
    attendancePercent = Math.round((attended / notesWithAttendance.length) * 100);
  } else if (sessionsCompleted > 0) {
    attendancePercent = 100;
  }

  // --------------------------------------------------------------------------
  // B) ANÁLISIS POR OBJETIVO Y PATRONES EN NOTAS DE PROGRESO
  // --------------------------------------------------------------------------
  const initialGoals = collectInitialGoals(initialCompReport, effectiveEvaluations, patientNotesAll);
  const baseGoalAnalyses = analyzeGoalsAgainstNotes(initialGoals, periodNotes.length > 0 ? periodNotes : patientNotesAll);
  const patientMeasurableGoals = measurableGoals.filter(
    g => g.patientId === patient.id && g.active !== false
  );
  const goalAnalyses: ProgressGoalAnalysis[] = [...baseGoalAnalyses];
  if (patientMeasurableGoals.length > 0) {
    const existingNorm = new Set(goalAnalyses.map(g => normalizeTextForMatch(g.goalText)));
    patientMeasurableGoals.forEach(mg => {
      const ev = evaluateMeasurableGoal({
        goal: mg,
        patientNotes: periodNotes.length > 0 ? periodNotes : patientNotesAll,
        hineHistory,
        embeddedHineExam: effectiveEvaluations?.hineExam,
        fallbackEvalDate: effectiveEvaluations?.evaluationDate
      });
      const normText = normalizeTextForMatch(mg.text);
      const hineSnippet = ev.hineRows.length > 0
        ? ` | HINE: ${ev.hineRows.map(r => `${r.label} (${r.initialDisplay} → ${r.currentDisplay})`).join('; ')}`
        : '';
      const evidenceStr = `${ev.lastEvidenceText}${hineSnippet}`.trim();
      const matchedIdx = goalAnalyses.findIndex(g => normalizeTextForMatch(g.goalText) === normText);
      const item: ProgressGoalAnalysis = {
        id: mg.id,
        goalText: mg.text,
        source: mg.source === 'informe_inicial' ? 'Informe Inicial' : 'Sesiones',
        status: ev.effectiveStatus,
        evidenceFromNotes: evidenceStr,
        sessionDatesMatched: ev.timeline.map(t => t.date).filter(Boolean).slice(0, 6),
        whatRemains:
          ev.effectiveStatus === 'Logrado'
            ? 'Mantención breve en próximas sesiones.'
            : ev.effectiveStatus === 'Retroceso'
            ? 'Priorizar y simplificar apoyos en próximas sesiones.'
            : 'Continuar seguimiento con indicador vinculado.'
      };
      if (matchedIdx >= 0) {
        goalAnalyses[matchedIdx] = item;
      } else if (!existingNorm.has(normText)) {
        goalAnalyses.push(item);
        existingNorm.add(normText);
      }
    });
  }
  const sessionPatterns = detectSessionPatterns(
    periodNotes.length > 0 ? periodNotes : patientNotesAll,
    goalAnalyses,
    effectiveEvaluations,
    effectiveAnamnesis
  );

  // --------------------------------------------------------------------------
  // C) ANÁLISIS POR ÁREA EVALUADA (SOLO SI HAY DATOS EN AMBOS MOMENTOS: INICIAL Y ACTUAL)
  // --------------------------------------------------------------------------
  const rows: ProgressMetricRow[] = [];
  const charts: ProgressChartSeries[] = [];
  const areaComparisonStatuses: AreaComparisonStatus[] = [];

  // 1. Medidas craneales (Inicial vs Actual [intermedio/final])
  const cranial = effectiveAnamnesis?.cranialMeasurements;
  const cranialStages = extractCranialStageValues(cranial);
  let cranialRowsCount = 0;

  if (cranialStages.init.ic !== null && cranialStages.curr.ic !== null) {
    const delta = makeDeltaMeta(cranialStages.init.ic, cranialStages.inter.ic, cranialStages.curr.ic, 'target-80', '%');
    rows.push({
      id: 'cranial_ic',
      domain: 'craneal',
      metricLabel: 'Índice Cefálico (IC = BP / AP × 100)',
      unit: '%',
      initialValue: `${formatDecimalES(cranialStages.init.ic, 1)}%`,
      previousValue: cranialStages.inter.ic !== null ? `${formatDecimalES(cranialStages.inter.ic, 1)}%` : '—',
      currentValue: `${formatDecimalES(cranialStages.curr.ic, 1)}%`,
      ...delta
    });
    cranialRowsCount++;
  }

  if (cranialStages.init.diff !== null && cranialStages.curr.diff !== null) {
    const delta = makeDeltaMeta(cranialStages.init.diff, cranialStages.inter.diff, cranialStages.curr.diff, 'lower-better', ' mm');
    rows.push({
      id: 'cranial_diff',
      domain: 'craneal',
      metricLabel: 'Diferencia Diagonal Craneal (D1 − D2)',
      unit: 'mm',
      initialValue: `${formatDecimalES(cranialStages.init.diff, 1)} mm`,
      previousValue: cranialStages.inter.diff !== null ? `${formatDecimalES(cranialStages.inter.diff, 1)} mm` : '—',
      currentValue: `${formatDecimalES(cranialStages.curr.diff, 1)} mm`,
      ...delta
    });
    cranialRowsCount++;
  }

  if (cranialStages.init.cvai !== null && cranialStages.curr.cvai !== null) {
    const delta = makeDeltaMeta(cranialStages.init.cvai, cranialStages.inter.cvai, cranialStages.curr.cvai, 'lower-better', '%');
    rows.push({
      id: 'cranial_cvai',
      domain: 'craneal',
      metricLabel: 'Índice de Asimetría Craneal (CVAI)',
      unit: '%',
      initialValue: `${formatDecimalES(cranialStages.init.cvai, 1)}%`,
      previousValue: cranialStages.inter.cvai !== null ? `${formatDecimalES(cranialStages.inter.cvai, 1)}%` : '—',
      currentValue: `${formatDecimalES(cranialStages.curr.cvai, 1)}%`,
      ...delta
    });
    cranialRowsCount++;
  }

  if (cranialRowsCount > 0) {
    areaComparisonStatuses.push({
      domainKey: 'craneal',
      domainLabel: 'Medidas craneales',
      comparable: true,
      detail: `${cranialRowsCount} parámetro(s) comparados con medición inicial y seguimiento.`
    });
    charts.push({
      id: 'chart_cranial',
      title: 'Evolución Craneal: Inicial vs. Actual',
      chartType: 'line',
      unit: '% / mm',
      higherIsBetter: false,
      points: [
        ...(cranialStages.init.ic !== null && cranialStages.curr.ic !== null
          ? [{ label: 'IC (%)', initialNumeric: cranialStages.init.ic, previousNumeric: cranialStages.inter.ic, currentNumeric: cranialStages.curr.ic }]
          : []),
        ...(cranialStages.init.cvai !== null && cranialStages.curr.cvai !== null
          ? [{ label: 'CVAI (%)', initialNumeric: cranialStages.init.cvai, previousNumeric: cranialStages.inter.cvai, currentNumeric: cranialStages.curr.cvai }]
          : []),
        ...(cranialStages.init.diff !== null && cranialStages.curr.diff !== null
          ? [{ label: 'Asimetría (mm)', initialNumeric: cranialStages.init.diff, previousNumeric: cranialStages.inter.diff, currentNumeric: cranialStages.curr.diff }]
          : [])
      ],
      parentExplanation:
        'Bajar en asimetría (mm) y CVAI indica una cabecita más simétrica; en Índice Cefálico el objetivo es acercarse al rango armónico (75%–85%).'
    });
  } else {
    const hasOnlyInitCranial =
      cranialStages.init.ic !== null || cranialStages.init.diff !== null || cranialStages.init.cvai !== null;
    areaComparisonStatuses.push({
      domainKey: 'craneal',
      domainLabel: 'Medidas craneales',
      comparable: false,
      detail: hasOnlyInitCranial
        ? 'Solo existe medición inicial; falta reevaluación intermedia/final (Sin datos actuales para comparar).'
        : 'Sin datos'
    });
  }

  // 2. Rangos cervicales (Inicial vs Actual)
  const hasRotRBoth = cranialStages.init.rotR !== null && cranialStages.curr.rotR !== null;
  const hasRotLBoth = cranialStages.init.rotL !== null && cranialStages.curr.rotL !== null;
  let cervicalRowsCount = 0;

  if (hasRotRBoth) {
    const deltaR = makeDeltaMeta(cranialStages.init.rotR, cranialStages.inter.rotR, cranialStages.curr.rotR, 'higher-better', '°');
    rows.push({
      id: 'cervical_rot_r',
      domain: 'cervical',
      metricLabel: 'Rotación Cervical Activa Derecha',
      unit: '°',
      initialValue: `${cranialStages.init.rotR}°`,
      previousValue: cranialStages.inter.rotR !== null ? `${cranialStages.inter.rotR}°` : '—',
      currentValue: `${cranialStages.curr.rotR}°`,
      ...deltaR
    });
    cervicalRowsCount++;
  }
  if (hasRotLBoth) {
    const deltaL = makeDeltaMeta(cranialStages.init.rotL, cranialStages.inter.rotL, cranialStages.curr.rotL, 'higher-better', '°');
    rows.push({
      id: 'cervical_rot_l',
      domain: 'cervical',
      metricLabel: 'Rotación Cervical Activa Izquierda',
      unit: '°',
      initialValue: `${cranialStages.init.rotL}°`,
      previousValue: cranialStages.inter.rotL !== null ? `${cranialStages.inter.rotL}°` : '—',
      currentValue: `${cranialStages.curr.rotL}°`,
      ...deltaL
    });
    cervicalRowsCount++;
  }

  if (cervicalRowsCount > 0) {
    areaComparisonStatuses.push({
      domainKey: 'cervical',
      domainLabel: 'Rangos cervicales',
      comparable: true,
      detail: `${cervicalRowsCount} lado(s) con medición inicial y actual.`
    });
    if (charts.length < 4) {
      charts.push({
        id: 'chart_cervical',
        title: 'Movilidad Cervical Activa: Inicial vs. Actual',
        chartType: 'bar',
        unit: '°',
        higherIsBetter: true,
        points: [
          ...(hasRotRBoth
            ? [{ label: 'Rotación Derecha', initialNumeric: cranialStages.init.rotR, previousNumeric: cranialStages.inter.rotR, currentNumeric: cranialStages.curr.rotR }]
            : []),
          ...(hasRotLBoth
            ? [{ label: 'Rotación Izquierda', initialNumeric: cranialStages.init.rotL, previousNumeric: cranialStages.inter.rotL, currentNumeric: cranialStages.curr.rotL }]
            : [])
        ],
        parentExplanation:
          'Mayor ángulo de giro hacia ambos lados muestra un cuello más libre y simétrico al mirar y jugar.'
      });
    }
  } else {
    const hasOnlyInitCervical = cranialStages.init.rotR !== null || cranialStages.init.rotL !== null;
    areaComparisonStatuses.push({
      domainKey: 'cervical',
      domainLabel: 'Rangos cervicales',
      comparable: false,
      detail: hasOnlyInitCervical
        ? 'Solo existe medición cervical inicial; falta reevaluación actual (Sin datos para comparar).'
        : 'Sin datos'
    });
  }

  // 3. Componentes psicomotrices (Da Fonseca BPM: comparar SOLO si hay dos momentos distintos reales)
  const currBpm: DaFonsecaBPM | undefined = effectiveEvaluations?.daFonsecaBpm;
  const initReportBpm: DaFonsecaBPM | undefined = initialCompReport?.evaluations?.daFonsecaBpm;
  const prevReportBpmRows = latestPrevReport
    ? latestPrevReport.tables.filter(t => t.domain === 'psicomotriz')
    : [];

  const bpmComparableFromInitReport = Boolean(
    currBpm &&
      initReportBpm &&
      initialCompReport?.dateGenerated &&
      effectiveEvaluations?.evaluationDate &&
      parseDateSortable(effectiveEvaluations.evaluationDate) > parseDateSortable(initialCompReport.dateGenerated)
  );
  const bpmComparableFromPrevProgress = Boolean(
    currBpm &&
      prevReportBpmRows.length > 0 &&
      latestPrevReport?.createdDate &&
      effectiveEvaluations?.evaluationDate &&
      parseDateSortable(effectiveEvaluations.evaluationDate) > parseDateSortable(latestPrevReport.createdDate)
  );

  if (currBpm && (bpmComparableFromInitReport || bpmComparableFromPrevProgress)) {
    const bpmFields: Array<{
      id: string;
      label: string;
      currScore?: number;
      initScore?: number;
    }> = [
      { id: 'bpm_tonicity', label: 'BPM Tonicidad (1–4)', currScore: currBpm.tonicityScore, initScore: initReportBpm?.tonicityScore },
      { id: 'bpm_equilibrium', label: 'BPM Equilibrio (1–4)', currScore: currBpm.equilibriumScore, initScore: initReportBpm?.equilibriumScore },
      { id: 'bpm_laterality', label: 'BPM Lateralidad (1–4)', currScore: currBpm.lateralityScore, initScore: initReportBpm?.lateralityScore },
      { id: 'bpm_body_notion', label: 'BPM Noción del Cuerpo (1–4)', currScore: currBpm.bodyNotionScore, initScore: initReportBpm?.bodyNotionScore },
      { id: 'bpm_spatial', label: 'BPM Espacio-Temporal (1–4)', currScore: currBpm.spatialTemporalScore, initScore: initReportBpm?.spatialTemporalScore },
      { id: 'bpm_global_praxia', label: 'BPM Praxia Global (1–4)', currScore: currBpm.globalPraxiaScore, initScore: initReportBpm?.globalPraxiaScore },
      { id: 'bpm_fine_praxia', label: 'BPM Praxia Fina (1–4)', currScore: currBpm.finePraxiaScore, initScore: initReportBpm?.finePraxiaScore }
    ];

    const prevMap = new Map(prevReportBpmRows.map(r => [r.id, r]));
    const chartPoints: ProgressChartSeries['points'] = [];

    bpmFields.forEach(f => {
      if (typeof f.currScore !== 'number') return;
      const prevRow = prevMap.get(f.id);
      const parsedInit =
        typeof f.initScore === 'number'
          ? f.initScore
          : prevRow?.initialValue
          ? parseFloat(prevRow.initialValue)
          : NaN;
      if (!Number.isFinite(parsedInit)) return;
      const parsedPrev = prevRow?.currentValue ? parseFloat(prevRow.currentValue) : NaN;
      const prevNum = Number.isFinite(parsedPrev) ? parsedPrev : null;
      const delta = makeDeltaMeta(parsedInit, prevNum, f.currScore, 'higher-better', ' pts');
      rows.push({
        id: f.id,
        domain: 'psicomotriz',
        metricLabel: f.label,
        unit: 'pts',
        initialValue: `${parsedInit}/4`,
        previousValue: prevNum !== null ? `${prevNum}/4` : '—',
        currentValue: `${f.currScore}/4`,
        ...delta
      });
      chartPoints.push({
        label: f.label.replace('BPM ', '').replace(' (1–4)', ''),
        initialNumeric: parsedInit,
        previousNumeric: prevNum,
        currentNumeric: f.currScore
      });
    });

    if (chartPoints.length > 0) {
      areaComparisonStatuses.push({
        domainKey: 'psicomotriz',
        domainLabel: 'Componentes psicomotrices',
        comparable: true,
        detail: `${chartPoints.length} factor(es) comparados entre evaluación inicial y reevaluación actual.`
      });
      if (charts.length < 4) {
        charts.push({
          id: 'chart_bpm',
          title: 'Perfil Psicomotor (Da Fonseca 1–4): Inicial vs. Actual',
          chartType: 'bar',
          unit: 'pts',
          higherIsBetter: true,
          points: chartPoints,
          parentExplanation:
            'Acercarse a 3 y 4 puntos refleja mejor coordinación, equilibrio y seguridad corporal en las actividades diarias.'
        });
      }
    } else {
      areaComparisonStatuses.push({
        domainKey: 'psicomotriz',
        domainLabel: 'Componentes psicomotrices',
        comparable: false,
        detail: 'Sin datos en ambos momentos para comparar factores psicomotrices.'
      });
    }
  } else {
    areaComparisonStatuses.push({
      domainKey: 'psicomotriz',
      domainLabel: 'Componentes psicomotrices',
      comparable: false,
      detail: currBpm && typeof currBpm.totalScore === 'number'
        ? 'Solo existe una evaluación psicomotriz única; falta reevaluación posterior (Sin datos para comparar).'
        : 'Sin datos'
    });
  }

  // 4. HINE (Fuente única de verdad: combina hineHistory + evaluations.hineExam si falta fecha)
  const resolvedHineDesc = resolveHineEvaluations(
    hineHistory,
    effectiveEvaluations?.hineExam,
    effectiveEvaluations?.evaluationDate
  );
  const sortedHineAsc = [...resolvedHineDesc]
    .filter(h => h && h.hine)
    .sort((a, b) => parseDateSortable(a.evaluationDate) - parseDateSortable(b.evaluationDate));

  if (sortedHineAsc.length >= 2) {
    const firstHineRec = sortedHineAsc[0];
    const prevHineRec = sortedHineAsc.length >= 3 ? sortedHineAsc[sortedHineAsc.length - 2] : null;
    const currHineRec = sortedHineAsc[sortedHineAsc.length - 1];

    const firstHineEval = evaluateHINE(firstHineRec.hine);
    const prevHineEval = prevHineRec ? evaluateHINE(prevHineRec.hine) : null;
    const currHineEval = evaluateHINE(currHineRec.hine);

    const firstDateTxt = firstHineRec.evaluationDate ? formatDateDMY(firstHineRec.evaluationDate) : 's/f';
    const prevDateTxt = prevHineRec?.evaluationDate ? formatDateDMY(prevHineRec.evaluationDate) : null;
    const currDateTxt = currHineRec.evaluationDate ? formatDateDMY(currHineRec.evaluationDate) : 's/f';
    const dateRangeLabel = prevDateTxt
      ? `[${firstDateTxt} / ${prevDateTxt} / ${currDateTxt}]`
      : `[${firstDateTxt} → ${currDateTxt}]`;

    if (firstHineEval.hasAnyData && currHineEval.hasAnyData) {
      let hineRowsAdded = 0;
      let hineComparableRows = 0;

      if (firstHineEval.totalScore !== null && currHineEval.totalScore !== null) {
        const deltaGlobal = makeDeltaMeta(
          firstHineEval.totalScore,
          prevHineEval?.totalScore ?? null,
          currHineEval.totalScore,
          'higher-better',
          ' pts'
        );
        rows.push({
          id: 'hine_global',
          domain: 'hine',
          metricLabel: `HINE Puntaje Global (/78) ${dateRangeLabel}`,
          unit: 'pts',
          initialValue: `${firstHineEval.totalScore}/78`,
          previousValue: prevHineEval?.totalScore !== null && prevHineEval?.totalScore !== undefined ? `${prevHineEval.totalScore}/78` : (prevHineEval ? 'Incompleto' : '—'),
          currentValue: `${currHineEval.totalScore}/78`,
          ...deltaGlobal
        });
        hineRowsAdded++;
        hineComparableRows++;
      } else {
        rows.push({
          id: 'hine_global',
          domain: 'hine',
          metricLabel: `HINE Puntaje Global (/78) ${dateRangeLabel}`,
          unit: 'pts',
          initialValue: firstHineEval.isComplete && firstHineEval.totalScore !== null ? `${firstHineEval.totalScore}/78` : 'Incompleto',
          previousValue: prevHineEval ? (prevHineEval.isComplete && prevHineEval.totalScore !== null ? `${prevHineEval.totalScore}/78` : 'Incompleto') : '—',
          currentValue: currHineEval.isComplete && currHineEval.totalScore !== null ? `${currHineEval.totalScore}/78` : 'Incompleto',
          ...makeDeltaMeta(null, null, null, 'higher-better', ' pts')
        });
        hineRowsAdded++;
      }

      const secPairs: Array<{ key: keyof typeof currHineEval.sections; label: string; max: number }> = [
        { key: 'cranialNerves', label: 'HINE Nervios Craneales (/15)', max: 15 },
        { key: 'posture', label: 'HINE Postura (/18)', max: 18 },
        { key: 'movements', label: 'HINE Movimientos (/6)', max: 6 },
        { key: 'tone', label: 'HINE Tono (/24)', max: 24 },
        { key: 'reflexesAndReactions', label: 'HINE Reflejos y Reacciones (/15)', max: 15 }
      ];

      const hineChartPts: ProgressChartSeries['points'] = [];
      secPairs.forEach(sp => {
        const iVal = firstHineEval.sections[sp.key]?.score ?? null;
        const pVal = prevHineEval?.sections[sp.key]?.score ?? null;
        const cVal = currHineEval.sections[sp.key]?.score ?? null;
        if (iVal !== null && cVal !== null) {
          const d = makeDeltaMeta(iVal, pVal, cVal, 'higher-better', ' pts');
          rows.push({
            id: `hine_${String(sp.key)}`,
            domain: 'hine',
            metricLabel: `${sp.label} ${dateRangeLabel}`,
            unit: 'pts',
            initialValue: `${iVal}/${sp.max}`,
            previousValue: pVal !== null ? `${pVal}/${sp.max}` : (prevHineEval ? 'Incompleto' : '—'),
            currentValue: `${cVal}/${sp.max}`,
            ...d
          });
          hineRowsAdded++;
          hineComparableRows++;
          hineChartPts.push({
            label: sp.label.replace('HINE ', '').replace(/ \(\/\d+\)/, ''),
            initialNumeric: iVal,
            previousNumeric: pVal,
            currentNumeric: cVal
          });
        } else if (firstHineEval.sections[sp.key].answeredCount > 0 || currHineEval.sections[sp.key].answeredCount > 0) {
          rows.push({
            id: `hine_${String(sp.key)}`,
            domain: 'hine',
            metricLabel: `${sp.label} ${dateRangeLabel}`,
            unit: 'pts',
            initialValue: iVal !== null ? `${iVal}/${sp.max}` : 'Incompleto',
            previousValue: prevHineEval ? (pVal !== null ? `${pVal}/${sp.max}` : 'Incompleto') : '—',
            currentValue: cVal !== null ? `${cVal}/${sp.max}` : 'Incompleto',
            ...makeDeltaMeta(null, null, null, 'higher-better', ' pts')
          });
          hineRowsAdded++;
        }
      });

      if (hineComparableRows > 0) {
        areaComparisonStatuses.push({
          domainKey: 'hine',
          domainLabel: 'Examen neurológico HINE',
          comparable: true,
          initialDate: firstDateTxt,
          currentDate: currDateTxt,
          detail: `Comparación entre HINE del ${firstDateTxt} y ${currDateTxt}.`
        });
        if (charts.length < 4 && hineChartPts.length > 0) {
          charts.push({
            id: 'chart_hine',
            title: `Evolución Neurológica HINE (${firstDateTxt} vs. ${currDateTxt})`,
            chartType: 'bar',
            unit: 'pts',
            higherIsBetter: true,
            points: hineChartPts,
            parentExplanation:
              'Puntajes más altos en el examen HINE indican maduración neurológica y control postural acorde a su edad.'
          });
        }
      } else {
        areaComparisonStatuses.push({
          domainKey: 'hine',
          domainLabel: 'Examen neurológico HINE',
          comparable: false,
          detail: hineRowsAdded > 0
            ? `Registros HINE incompletos (${firstDateTxt} y ${currDateTxt}); se muestra «Incompleto» en las áreas sin los ítems requeridos.`
            : 'Registros HINE incompletos; no hay puntaje comparable en ambos momentos (Sin datos).'
        });
      }
    } else {
      areaComparisonStatuses.push({
        domainKey: 'hine',
        domainLabel: 'Examen neurológico HINE',
        comparable: false,
        detail: 'Sin datos suficientes en ambos momentos HINE.'
      });
    }
  } else {
    const singleHine = sortedHineAsc[0] || null;
    areaComparisonStatuses.push({
      domainKey: 'hine',
      domainLabel: 'Examen neurológico HINE',
      comparable: false,
      detail: singleHine
        ? `Solo existe 1 registro HINE (${singleHine.evaluationDate ? formatDateDMY(singleHine.evaluationDate) : 'fecha s/r'}); falta reevaluación para comparar (Sin datos).`
        : 'Sin datos'
    });
  }

  // 5. SPM-2 (Comparar SOLO si existen >= 2 evaluaciones SPM-2 fechadas distintas)
  const sortedSpmAsc = [...spmRecords].sort((a, b) => parseDateSortable(a.evaluationDate) - parseDateSortable(b.evaluationDate));
  if (sortedSpmAsc.length >= 2) {
    const firstSpmDisp = resolveClinicalSPMForDisplay({
      ageMonths: ageInfo.totalMonths,
      questionsLookup: getSPMQuestions,
      spmRecords: [sortedSpmAsc[0]]
    });
    const prevSpmDisp =
      sortedSpmAsc.length >= 3
        ? resolveClinicalSPMForDisplay({
            ageMonths: ageInfo.totalMonths,
            questionsLookup: getSPMQuestions,
            spmRecords: [sortedSpmAsc[sortedSpmAsc.length - 2]]
          })
        : null;
    const currSpmDisp = resolveClinicalSPMForDisplay({
      ageMonths: ageInfo.totalMonths,
      questionsLookup: getSPMQuestions,
      spmRecords: [sortedSpmAsc[sortedSpmAsc.length - 1]]
    });

    if (firstSpmDisp.hasData && currSpmDisp.hasData) {
      const spmKeys: Array<'ST' | 'BAL' | 'BOD' | 'TOU' | 'PLA' | 'SOC'> = ['ST', 'BAL', 'BOD', 'TOU', 'PLA', 'SOC'];
      const spmChartPts: ProgressChartSeries['points'] = [];

      spmKeys.forEach(k => {
        const initSc = firstSpmDisp.scales[k];
        const currSc = currSpmDisp.scales[k];
        if (!initSc || typeof initSc.tScore !== 'number' || !currSc || typeof currSc.tScore !== 'number') return;
        const initT = initSc.tScore;
        const prevT = prevSpmDisp?.scales[k]?.tScore ?? null;
        const currT = currSc.tScore;
        const delta = makeDeltaMeta(initT, prevT, currT, 'lower-better', 'T');
        rows.push({
          id: `spm_${k}`,
          domain: 'spm',
          metricLabel: `SPM-2 ${currSc.label}`,
          unit: 'T',
          initialValue: `${initT} T`,
          previousValue: typeof prevT === 'number' ? `${prevT} T` : '—',
          currentValue: `${currT} T (${currSc.range})`,
          ...delta
        });
        spmChartPts.push({
          label: k,
          initialNumeric: initT,
          previousNumeric: typeof prevT === 'number' ? prevT : null,
          currentNumeric: currT
        });
      });

      if (spmChartPts.length > 0) {
        areaComparisonStatuses.push({
          domainKey: 'spm',
          domainLabel: 'Cuestionario SPM / SPM-2',
          comparable: true,
          initialDate: formatDateDMY(sortedSpmAsc[0].evaluationDate),
          currentDate: formatDateDMY(sortedSpmAsc[sortedSpmAsc.length - 1].evaluationDate),
          detail: `Comparación entre SPM-2 del ${formatDateDMY(sortedSpmAsc[0].evaluationDate)} y ${formatDateDMY(sortedSpmAsc[sortedSpmAsc.length - 1].evaluationDate)}.`
        });
        if (charts.length < 4) {
          charts.push({
            id: 'chart_spm',
            title: 'Perfil SPM-2 (Puntaje T): Inicial vs. Actual',
            chartType: 'bar',
            unit: 'T',
            higherIsBetter: false,
            points: spmChartPts,
            parentExplanation:
              'Un puntaje T más bajo (hacia 40–59 T) indica una respuesta más cómoda y regulada en la vida diaria.'
          });
        }
      } else {
        areaComparisonStatuses.push({
          domainKey: 'spm',
          domainLabel: 'Cuestionario SPM / SPM-2',
          comparable: false,
          detail: 'Las escalas SPM registradas no tienen puntajes T completos en ambos momentos (Sin datos).'
        });
      }
    } else {
      areaComparisonStatuses.push({
        domainKey: 'spm',
        domainLabel: 'Cuestionario SPM / SPM-2',
        comparable: false,
        detail: 'Sin datos completos en ambos cuestionarios SPM.'
      });
    }
  } else {
    const hasSingleSpm = sortedSpmAsc.length === 1 || Boolean(effectiveEvaluations?.spmSensoryMeasure?.totalSensoryScore);
    areaComparisonStatuses.push({
      domainKey: 'spm',
      domainLabel: 'Cuestionario SPM / SPM-2',
      comparable: false,
      detail: hasSingleSpm
        ? 'Solo existe 1 cuestionario SPM-2 registrado; falta reevaluación para comparar (Sin datos).'
        : 'Sin datos'
    });
  }

  // Gráfico adicional (máx. 4) desde sesiones reales con áreas evaluadas (solo si existen >= 2 sesiones con outcomes)
  const notesForChart = periodNotes.length >= 2 ? periodNotes : patientNotesAll;
  const notesWithOutcomes = notesForChart.filter(n => n.areaOutcomes && n.areaOutcomes.length > 0);
  if (charts.length < 4 && notesWithOutcomes.length >= 2) {
    const computeImprovementPct = (note: ProgressNote): number | null => {
      const outcomes = note.areaOutcomes || [];
      if (outcomes.length === 0) return null;
      const pts = outcomes.reduce((acc, o) => {
        const r = o.rating || ((o as unknown as { performance?: string }).performance ?? 'Se mantuvo');
        return acc + (r === 'Mejoró' ? 100 : r === 'Se mantuvo' ? 60 : 25);
      }, 0);
      return Math.round(pts / outcomes.length);
    };

    const firstN = notesWithOutcomes[0];
    const prevN = notesWithOutcomes.length >= 3 ? notesWithOutcomes[notesWithOutcomes.length - 2] : null;
    const lastN = notesWithOutcomes[notesWithOutcomes.length - 1];
    charts.push({
      id: 'chart_sessions_trend',
      title: 'Desempeño Registrado en Sesiones: Inicio vs. Actual',
      chartType: 'line',
      unit: '%',
      higherIsBetter: true,
      points: [
        {
          label: 'Desempeño en Sesión',
          initialNumeric: computeImprovementPct(firstN),
          previousNumeric: prevN ? computeImprovementPct(prevN) : null,
          currentNumeric: computeImprovementPct(lastN)
        }
      ].filter(p => p.currentNumeric !== null),
      parentExplanation:
        'Resume cómo respondió activamente durante las actividades trabajadas entre las primeras y últimas sesiones registradas.'
    });
  }

  // --------------------------------------------------------------------------
  // D) CONSTRUCCIÓN DE LAS SECCIONES DE TEXTO DESDE DATOS REALES (SIN INVENTAR)
  // --------------------------------------------------------------------------
  const firstName = patient.firstName || fullName;
  const notesSource = periodNotes.length > 0 ? periodNotes : patientNotesAll;
  const achievedCount = goalAnalyses.filter(g => g.status === 'Logrado').length;
  const progressCount = goalAnalyses.filter(g => g.status === 'En progreso').length;
  const regressionCount = goalAnalyses.filter(g => g.status === 'Retroceso').length;
  const improvedMetrics = rows.filter(r => r.clinicalOutcome === 'mejora');

  // 2. Resumen en 3 a 5 líneas en lenguaje simple
  const summaryLines: string[] = [];
  if (sessionsCompleted === 0 && totalSessionsAllTime === 0) {
    summaryLines.push(
      `Este informe reúne los antecedentes iniciales de ${firstName}${diagnosis !== 'Sin datos' ? ` (${diagnosis})` : ''} como punto de partida.`
    );
    summaryLines.push(
      'Aún no existen notas de sesiones registradas en este período, por lo que no es posible describir avances evolutivos en sesión.'
    );
    summaryLines.push(
      'A medida que se documenten las próximas sesiones y reevaluaciones, se actualizarán los logros y comparaciones.'
    );
  } else {
    summaryLines.push(
      `Durante el período analizado (${periodStartDate !== 'Sin datos' ? formatDateDMY(periodStartDate) : 'Inicio'} al ${formatDateDMY(periodEndDate)}), ${firstName} completó ${sessionsCompleted} sesión(es) registrada(s) con ${attendancePercent}% de asistencia.`
    );
    if (goalAnalyses.length > 0) {
      summaryLines.push(
        `Respecto a los ${goalAnalyses.length} objetivo(s) planteado(s) inicialmente: ${achievedCount} figura(n) logrado(s), ${progressCount} en progreso y ${regressionCount} con retroceso o necesidad de refuerzo.`
      );
    } else {
      summaryLines.push('No se encontraron objetivos iniciales formalizados en la ficha; el seguimiento se basa en lo anotado en cada sesión.');
    }
    if (improvedMetrics.length > 0) {
      summaryLines.push(
        `En las mediciones reevaluadas se observan mejoras en ${improvedMetrics.length} de ${rows.length} parámetro(s) comparado(s) (${improvedMetrics.map(m => m.metricLabel).slice(0, 2).join(', ')}).`
      );
    } else if (sessionPatterns.sustainedProgress.length > 0) {
      summaryLines.push(
        `En el trabajo sesión a sesión destacan avances sostenidos en ${sessionPatterns.sustainedProgress.length} área(s) psicomotriz(ces).`
      );
    } else {
      summaryLines.push(
        'Aún faltan segundas mediciones en las escalas clínicas para comparar cuantitativamente el antes y el después.'
      );
    }
  }

  // 3. Avances y logros (con ejemplos reales tomados de las notas de sesión y por fase)
  const achievementExamples: string[] = [];
  const guidedPhaseConcerns: string[] = [];
  notesSource.forEach(note => {
    const dateDMY = formatDateDMY(note.date || '');
    const guidedEvidence = extractGuidedPhaseEvidenceForReport(note);
    guidedEvidence.phaseHighlights.forEach(ph => {
      achievementExamples.push(`• ${sanitizeGuidedText(ph)}`);
    });
    guidedEvidence.phaseConcerns.forEach(pc => {
      guidedPhaseConcerns.push(`• ${sanitizeGuidedText(pc)}`);
    });

    const improvedOutcomes = (note.areaOutcomes || []).filter(
      o => (o.rating || (o as unknown as { performance?: string }).performance) === 'Mejoró'
    );
    if (improvedOutcomes.length > 0) {
      const desc = improvedOutcomes
        .map(o => `${o.area}${o.observation ? ` (${sanitizeFamilyLanguage(o.observation)})` : ''}`)
        .join('; ');
      achievementExamples.push(`• Sesión ${dateDMY}: mejoría en ${desc}.`);
    } else if (note.notes && note.notes.trim() && guidedEvidence.phaseHighlights.length === 0) {
      const excerpt = sanitizeFamilyLanguage(note.notes.trim());
      achievementExamples.push(`• Sesión ${dateDMY}: ${excerpt.length > 160 ? `${excerpt.slice(0, 157)}...` : excerpt}`);
    }
  });
  improvedMetrics.forEach(m => {
    achievementExamples.push(`• Medición objetiva — ${m.metricLabel}: pasó de ${m.initialValue} a ${m.currentValue} (${m.changeLabel}).`);
  });

  const logrosText =
    achievementExamples.length > 0
      ? Array.from(new Set(achievementExamples)).slice(0, 8).join('\n')
      : 'Sin datos: no se registraron notas de sesión con avances o mediciones comparativas en este período.';

  // 6. Aspectos que requieren más trabajo
  const workNeededItems: string[] = [];
  goalAnalyses
    .filter(g => g.status === 'Retroceso' || g.status === 'Sin cambios' || g.status === 'En progreso')
    .forEach(g => {
      workNeededItems.push(`• [${g.status}] ${g.goalText}: ${g.whatRemains}`);
    });
  sessionPatterns.regressions.forEach(r => workNeededItems.push(`• Retroceso detectado — ${r}`));
  guidedPhaseConcerns.forEach(pc => workNeededItems.push(pc));
  sessionPatterns.stagnations.forEach(s => workNeededItems.push(`• Área sin cambios recientes — ${s}`));
  sessionPatterns.unworkedAreas.forEach(u => workNeededItems.push(`• ${u}`));
  rows
    .filter(r => r.clinicalOutcome === 'retroceso')
    .forEach(r => workNeededItems.push(`• Parámetro con variación desfavorable — ${r.metricLabel} (${r.initialValue} → ${r.currentValue}).`));

  const aspectosPorTrabajarText =
    workNeededItems.length > 0
      ? Array.from(new Set(workNeededItems)).slice(0, 10).join('\n')
      : notesSource.length === 0 && goalAnalyses.length === 0
      ? 'Sin datos: completar primero los objetivos iniciales y las notas de evolución para identificar prioridades.'
      : 'Los indicadores evaluados se han mantenido estables o en avance según los registros actuales.';

  // 7. Nuevos objetivos y ajustes al plan derivados de lo observado
  const nextGoalsList: string[] = [];
  const planAdjustmentsList: string[] = [];

  goalAnalyses.forEach(g => {
    if (g.status === 'Logrado') {
      nextGoalsList.push(`• Progresar desde "${g.goalText}" hacia tareas funcionales de mayor autonomía o coordinación dual.`);
    } else if (g.status === 'Retroceso') {
      nextGoalsList.push(`• Retomar y estabilizar "${g.goalText}" con pasos más simples y apoyo cercano.`);
      planAdjustmentsList.push(`Ajuste para "${g.goalText}": reducir temporalmente complejidad/carga y retomar base postural.`);
    } else if (g.status === 'Sin cambios') {
      nextGoalsList.push(`• Renovar estrategia para "${g.goalText}" mediante actividades lúdicas variadas.`);
      planAdjustmentsList.push(`Ajuste para "${g.goalText}": cambiar modalidad de juego y reforzar práctica guiada en el hogar.`);
    } else if (g.status === 'En progreso') {
      nextGoalsList.push(`• Consolidar "${g.goalText}" disminuyendo apoyos progresivamente.`);
    } else {
      nextGoalsList.push(`• Iniciar registro sistemático de "${g.goalText}" en las próximas sesiones.`);
    }
  });

  if (sessionPatterns.unworkedAreas.length > 0) {
    planAdjustmentsList.push(`Incorporar trabajo explícito en áreas pendientes detectadas: ${sessionPatterns.unworkedAreas.slice(0, 2).join(' ')}`);
  }
  const missingComparisonAreas = areaComparisonStatuses.filter(a => !a.comparable && a.detail !== 'Sin datos');
  if (missingComparisonAreas.length > 0) {
    planAdjustmentsList.push(
      `Programar reevaluación objetiva pendiente en: ${missingComparisonAreas.map(m => m.domainLabel).join(', ')}.`
    );
  }
  const latestGuidedSuggestionNote = [...notesSource]
    .reverse()
    .find(n => n.guidedSession?.closing?.nextSessionSuggestion?.trim());
  if (latestGuidedSuggestionNote?.guidedSession?.closing?.nextSessionSuggestion) {
    planAdjustmentsList.push(
      `Sugerencia clínica registrada en nota guiada (${formatDateDMY(latestGuidedSuggestionNote.date || '')}): ${sanitizeFamilyLanguage(
        latestGuidedSuggestionNote.guidedSession.closing.nextSessionSuggestion.trim()
      )}`
    );
  }
  if (effectiveEvaluations?.treatmentPlan) {
    planAdjustmentsList.push(`Plan base vigente registrado: ${sanitizeFamilyLanguage(effectiveEvaluations.treatmentPlan)}`);
  }

  const objetivosProximoPeriodoText =
    nextGoalsList.length > 0
      ? nextGoalsList.slice(0, 6).join('\n')
      : 'Sin datos iniciales suficientes para formular nuevos objetivos; registrar objetivos terapéuticos en la ficha de evaluación.';

  const ajustesAlPlanText =
    planAdjustmentsList.length > 0
      ? planAdjustmentsList.join('\n')
      : 'Sin datos de ajustes específicos registrados; mantener seguimiento según frecuencia acordada.';

  // 8. Recomendaciones para el hogar
  const homeRecParts: string[] = [];
  if (effectiveEvaluations?.homeRecommendations?.trim()) {
    homeRecParts.push(sanitizeFamilyLanguage(effectiveEvaluations.homeRecommendations.trim()));
  } else if (effectiveEvaluations?.homeAndSchoolRecommendations?.trim()) {
    homeRecParts.push(sanitizeFamilyLanguage(effectiveEvaluations.homeAndSchoolRecommendations.trim()));
  }
  const latestClosingObs = [...notesSource].reverse().find(n => n.sessionObservations?.trim())?.sessionObservations;
  if (latestClosingObs) {
    homeRecParts.push(`Indicación de última sesión: ${sanitizeFamilyLanguage(latestClosingObs.trim())}`);
  }
  const recomendacionesHogarText =
    homeRecParts.length > 0
      ? homeRecParts.join('\n\n')
      : 'Sin datos de recomendaciones para el hogar registradas en la ficha o notas de sesión.';

  return {
    id: `progrep_${patient.id}_${Date.now()}`,
    patientId: patient.id,
    patientName: fullName,
    patientRut: patient.rut || '',
    patientBirthDate: patient.birthDate,
    medicalRecordNumber: patient.medicalRecordNumber,
    diagnosis,
    createdDate: todayISO,
    periodStartDate,
    periodEndDate,
    previousReportId: latestPrevReport?.id,
    previousReportDate: latestPrevReport?.createdDate,
    initialEvaluationDate: initialEvalDateRaw || undefined,
    initialInterventionPlan: effectiveEvaluations?.treatmentPlan
      ? sanitizeFamilyLanguage(effectiveEvaluations.treatmentPlan)
      : undefined,
    sessionsCompleted,
    totalSessionsAllTime,
    scheduledTargetSessions: interval,
    attendancePercent,
    configuredIntervalSessions: interval,
    goalAnalyses,
    sessionPatterns,
    areaComparisonStatuses,
    tables: rows,
    charts: charts.slice(0, 4),
    narrative: {
      resumenGeneral: sanitizeFamilyLanguage(summaryLines.join(' ')),
      logros: sanitizeFamilyLanguage(logrosText),
      aspectosPorTrabajar: sanitizeFamilyLanguage(aspectosPorTrabajarText),
      objetivosProximoPeriodo: sanitizeFamilyLanguage(objetivosProximoPeriodoText),
      ajustesAlPlan: sanitizeFamilyLanguage(ajustesAlPlanText),
      recomendacionesHogar: sanitizeFamilyLanguage(recomendacionesHogarText)
    },
    professionalName: clinicianName,
    professionalSpecialty: clinicianSpecialty,
    professionalRegistry: clinicianRegistry,
    institution
  };
}

export function formatProgressReportWhatsApp(report: ProgressReportRecord): string {
  const improvedCount = report.tables.filter(t => t.clinicalOutcome === 'mejora').length;
  const goalsSummary = (report.goalAnalyses || [])
    .slice(0, 5)
    .map(g => `• [${g.status}] ${g.goalText}`)
    .join('\n');

  const lines = [
    `*INFORME DE PROGRESO KINÉSICO — ${report.institution || 'CENTRO CLÍNICO KINESFERA'}*`,
    `Usuario/a: *${report.patientName}*`,
    `Diagnóstico: ${report.diagnosis || 'Sin datos'}`,
    `Período: ${report.periodStartDate && report.periodStartDate !== 'Sin datos' ? formatDateDMY(report.periodStartDate) : 'Sin datos'} al ${formatDateDMY(report.periodEndDate || report.createdDate)}`,
    `Sesiones registradas en período: *${report.sessionsCompleted}* · Asistencia: *${report.attendancePercent}%*`,
    ``,
    ...(report.narrative.resumenGeneral
      ? [`*Resumen General:*`, sanitizeFamilyLanguage(report.narrative.resumenGeneral), ``]
      : []),
    `*Avances y Logros:*`,
    sanitizeFamilyLanguage(report.narrative.logros),
    ...(goalsSummary ? [``, `*Cumplimiento de Objetivos:*`, goalsSummary] : []),
    ``,
    `*Aspectos que Requieren Más Trabajo:*`,
    sanitizeFamilyLanguage(report.narrative.aspectosPorTrabajar),
    ``,
    `*Nuevos Objetivos y Ajustes al Plan:*`,
    sanitizeFamilyLanguage(report.narrative.objetivosProximoPeriodo),
    ...(report.narrative.ajustesAlPlan ? [sanitizeFamilyLanguage(report.narrative.ajustesAlPlan)] : []),
    ...(report.narrative.recomendacionesHogar
      ? [``, `*Recomendaciones para el Hogar:*`, sanitizeFamilyLanguage(report.narrative.recomendacionesHogar)]
      : []),
    ...(improvedCount > 0 && report.tables.length > 0
      ? [``, `Comparación antes/después: ${improvedCount} de ${report.tables.length} mediciones registradas muestran mejoría.`]
      : []),
    ``,
    `Atentamente,`,
    `${report.professionalName} · ${report.institution || 'Centro Clínico Kinesfera'}`
  ];

  return sanitizeFamilyLanguage(lines.join('\n'));
}

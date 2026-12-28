import {
  ClinicalEvaluations,
  ComprehensiveReport,
  GoalAchievementStatus,
  GoalAreaCategory,
  HammersmithHINE,
  HineEvaluationRecord,
  MeasurableGoalRecord,
  ProgressNote
} from '../types';
import {
  HINE_SECTIONS,
  HineSectionKey,
  ResolvedHineRecord,
  evaluateHINE,
  getHineItemNumericScore,
  resolveHineEvaluations
} from './hineHelper';
import { collectSelectableObjectivesForPatient, sanitizeGuidedText } from './guidedSessionHelper';
import { parseDateSortable } from './progressReportHelper';
import { formatDateDMY } from './ageHelper';

export const GOAL_AREA_OPTIONS: GoalAreaCategory[] = [
  'Tono muscular',
  'Movimiento',
  'Simetría',
  'Control cefálico',
  'Postura',
  'Reflejos y reacciones',
  'Pares craneales',
  'Seguimiento de instrucciones',
  'Juego y representación',
  'Comunicación',
  'Equilibrio y espacio-tiempo',
  'Otro'
];

export const HINE_MOTOR_MILESTONE_OPTIONS: Array<{ key: keyof HammersmithHINE; label: string }> = [
  { key: 'motorHeadControl', label: 'Control cefálico' },
  { key: 'motorSitting', label: 'Sedestación (sentado)' },
  { key: 'motorVoluntaryGrasp', label: 'Prensión voluntaria' },
  { key: 'motorSupineKicking', label: 'Pataleo en supino' },
  { key: 'motorRolling', label: 'Giro / rolado' },
  { key: 'motorCrawling', label: 'Gateo / arrastre' },
  { key: 'motorStanding', label: 'Bipedestación (de pie)' },
  { key: 'motorWalking', label: 'Marcha' }
];

export const ALL_GOAL_STATUS_OPTIONS: GoalAchievementStatus[] = [
  'Logrado',
  'En progreso',
  'Sin cambios',
  'Retroceso',
  'Sin datos suficientes'
];

export interface GoalTimelineEvidence {
  date: string;
  sortableTs: number;
  source: 'Nota de progreso' | 'Evaluación HINE' | 'Hito motor HINE' | 'Registro manual';
  snippet: string;
  numericValue?: number | null;
  maxValue?: number | null;
  rating?: 'Mejoró' | 'Se mantuvo' | 'Retrocedió' | null;
}

export interface HineLinkedComparisonRow {
  id: string;
  kind: 'section' | 'item' | 'milestone';
  label: string;
  maxScore: number | null;
  initialDate?: string;
  previousDate?: string;
  currentDate?: string;
  initialDisplay: string;
  previousDisplay: string;
  currentDisplay: string;
  initialNumeric: number | null;
  previousNumeric: number | null;
  currentNumeric: number | null;
  changeLabel: string;
  trend: 'up' | 'down' | 'equal' | 'missing';
}

export interface EvaluatedMeasurableGoal {
  goal: MeasurableGoalRecord;
  autoStatus: GoalAchievementStatus;
  effectiveStatus: GoalAchievementStatus;
  isOverridden: boolean;
  timeline: GoalTimelineEvidence[];
  hineRows: HineLinkedComparisonRow[];
  hineSeries: Array<{
    date: string;
    label: string;
    value: number | null;
    maxScore: number | null;
  }>;
  lastEvidenceDate?: string;
  lastEvidenceText: string;
}

function normalizeForMatch(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOPWORDS = new Set([
  'para', 'como', 'desde', 'hasta', 'sobre', 'entre', 'mediante', 'traves',
  'lograr', 'mejorar', 'favorecer', 'fortalecer', 'potenciar', 'mantener',
  'desarrollar', 'consolidar', 'aumentar', 'disminuir', 'promover', 'trabajar',
  'nino', 'nina', 'bebe', 'usuario', 'paciente', 'sesion', 'sesiones', 'corto', 'largo', 'plazo'
]);

function extractKeywords(text: string): string[] {
  return Array.from(
    new Set(
      normalizeForMatch(text)
        .split(' ')
        .filter(w => w.length >= 4 && !STOPWORDS.has(w))
    )
  );
}

/**
 * Sugiere un área y posibles vínculos HINE para un objetivo del informe inicial, sin modificar el informe guardado.
 */
export function inferGoalAreaAndLinks(text: string, hasHine: boolean): {
  area: GoalAreaCategory;
  trackingIndicatorType: MeasurableGoalRecord['trackingIndicatorType'];
  linkedHineSectionKeys: string[];
  linkedHineItemKeys: string[];
  linkedMilestoneKey?: string;
  linkedPsychomotorArea?: string;
} {
  const norm = normalizeForMatch(text);
  const sectionKeys: string[] = [];
  const itemKeys: string[] = [];
  let milestoneKey: string | undefined;
  let area: GoalAreaCategory = 'Otro';
  let linkedPsychomotorArea: string | undefined;

  if (/cefal|cabeza|pull.?to.?sit/.test(norm)) {
    area = 'Control cefálico';
    if (hasHine) {
      sectionKeys.push('tone', 'posture');
      itemKeys.push('pullToSit', 'headPosture');
      milestoneKey = 'motorHeadControl';
    }
  } else if (/simetr|asimetri|torticolis|plagiocef|inclinac/.test(norm)) {
    area = 'Simetría';
    if (hasHine) {
      sectionKeys.push('posture', 'reflexesAndReactions');
      itemKeys.push('headPosture', 'lateralTilting', 'legPosture');
    }
  } else if (/tono|bufanda|poplite|aductor|tobillo|dorsiflex|espastic|hipoton/.test(norm)) {
    area = 'Tono muscular';
    if (hasHine) {
      sectionKeys.push('tone');
    }
    linkedPsychomotorArea = 'Postura y tono';
  } else if (/postur|tronco|sedent|sentad/.test(norm)) {
    area = 'Postura';
    if (hasHine) {
      sectionKeys.push('posture');
      itemKeys.push('trunkPosture');
      milestoneKey = 'motorSitting';
    }
    linkedPsychomotorArea = 'Postura y tono';
  } else if (/movimient|patale|marcha|gateo|rolad|girar|biped/.test(norm)) {
    area = 'Movimiento';
    if (hasHine) {
      sectionKeys.push('movements');
      if (/gateo/.test(norm)) milestoneKey = 'motorCrawling';
      else if (/rolad|girar/.test(norm)) milestoneKey = 'motorRolling';
      else if (/marcha/.test(norm)) milestoneKey = 'motorWalking';
      else if (/biped|pie/.test(norm)) milestoneKey = 'motorStanding';
    }
    linkedPsychomotorArea = 'Movimiento';
  } else if (/reflej|paracaid|reaccion/.test(norm)) {
    area = 'Reflejos y reacciones';
    if (hasHine) sectionKeys.push('reflexesAndReactions');
  } else if (/instruccion|consigna|orden/.test(norm)) {
    area = 'Seguimiento de instrucciones';
    linkedPsychomotorArea = 'Seguimiento de instrucciones';
  } else if (/comunic|lenguaj|gesto|habla|palabra/.test(norm)) {
    area = 'Comunicación';
    linkedPsychomotorArea = 'Lenguaje y comunicación';
  } else if (/juego|representa|simbolic|dibuj|plastilin/.test(norm)) {
    area = 'Juego y representación';
    linkedPsychomotorArea = 'Relación con objetos';
  } else if (/equilibr|espaci|tiemp|ritm|coordinac|praxia/.test(norm)) {
    area = 'Equilibrio y espacio-tiempo';
    linkedPsychomotorArea = 'Espacio y tiempo';
  }

  let trackingIndicatorType: MeasurableGoalRecord['trackingIndicatorType'] = 'progress_note';
  if (hasHine && itemKeys.length > 0) trackingIndicatorType = 'hine_item';
  else if (hasHine && sectionKeys.length > 0) trackingIndicatorType = 'hine_section';
  else if (hasHine && milestoneKey) trackingIndicatorType = 'motor_milestone';
  else if (linkedPsychomotorArea) trackingIndicatorType = 'psychomotor_area';

  return {
    area,
    trackingIndicatorType,
    linkedHineSectionKeys: sectionKeys,
    linkedHineItemKeys: itemKeys,
    linkedMilestoneKey: milestoneKey,
    linkedPsychomotorArea
  };
}

/**
 * Construye propuestas (sin guardar) de objetivos medibles a partir del informe inicial existente.
 */
export function buildSuggestedGoalsFromInitialReport(params: {
  patientId: string;
  userId: string;
  evaluations?: ClinicalEvaluations;
  comprehensiveReports?: ComprehensiveReport[];
  existingGoals: MeasurableGoalRecord[];
  hasHine: boolean;
}): MeasurableGoalRecord[] {
  const existingNorm = new Set(params.existingGoals.map(g => normalizeForMatch(g.text)));
  const rawObjectives = collectSelectableObjectivesForPatient({
    evaluations: params.evaluations,
    comprehensiveReports: params.comprehensiveReports,
    patientId: params.patientId
  });
  const nowIso = new Date().toISOString();
  const todayYmd = nowIso.slice(0, 10);

  return rawObjectives
    .filter(text => !existingNorm.has(normalizeForMatch(text)))
    .map((text, idx) => {
      const inferred = inferGoalAreaAndLinks(text, params.hasHine);
      return {
        id: `goal_${params.patientId}_${Date.now()}_${idx}`,
        userId: params.userId,
        patientId: params.patientId,
        text: sanitizeGuidedText(text),
        area: inferred.area,
        trackingIndicatorType: inferred.trackingIndicatorType,
        linkedHineSectionKeys: inferred.linkedHineSectionKeys,
        linkedHineItemKeys: inferred.linkedHineItemKeys,
        linkedMilestoneKey: inferred.linkedMilestoneKey,
        linkedPsychomotorArea: inferred.linkedPsychomotorArea,
        source: 'informe_inicial',
        statusOverride: null,
        active: true,
        createdDate: todayYmd,
        createdAt: nowIso,
        updatedAt: nowIso
      };
    });
}

function getHineItemLabel(itemKey: string): string {
  for (const sec of HINE_SECTIONS) {
    const found = sec.items.find(i => i.key === itemKey);
    if (found) return found.label;
  }
  return itemKey;
}

function getHineSectionDef(sectionKey: string) {
  return HINE_SECTIONS.find(s => s.key === sectionKey);
}

function formatChange(
  initVal: number | null,
  currVal: number | null
): { label: string; trend: 'up' | 'down' | 'equal' | 'missing' } {
  if (initVal === null || currVal === null) {
    return { label: 'Sin datos para comparar', trend: 'missing' };
  }
  const diff = Number((currVal - initVal).toFixed(1));
  if (diff > 0) return { label: `+${diff}`, trend: 'up' };
  if (diff < 0) return { label: `${diff}`, trend: 'down' };
  return { label: '0 (sin cambios)', trend: 'equal' };
}

function pickInitialPreviousCurrent(chronologicalRecords: ResolvedHineRecord[]): {
  initial?: ResolvedHineRecord;
  previous?: ResolvedHineRecord;
  current?: ResolvedHineRecord;
} {
  if (chronologicalRecords.length === 0) return {};
  if (chronologicalRecords.length === 1) {
    return { initial: chronologicalRecords[0], current: chronologicalRecords[0] };
  }
  if (chronologicalRecords.length === 2) {
    return {
      initial: chronologicalRecords[0],
      previous: chronologicalRecords[0],
      current: chronologicalRecords[1]
    };
  }
  return {
    initial: chronologicalRecords[0],
    previous: chronologicalRecords[chronologicalRecords.length - 2],
    current: chronologicalRecords[chronologicalRecords.length - 1]
  };
}

/**
 * Evalúa un objetivo medible combinando sus vínculos HINE (si existen) y las notas de progreso.
 * Nunca inventa puntajes ni criterios clínicos externos; los ítems vacíos se muestran como "Sin registrar".
 */
export function evaluateMeasurableGoal(params: {
  goal: MeasurableGoalRecord;
  patientNotes: ProgressNote[];
  hineHistory?: HineEvaluationRecord[];
  embeddedHineExam?: HammersmithHINE;
  fallbackEvalDate?: string;
}): EvaluatedMeasurableGoal {
  const { goal } = params;
  const resolvedHineDesc = resolveHineEvaluations(
    params.hineHistory || [],
    params.embeddedHineExam,
    params.fallbackEvalDate
  );
  // Sort ascending (oldest = Inicial, newest = Actual)
  const resolvedHineAsc = [...resolvedHineDesc].sort((a, b) =>
    (a.evaluationDate || '').localeCompare(b.evaluationDate || '')
  );
  const { initial: initRec, previous: prevRec, current: currRec } = pickInitialPreviousCurrent(resolvedHineAsc);

  const hineRows: HineLinkedComparisonRow[] = [];
  const timeline: GoalTimelineEvidence[] = [];

  const linkedSections = goal.linkedHineSectionKeys || [];
  const linkedItems = goal.linkedHineItemKeys || [];

  // 1. Linked HINE sections (solo puntajes registrados; sin inventar interpretaciones)
  for (const secKey of linkedSections) {
    const secDef = getHineSectionDef(secKey);
    if (!secDef) continue;

    const getSecVal = (rec?: ResolvedHineRecord): { num: number | null; display: string } => {
      if (!rec) return { num: null, display: 'Sin registrar' };
      const sum = evaluateHINE(rec.hine).sections[secKey as HineSectionKey];
      if (!sum || sum.answeredCount === 0) return { num: null, display: 'Sin registrar' };
      if (!sum.isComplete) {
        return {
          num: null,
          display: `Incompleto (${sum.answeredCount}/${sum.totalItems})`
        };
      }
      return { num: sum.score, display: `${sum.score}/${sum.maxScore}` };
    };

    const vInit = getSecVal(initRec);
    const vPrev = prevRec ? getSecVal(prevRec) : { num: null, display: 'Sin registrar' };
    const vCurr = getSecVal(currRec);
    const delta = formatChange(vInit.num, vCurr.num);

    hineRows.push({
      id: `sec_${secKey}`,
      kind: 'section',
      label: `Sección HINE: ${secDef.title}`,
      maxScore: secDef.maxScore,
      initialDate: initRec?.evaluationDate,
      previousDate: prevRec?.evaluationDate,
      currentDate: currRec?.evaluationDate,
      initialDisplay: vInit.display,
      previousDisplay: prevRec ? vPrev.display : '—',
      currentDisplay: vCurr.display,
      initialNumeric: vInit.num,
      previousNumeric: vPrev.num,
      currentNumeric: vCurr.num,
      changeLabel: delta.label,
      trend: delta.trend
    });

    resolvedHineAsc.forEach(rec => {
      const s = evaluateHINE(rec.hine).sections[secKey as HineSectionKey];
      if (s && s.answeredCount > 0) {
        timeline.push({
          date: rec.evaluationDate || 'Sin fecha',
          sortableTs: parseDateSortable(rec.evaluationDate),
          source: 'Evaluación HINE',
          snippet: s.isComplete
            ? `${secDef.shortTitle}: ${s.score}/${s.maxScore}`
            : `${secDef.shortTitle}: Incompleto (${s.answeredCount}/${s.totalItems} ítems registrados)`,
          numericValue: s.isComplete ? s.score : null,
          maxValue: s.maxScore
        });
      }
    });
  }

  // 2. Linked HINE individual items
  for (const itemKey of linkedItems) {
    const label = getHineItemLabel(itemKey);
    const getItemVal = (rec?: ResolvedHineRecord): { num: number | null; display: string } => {
      if (!rec) return { num: null, display: 'Sin registrar' };
      const val = getHineItemNumericScore(rec.hine, itemKey as keyof HammersmithHINE);
      if (val === undefined) return { num: null, display: 'Sin registrar' };
      return { num: val, display: `${val}/3` };
    };

    const vInit = getItemVal(initRec);
    const vPrev = prevRec ? getItemVal(prevRec) : { num: null, display: 'Sin registrar' };
    const vCurr = getItemVal(currRec);
    const delta = formatChange(vInit.num, vCurr.num);

    hineRows.push({
      id: `item_${itemKey}`,
      kind: 'item',
      label: `Ítem HINE: ${label}`,
      maxScore: 3,
      initialDate: initRec?.evaluationDate,
      previousDate: prevRec?.evaluationDate,
      currentDate: currRec?.evaluationDate,
      initialDisplay: vInit.display,
      previousDisplay: prevRec ? vPrev.display : '—',
      currentDisplay: vCurr.display,
      initialNumeric: vInit.num,
      previousNumeric: vPrev.num,
      currentNumeric: vCurr.num,
      changeLabel: delta.label,
      trend: delta.trend
    });

    resolvedHineAsc.forEach(rec => {
      const val = getHineItemNumericScore(rec.hine, itemKey as keyof HammersmithHINE);
      if (val !== undefined) {
        timeline.push({
          date: rec.evaluationDate || 'Sin fecha',
          sortableTs: parseDateSortable(rec.evaluationDate),
          source: 'Evaluación HINE',
          snippet: `${label}: ${val}/3`,
          numericValue: val,
          maxValue: 3
        });
      }
    });
  }

  // 3. Linked HINE motor milestone (text)
  if (goal.linkedMilestoneKey) {
    const mDef = HINE_MOTOR_MILESTONE_OPTIONS.find(m => m.key === goal.linkedMilestoneKey);
    const getMile = (rec?: ResolvedHineRecord): string => {
      if (!rec) return 'Sin registrar';
      const val = rec.hine[goal.linkedMilestoneKey as keyof HammersmithHINE];
      const str = typeof val === 'string' ? val.trim() : '';
      return str || 'Sin registrar';
    };
    const mInit = getMile(initRec);
    const mPrev = prevRec ? getMile(prevRec) : '—';
    const mCurr = getMile(currRec);
    if (mInit !== 'Sin registrar' || mCurr !== 'Sin registrar') {
      hineRows.push({
        id: `mile_${goal.linkedMilestoneKey}`,
        kind: 'milestone',
        label: `Hito motor: ${mDef?.label || goal.linkedMilestoneKey}`,
        maxScore: null,
        initialDate: initRec?.evaluationDate,
        previousDate: prevRec?.evaluationDate,
        currentDate: currRec?.evaluationDate,
        initialDisplay: mInit,
        previousDisplay: mPrev,
        currentDisplay: mCurr,
        initialNumeric: null,
        previousNumeric: null,
        currentNumeric: null,
        changeLabel: mInit === mCurr ? 'Sin cambios' : 'Registrado cambio',
        trend: mInit === mCurr ? 'equal' : 'missing'
      });
    }
    resolvedHineAsc.forEach(rec => {
      const txt = getMile(rec);
      if (txt !== 'Sin registrar') {
        timeline.push({
          date: rec.evaluationDate || 'Sin fecha',
          sortableTs: parseDateSortable(rec.evaluationDate),
          source: 'Hito motor HINE',
          snippet: `${mDef?.label || goal.linkedMilestoneKey}: ${txt}`
        });
      }
    });
  }

  // Build simple longitudinal HINE chart series (prefer first linked item/section with numeric data)
  const chartTargetRow = hineRows.find(r => r.maxScore !== null && r.initialNumeric !== null);
  const hineSeries: EvaluatedMeasurableGoal['hineSeries'] = [];
  if (chartTargetRow && resolvedHineAsc.length > 0) {
    resolvedHineAsc.forEach(rec => {
      let val: number | null = null;
      if (chartTargetRow.kind === 'section') {
        const sKey = chartTargetRow.id.replace('sec_', '') as HineSectionKey;
        const s = evaluateHINE(rec.hine).sections[sKey];
        val = s?.isComplete ? s.score : null;
      } else if (chartTargetRow.kind === 'item') {
        const iKey = chartTargetRow.id.replace('item_', '') as keyof HammersmithHINE;
        const v = getHineItemNumericScore(rec.hine, iKey);
        val = v === undefined ? null : v;
      }
      hineSeries.push({
        date: rec.evaluationDate || 'Sin fecha',
        label: rec.evaluationDate ? formatDateDMY(rec.evaluationDate) : 'Sin fecha',
        value: val,
        maxScore: chartTargetRow.maxScore
      });
    });
  }

  // 4. Match Progress Notes
  const goalNorm = normalizeForMatch(goal.text);
  const keywords = extractKeywords(goal.text);
  const areaNorm = normalizeForMatch(goal.linkedPsychomotorArea || goal.area);
  const sortedNotesAsc = [...params.patientNotes].sort(
    (a, b) => parseDateSortable(a.date) - parseDateSortable(b.date)
  );

  const noteRatings: Array<'Mejoró' | 'Se mantuvo' | 'Retrocedió'> = [];
  let positiveNotesCount = 0;
  let regressionNotesCount = 0;
  let metGoalCount = 0;

  for (const note of sortedNotesAsc) {
    const workedMatch = (note.workedGoals || []).some(g => {
      const gn = normalizeForMatch(g);
      return gn === goalNorm || gn.includes(goalNorm) || goalNorm.includes(gn) || (
        keywords.length >= 2 && keywords.filter(k => gn.includes(k)).length >= Math.min(2, keywords.length)
      );
    });

    const noteTextNorm = normalizeForMatch(
      [
        note.notes,
        note.sessionObservations,
        note.guidedSession?.closing?.highlightedAchievements,
        note.guidedSession?.closing?.difficulties
      ]
        .filter(Boolean)
        .join(' ')
    );
    const keywordMatches = keywords.filter(k => noteTextNorm.includes(k));
    const textMatch = keywords.length > 0 && keywordMatches.length >= Math.min(2, keywords.length);

    const matchingOutcome = (note.areaOutcomes || []).find(o => {
      const on = normalizeForMatch(o.area);
      return areaNorm.length >= 4 && (on.includes(areaNorm) || areaNorm.includes(on));
    });

    if (workedMatch || textMatch || (goal.trackingIndicatorType === 'psychomotor_area' && matchingOutcome)) {
      const rating = matchingOutcome?.rating || null;
      if (rating) noteRatings.push(rating);

      // Check guided metSessionGoals ('Mejoró' | 'Se mantuvo' | 'Retrocedió')
      const guidedMet = note.guidedSession?.phase2Play?.metSessionGoals;
      if (workedMatch && guidedMet === 'Mejoró') metGoalCount += 1;
      if (workedMatch && guidedMet === 'Retrocedió') regressionNotesCount += 1;

      const rawSnippet = sanitizeGuidedText(
        note.guidedSession?.closing?.highlightedAchievements ||
          note.sessionObservations ||
          note.notes ||
          ''
      );
      const briefSnippet =
        rawSnippet.length > 130 ? `${rawSnippet.slice(0, 127).trim()}...` : rawSnippet;

      const prefix = rating ? `[${rating}] ` : workedMatch ? '[Trabajado] ' : '';
      timeline.push({
        date: note.date || 'Sin fecha',
        sortableTs: parseDateSortable(note.date),
        source: 'Nota de progreso',
        snippet: `${prefix}${briefSnippet || 'Registrado en sesión.'}`,
        rating
      });

      if (rating === 'Mejoró' || /logr[oó]|avance|mejor[oó]|autonom/i.test(noteTextNorm)) {
        positiveNotesCount += 1;
      } else if (rating === 'Retrocedió' || /retroced|dificultad mayor|perd[ií]o/i.test(noteTextNorm)) {
        regressionNotesCount += 1;
      }
    }
  }

  // Sort timeline descending (latest first)
  timeline.sort((a, b) => b.sortableTs - a.sortableTs);

  // 5. Compute automatic status strictly from registered data
  let autoStatus: GoalAchievementStatus = 'Sin datos suficientes';

  const numericHineRows = hineRows.filter(r => r.initialNumeric !== null && r.currentNumeric !== null);
  const hineAllMax =
    numericHineRows.length > 0 &&
    numericHineRows.every(r => r.maxScore !== null && r.currentNumeric === r.maxScore);
  const hineHasUp = numericHineRows.some(r => r.trend === 'up');
  const hineHasDown = numericHineRows.some(r => r.trend === 'down');
  const hineHasMultipleDates = resolvedHineAsc.length >= 2;

  const latestRating = noteRatings[noteRatings.length - 1];
  const prevRating = noteRatings.length >= 2 ? noteRatings[noteRatings.length - 2] : undefined;

  if (timeline.length === 0) {
    autoStatus = 'Sin datos suficientes';
  } else if (hineHasDown && !hineHasUp) {
    autoStatus = 'Retroceso';
  } else if (latestRating === 'Retrocedió') {
    autoStatus = 'Retroceso';
  } else if (hineAllMax && (hineHasUp || positiveNotesCount > 0)) {
    autoStatus = 'Logrado';
  } else if (metGoalCount >= 2) {
    autoStatus = 'Logrado';
  } else if (hineHasMultipleDates && hineHasUp) {
    autoStatus = 'En progreso';
  } else if (latestRating === 'Mejoró' || (positiveNotesCount > 0 && regressionNotesCount === 0)) {
    autoStatus = 'En progreso';
  } else if (
    (hineHasMultipleDates && numericHineRows.length > 0 && numericHineRows.every(r => r.trend === 'equal')) ||
    (noteRatings.length >= 2 && latestRating === 'Se mantuvo' && prevRating === 'Se mantuvo') ||
    (noteRatings.length >= 1 && latestRating === 'Se mantuvo')
  ) {
    autoStatus = 'Sin cambios';
  } else if (timeline.length >= 1) {
    autoStatus = 'En progreso';
  }

  const isOverridden = Boolean(goal.statusOverride);
  const effectiveStatus = goal.statusOverride || autoStatus;
  const lastEv = timeline[0];

  return {
    goal,
    autoStatus,
    effectiveStatus,
    isOverridden,
    timeline,
    hineRows,
    hineSeries,
    lastEvidenceDate: lastEv?.date,
    lastEvidenceText: lastEv
      ? `${lastEv.date ? formatDateDMY(lastEv.date) : 'Sin fecha'} · ${lastEv.snippet}`
      : 'Sin evidencia registrada todavía.'
  };
}

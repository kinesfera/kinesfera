import {
  SPM_NORMATIVE_FORMS,
  SPMNormFormKey,
  SPMNormFormSpec,
  SPMNormScaleKey
} from '../data/spmNormativeTables';
import {
  SensoryProcessingMeasureSPM2,
  SPMAgeCategory,
  SPMEvaluationRecord,
  SPMScaleScore
} from '../types';
import { SPMQuestion } from '../data/spmQuestionnaires';

export type AnySPMAgeCategory =
  | SPMAgeCategory
  | 'bebes_4_9'
  | '10_a_30_meses'
  | '2_a_5_anos'
  | 'mayor_5_anos';

export type SPMRangeLabel =
  | 'Típico (40-59)'
  | 'Dificultades Moderadas (60-69)'
  | 'Dificultades Severas (≥ 70)';

export type SPMLegacyRangeLabel =
  | 'Típico (40-59)'
  | 'Dificultades Moderadas (60-69)'
  | 'Disfunción Severa (70-80)';

export interface ScoredScaleDetail {
  scale: SPMNormScaleKey;
  raw: number | null;
  tScore: number | null;
  range: SPMRangeLabel | null;
  interpretation: string;
  answeredCount: number;
  expectedCount: number;
  unansweredCount: number;
  isComplete: boolean;
  hasStandaloneTScore: boolean;
}

export interface ScoredSPMResult {
  formKey: SPMNormFormKey;
  formSpec: SPMNormFormSpec;
  answeredTotal: number;
  totalQuestions: number;
  unansweredTotal: number;
  isTotalComplete: boolean;
  scales: Record<SPMNormScaleKey, ScoredScaleDetail>;
}

export function isSchoolContext(context?: string): boolean {
  if (!context) return false;
  const norm = context.toLowerCase();
  return norm.includes('escuela') || norm.includes('aula') || norm.includes('jardin') || norm.includes('jardín');
}

/**
 * Resuelve la tabla normativa WPS exacta según categoría de edad, edad exacta en meses y contexto (Hogar vs Aula).
 */
export function resolveSPMNormKey(
  ageCategory?: AnySPMAgeCategory,
  ageMonths: number = 60,
  formContextOrType?: string
): SPMNormFormKey {
  const school = isSchoolContext(formContextOrType);

  if (ageCategory === 'bebes_4_9') {
    return ageMonths >= 7 ? 'bebes_7_9' : 'bebes_4_6';
  }
  if (ageCategory === 'toddler_10_30' || ageCategory === '10_a_30_meses') {
    return ageMonths >= 21 ? 'toddler_21_30' : 'toddler_10_20';
  }
  if (ageCategory === 'preescolar_2_5' || ageCategory === '2_a_5_anos') {
    const isAge2 = ageMonths < 36;
    if (school) {
      return isAge2 ? 'preescolar_escuela_2' : 'preescolar_escuela_3_5';
    }
    return isAge2 ? 'preescolar_hogar_2' : 'preescolar_hogar_3_5';
  }
  if (ageCategory === 'escolar_5_12' || ageCategory === 'mayor_5_anos' || ageCategory === 'adolescente_adulto') {
    return school ? 'escolar_escuela_5_12' : 'escolar_hogar_5_12';
  }

  // Fallback automático según ageMonths si no vino ageCategory explícito
  if (ageMonths < 10) {
    return ageMonths >= 7 ? 'bebes_7_9' : 'bebes_4_6';
  }
  if (ageMonths <= 30) {
    return ageMonths >= 21 ? 'toddler_21_30' : 'toddler_10_20';
  }
  if (ageMonths <= 60) {
    const isAge2 = ageMonths < 36;
    return school
      ? (isAge2 ? 'preescolar_escuela_2' : 'preescolar_escuela_3_5')
      : (isAge2 ? 'preescolar_hogar_2' : 'preescolar_hogar_3_5');
  }
  return school ? 'escolar_escuela_5_12' : 'escolar_hogar_5_12';
}

export function classifySPMTScore(tScore: number): {
  range: SPMRangeLabel;
  legacyRange: SPMLegacyRangeLabel;
  interpretation: string;
} {
  if (tScore >= 70) {
    return {
      range: 'Dificultades Severas (≥ 70)',
      legacyRange: 'Disfunción Severa (70-80)',
      interpretation:
        'Dificultades severas consistentes (T ≥ 70) que interfieren significativamente en la participación y rutinas.'
    };
  }
  if (tScore >= 60) {
    return {
      range: 'Dificultades Moderadas (60-69)',
      legacyRange: 'Dificultades Moderadas (60-69)',
      interpretation:
        'Dificultades moderadas (T 60–69); requiere adaptaciones del entorno y apoyos psicomotrices.'
    };
  }
  return {
    range: 'Típico (40-59)',
    legacyRange: 'Típico (40-59)',
    interpretation:
      'Procesamiento típico y funcional (T 40–59) acorde a lo esperado para su edad.'
  };
}

/**
 * Busca el Puntaje T oficial exacto en la tabla WPS correspondiente.
 * Si un puntaje bruto cae en un hueco entre dos bandas de la tabla, interpola linealmente.
 * Devuelve null si el puntaje bruto es inválido (<= 0) o si la escala no tiene tabla T independiente (ej. TS en Preescolar/Escolar).
 */
export function lookupRawToTScore(
  formKey: SPMNormFormKey,
  scaleKey: SPMNormScaleKey,
  rawScore: number
): number | null {
  if (!Number.isFinite(rawScore) || rawScore <= 0) return null;

  const spec = SPM_NORMATIVE_FORMS[formKey];
  if (!spec) return null;
  if (scaleKey === 'TS' && !spec.hasStandaloneTScoreForTS) return null;

  const bands = spec.tables[scaleKey];
  if (!bands || bands.length === 0) return null;

  const roundedRaw = Math.round(rawScore);

  if (roundedRaw <= bands[0][0]) return bands[0][2];
  const lastBand = bands[bands.length - 1];
  if (roundedRaw >= lastBand[1]) return lastBand[2];

  for (let i = 0; i < bands.length; i++) {
    const [minRaw, maxRaw, tScore] = bands[i];
    if (roundedRaw >= minRaw && roundedRaw <= maxRaw) {
      return Math.min(80, Math.max(40, tScore));
    }
    if (i < bands.length - 1) {
      const nextBand = bands[i + 1];
      if (roundedRaw > maxRaw && roundedRaw < nextBand[0]) {
        const span = Math.max(1, nextBand[0] - maxRaw);
        const ratio = (roundedRaw - maxRaw) / span;
        const interpolated = Math.round(tScore + ratio * (nextBand[2] - tScore));
        return Math.min(80, Math.max(40, interpolated));
      }
    }
  }

  return null;
}

export function scoreSingleSPMScaleRaw(
  formKey: SPMNormFormKey,
  scaleKey: SPMNormScaleKey,
  rawScore: number
): SPMScaleScore | null {
  const tScore = lookupRawToTScore(formKey, scaleKey, rawScore);
  if (tScore === null) return null;
  const { range, interpretation } = classifySPMTScore(tScore);
  return {
    raw: Math.round(rawScore),
    tScore,
    range,
    interpretation
  };
}

/**
 * Calcula puntajes brutos y puntajes T normativos exactos a partir de respuestas ítem por ítem (1..4).
 * - Respeta ítems invertidos (`q.isReverseScored`: 5 - respuesta).
 * - Anula escala si faltan >= 4 ítems (`tScore: null`).
 * - Anula Total Sensorial (ST) si faltan >= 8 ítems totales o en los 6 sistemas (`tScore: null`).
 * - Total Sensorial (ST) suma ÚNICAMENTE los 6 sistemas sensoriales: VIS + HEA + TOU + TS + BOD + BAL.
 */
export function scoreSPMQuestionnaire(params: {
  answers: Record<number, number>;
  questions: SPMQuestion[];
  ageCategory?: AnySPMAgeCategory;
  ageMonths?: number;
  formContext?: string;
}): ScoredSPMResult {
  const { answers, questions, ageCategory, ageMonths = 60, formContext } = params;
  const formKey = resolveSPMNormKey(ageCategory, ageMonths, formContext);
  const spec = SPM_NORMATIVE_FORMS[formKey];

  const rawByScale: Record<Exclude<SPMNormScaleKey, 'ST'>, number> = {
    SOC: 0,
    VIS: 0,
    HEA: 0,
    TOU: 0,
    TS: 0,
    BOD: 0,
    BAL: 0,
    PLA: 0
  };

  const answeredByScale: Record<Exclude<SPMNormScaleKey, 'ST'>, number> = {
    SOC: 0,
    VIS: 0,
    HEA: 0,
    TOU: 0,
    TS: 0,
    BOD: 0,
    BAL: 0,
    PLA: 0
  };

  let answeredTotal = 0;

  for (const q of questions) {
    const val = answers?.[q.num];
    if (typeof val === 'number' && val >= 1 && val <= 4) {
      answeredTotal += 1;
      const points = q.isReverseScored ? 5 - val : val;
      rawByScale[q.scale] += points;
      answeredByScale[q.scale] += 1;
    }
  }

  const scales = {} as Record<SPMNormScaleKey, ScoredScaleDetail>;
  const individualKeys: Array<Exclude<SPMNormScaleKey, 'ST'>> = [
    'SOC',
    'VIS',
    'HEA',
    'TOU',
    'TS',
    'BOD',
    'BAL',
    'PLA'
  ];

  for (const key of individualKeys) {
    const expectedCount = spec.itemCounts[key];
    const answeredCount = answeredByScale[key];
    const unansweredCount = Math.max(0, expectedCount - answeredCount);
    const hasStandaloneT = key === 'TS' ? spec.hasStandaloneTScoreForTS : true;
    const isComplete = answeredCount > 0 && unansweredCount < spec.maxMissingPerScale;

    let tScore: number | null = null;
    let range: SPMRangeLabel | null = null;
    let interpretation = '';

    if (answeredCount === 0) {
      interpretation = 'Sin respuestas registradas en esta escala.';
    } else if (!isComplete) {
      interpretation = `Escala incompleta (${unansweredCount} ítem(s) omitido(s); máximo permitido < ${spec.maxMissingPerScale}).`;
    } else if (!hasStandaloneT) {
      interpretation =
        'En esta versión SPM (Preescolar/Escolar), Gusto y Olfato no tiene puntaje T independiente; sus puntos brutos se suman directamente al Total Sensorial (ST).';
    } else {
      tScore = lookupRawToTScore(formKey, key, rawByScale[key]);
      if (tScore !== null) {
        const cls = classifySPMTScore(tScore);
        range = cls.range;
        interpretation = cls.interpretation;
      } else {
        interpretation = 'Puntaje fuera de tabla normativa.';
      }
    }

    scales[key] = {
      scale: key,
      raw: answeredCount > 0 ? rawByScale[key] : null,
      tScore,
      range,
      interpretation,
      answeredCount,
      expectedCount,
      unansweredCount,
      isComplete,
      hasStandaloneTScore: hasStandaloneT
    };
  }

  // ST = VIS + HEA + TOU + TS + BOD + BAL (NUNCA SOC ni PLA)
  const totalQuestions = spec.totalItems;
  const unansweredTotal = Math.max(0, totalQuestions - answeredTotal);
  const sensorySystemsKeys: Array<Exclude<SPMNormScaleKey, 'ST' | 'SOC' | 'PLA'>> = [
    'VIS',
    'HEA',
    'TOU',
    'TS',
    'BOD',
    'BAL'
  ];
  const sensoryAnsweredCount = sensorySystemsKeys.reduce((acc, k) => acc + answeredByScale[k], 0);
  const sensoryUnansweredCount = Math.max(0, spec.sensoryTotalItems - sensoryAnsweredCount);
  const stRaw = sensorySystemsKeys.reduce((acc, k) => acc + rawByScale[k], 0);

  const isTotalComplete =
    sensoryAnsweredCount > 0 &&
    unansweredTotal < spec.maxMissingTotal &&
    sensoryUnansweredCount < spec.maxMissingTotal;

  let stT: number | null = null;
  let stRange: SPMRangeLabel | null = null;
  let stInterpretation = '';

  if (sensoryAnsweredCount === 0) {
    stInterpretation = 'Total Sensorial sin evaluar.';
  } else if (!isTotalComplete) {
    stInterpretation = `Total Sensorial incompleto (${Math.max(unansweredTotal, sensoryUnansweredCount)} ítems omitidos; máximo permitido < ${spec.maxMissingTotal}).`;
  } else {
    stT = lookupRawToTScore(formKey, 'ST', stRaw);
    if (stT !== null) {
      const cls = classifySPMTScore(stT);
      stRange = cls.range;
      stInterpretation = cls.interpretation;
    } else {
      stInterpretation = 'Total Sensorial fuera de rango normativo.';
    }
  }

  scales.ST = {
    scale: 'ST',
    raw: sensoryAnsweredCount > 0 ? stRaw : null,
    tScore: stT,
    range: stRange,
    interpretation: stInterpretation,
    answeredCount: sensoryAnsweredCount,
    expectedCount: spec.sensoryTotalItems,
    unansweredCount: sensoryUnansweredCount,
    isComplete: isTotalComplete,
    hasStandaloneTScore: true
  };

  return {
    formKey,
    formSpec: spec,
    answeredTotal,
    totalQuestions,
    unansweredTotal,
    isTotalComplete,
    scales
  };
}

/**
 * Calcula diferencia Hogar vs Escuela (DIF) únicamente si ambos cuestionarios fueron aplicados y son válidos.
 */
export function computeSPMDifferenceIfPaired(
  homeTotalT?: number | null,
  schoolTotalT?: number | null
): { score: number | undefined; interpretation: 'Sin Diferencia' | 'Diferencia Probable' | 'Diferencia Definida' | undefined } {
  if (
    typeof homeTotalT !== 'number' ||
    typeof schoolTotalT !== 'number' ||
    !Number.isFinite(homeTotalT) ||
    !Number.isFinite(schoolTotalT)
  ) {
    return { score: undefined, interpretation: undefined };
  }
  const diff = Math.abs(Math.round(homeTotalT - schoolTotalT));
  if (diff >= 15) return { score: diff, interpretation: 'Diferencia Definida' };
  if (diff >= 10) return { score: diff, interpretation: 'Diferencia Probable' };
  return { score: diff, interpretation: 'Sin Diferencia' };
}

export interface NormalizedSPMScaleDisplay {
  key: SPMNormScaleKey;
  label: string;
  raw?: number | null;
  tScore?: number | null;
  range?: SPMRangeLabel | null;
  isIncomplete?: boolean;
  convertedFromLegacyRaw?: boolean;
}

export interface NormalizedSPMDisplayResult {
  hasData: boolean;
  sourceType: 'item_answers' | 'spm_record_responses' | 'spm_record_scales' | 'legacy_clinical_eval' | 'none';
  formKey: SPMNormFormKey;
  formTitle: string;
  formContext: 'Hogar / Padres' | 'Escuela / Aula' | 'Autoinforme' | 'No especificado';
  evaluationDate?: string;
  scales: Record<SPMNormScaleKey, NormalizedSPMScaleDisplay>;
  difHomeSchoolScore?: number;
  difInterpretation?: string;
}

const SCALE_LABELS: Record<SPMNormScaleKey, string> = {
  SOC: 'Participación Social (SOC)',
  VIS: 'Visión (VIS)',
  HEA: 'Audición (HEA)',
  TOU: 'Tacto (TOU)',
  TS: 'Gusto y Olfato (TS)',
  BOD: 'Conciencia Corporal (BOD)',
  BAL: 'Equilibrio y Movimiento (BAL)',
  PLA: 'Planificación e Ideas / Praxis (PLA)',
  ST: 'Total Sensorial (ST / TOT)'
};

function makeEmptyDisplayScales(): Record<SPMNormScaleKey, NormalizedSPMScaleDisplay> {
  return {
    SOC: { key: 'SOC', label: SCALE_LABELS.SOC, raw: null, tScore: null, range: null },
    VIS: { key: 'VIS', label: SCALE_LABELS.VIS, raw: null, tScore: null, range: null },
    HEA: { key: 'HEA', label: SCALE_LABELS.HEA, raw: null, tScore: null, range: null },
    TOU: { key: 'TOU', label: SCALE_LABELS.TOU, raw: null, tScore: null, range: null },
    TS: { key: 'TS', label: SCALE_LABELS.TS, raw: null, tScore: null, range: null },
    BOD: { key: 'BOD', label: SCALE_LABELS.BOD, raw: null, tScore: null, range: null },
    BAL: { key: 'BAL', label: SCALE_LABELS.BAL, raw: null, tScore: null, range: null },
    PLA: { key: 'PLA', label: SCALE_LABELS.PLA, raw: null, tScore: null, range: null },
    ST: { key: 'ST', label: SCALE_LABELS.ST, raw: null, tScore: null, range: null }
  };
}

/**
 * Resuelve los puntajes SPM exactos SOLO AL MOSTRAR (pantalla, gráficos e informe),
 * SIN modificar ni sobrescribir jamás los datos guardados en Firestore.
 */
export function resolveClinicalSPMForDisplay(params: {
  spmData?: SensoryProcessingMeasureSPM2 | null;
  ageMonths?: number;
  questionsLookup?: (ageGroup: AnySPMAgeCategory, formType: 'hogar' | 'escuela') => SPMQuestion[];
  spmRecords?: SPMEvaluationRecord[];
}): NormalizedSPMDisplayResult {
  const { spmData, ageMonths = 60, questionsLookup, spmRecords } = params;

  const fallbackKey = resolveSPMNormKey(
    spmData?.targetAgeGroup as AnySPMAgeCategory | undefined,
    ageMonths,
    spmData?.questionnaireType
  );
  const emptyScales = makeEmptyDisplayScales();

  // Check if there is a populated SPMEvaluationRecord first if spmData has no itemAnswers
  const populatedRecord = spmRecords?.find(
    (r) =>
      r &&
      ((r.responses && Object.keys(r.responses).length > 0) ||
        (r.scales && Object.values(r.scales).some((s) => s && typeof s.tScore === 'number')))
  );

  // 1. Si tenemos itemAnswers en spmData y questionsLookup
  const hasItemAnswers = Boolean(spmData?.itemAnswers && Object.keys(spmData.itemAnswers).length > 0);
  if (spmData && hasItemAnswers && questionsLookup) {
    const ag: AnySPMAgeCategory = (spmData.targetAgeGroup as AnySPMAgeCategory) || (ageMonths < 10 ? 'bebes_4_9' : ageMonths <= 30 ? '10_a_30_meses' : ageMonths <= 60 ? '2_a_5_anos' : 'mayor_5_anos');
    const ft: 'hogar' | 'escuela' = spmData.questionnaireType === 'escuela' ? 'escuela' : 'hogar';
    const qs = questionsLookup(ag, ft);
    const scored = scoreSPMQuestionnaire({
      answers: spmData.itemAnswers!,
      questions: qs,
      ageCategory: ag,
      ageMonths,
      formContext: ft
    });

    const scales = makeEmptyDisplayScales();
    (Object.keys(scored.scales) as SPMNormScaleKey[]).forEach((k) => {
      const sc = scored.scales[k];
      scales[k] = {
        key: k,
        label: SCALE_LABELS[k],
        raw: sc.raw,
        tScore: sc.tScore,
        range: sc.range,
        isIncomplete: !sc.isComplete && sc.answeredCount > 0
      };
    });

    return {
      hasData: scored.answeredTotal > 0,
      sourceType: 'item_answers',
      formKey: scored.formKey,
      formTitle: scored.formSpec.title,
      formContext: ft === 'escuela' ? 'Escuela / Aula' : 'Hogar / Padres',
      evaluationDate: spmData.questionnaireFilledDate,
      scales,
      difHomeSchoolScore: spmData.difHomeSchoolScore,
      difInterpretation: spmData.difInterpretation
    };
  }

  // 2. Si tenemos un SPMEvaluationRecord con respuestas ítem-por-ítem
  if (populatedRecord?.responses && Object.keys(populatedRecord.responses).length > 0 && questionsLookup) {
    const ft: 'hogar' | 'escuela' = isSchoolContext(populatedRecord.formContext) ? 'escuela' : 'hogar';
    const qs = questionsLookup(populatedRecord.ageCategory, ft);
    const scored = scoreSPMQuestionnaire({
      answers: populatedRecord.responses,
      questions: qs,
      ageCategory: populatedRecord.ageCategory,
      ageMonths: populatedRecord.ageMonths || ageMonths,
      formContext: populatedRecord.formContext
    });

    const scales = makeEmptyDisplayScales();
    (Object.keys(scored.scales) as SPMNormScaleKey[]).forEach((k) => {
      const sc = scored.scales[k];
      scales[k] = {
        key: k,
        label: SCALE_LABELS[k],
        raw: sc.raw,
        tScore: sc.tScore,
        range: sc.range,
        isIncomplete: !sc.isComplete && sc.answeredCount > 0
      };
    });

    return {
      hasData: scored.answeredTotal > 0,
      sourceType: 'spm_record_responses',
      formKey: scored.formKey,
      formTitle: scored.formSpec.title,
      formContext: ft === 'escuela' ? 'Escuela / Aula' : 'Hogar / Padres',
      evaluationDate: populatedRecord.evaluationDate,
      scales
    };
  }

  // 3. Si tenemos spmData manual o legacy sin itemAnswers
  if (spmData) {
    const candidateMap: Record<SPMNormScaleKey, number | undefined> = {
      SOC: spmData.socialParticipationScore,
      VIS: spmData.visionScore,
      HEA: spmData.hearingScore,
      TOU: spmData.touchScore,
      TS: spmData.tasteSmellScore,
      BOD: spmData.bodyAwarenessScore,
      BAL: spmData.balanceMotionScore,
      PLA: spmData.planningIdeasScore,
      ST: spmData.totalSensoryScore
    };

    const formKey = resolveSPMNormKey(
      spmData.targetAgeGroup as AnySPMAgeCategory | undefined,
      ageMonths,
      spmData.questionnaireType
    );
    const spec = SPM_NORMATIVE_FORMS[formKey];
    const nonZeroVals = Object.values(candidateMap).filter((v): v is number => typeof v === 'number' && v > 0);

    if (nonZeroVals.length > 0) {
      const scales = makeEmptyDisplayScales();
      let legacyRawDetected = false;

      (['SOC', 'VIS', 'HEA', 'TOU', 'TS', 'BOD', 'BAL', 'PLA'] as Array<Exclude<SPMNormScaleKey, 'ST'>>).forEach((k) => {
        const val = candidateMap[k];
        if (typeof val !== 'number' || val <= 0) return;

        // If value < 40, it was entered as a RAW score in old forms (where inputs were min=10 max=35)
        if (val < 40) {
          legacyRawDetected = true;
          const convertedT = lookupRawToTScore(formKey, k, val);
          scales[k] = {
            key: k,
            label: SCALE_LABELS[k],
            raw: val,
            tScore: convertedT,
            range: convertedT !== null ? classifySPMTScore(convertedT).range : null,
            convertedFromLegacyRaw: true
          };
        } else {
          // Value >= 40: already a T-score (40..80), reclassify with official 40-59 / 60-69 / >=70 thresholds
          const tVal = Math.min(80, Math.max(40, Math.round(val)));
          scales[k] = {
            key: k,
            label: SCALE_LABELS[k],
            raw: null,
            tScore: tVal,
            range: classifySPMTScore(tVal).range
          };
        }
      });

      // Resolve ST strictly
      const stVal = candidateMap.ST;
      if (typeof stVal === 'number' && stVal > 0) {
        if (stVal >= 40 && stVal <= 80 && !legacyRawDetected) {
          // Already a T-score
          const tVal = Math.round(stVal);
          scales.ST = {
            key: 'ST',
            label: SCALE_LABELS.ST,
            raw: null,
            tScore: tVal,
            range: classifySPMTScore(tVal).range
          };
        } else if (legacyRawDetected) {
          // Recompute ST from the 6 sensory systems raw scores if all 6 exist, otherwise convert stVal if > 40
          const sensoryRaws = (['VIS', 'HEA', 'TOU', 'TS', 'BOD', 'BAL'] as const).map((k) => scales[k].raw);
          const allSixRaw = sensoryRaws.every((r): r is number => typeof r === 'number' && r > 0);
          if (allSixRaw) {
            const sum6 = sensoryRaws.reduce((acc, r) => acc + r, 0);
            const tVal = lookupRawToTScore(formKey, 'ST', sum6);
            scales.ST = {
              key: 'ST',
              label: SCALE_LABELS.ST,
              raw: sum6,
              tScore: tVal,
              range: tVal !== null ? classifySPMTScore(tVal).range : null,
              convertedFromLegacyRaw: true
            };
          } else {
            const tVal = stVal > 80 ? lookupRawToTScore(formKey, 'ST', stVal) : Math.min(80, Math.max(40, Math.round(stVal)));
            scales.ST = {
              key: 'ST',
              label: SCALE_LABELS.ST,
              raw: stVal > 80 ? stVal : null,
              tScore: tVal,
              range: tVal !== null ? classifySPMTScore(tVal).range : null
            };
          }
        } else {
          // > 80 means ST raw total
          const tVal = lookupRawToTScore(formKey, 'ST', stVal);
          scales.ST = {
            key: 'ST',
            label: SCALE_LABELS.ST,
            raw: stVal,
            tScore: tVal,
            range: tVal !== null ? classifySPMTScore(tVal).range : null
          };
        }
      }

      return {
        hasData: true,
        sourceType: 'legacy_clinical_eval',
        formKey,
        formTitle: spec.title,
        formContext: spmData.questionnaireType === 'escuela' ? 'Escuela / Aula' : spmData.questionnaireType === 'hogar' ? 'Hogar / Padres' : 'No especificado',
        evaluationDate: spmData.questionnaireFilledDate,
        scales,
        difHomeSchoolScore: spmData.difHomeSchoolScore,
        difInterpretation: spmData.difInterpretation
      };
    }
  }

  // 4. Fallback to saved SPMEvaluationRecord scales (re-scored from raw if available)
  if (populatedRecord?.scales) {
    const formKey = resolveSPMNormKey(
      populatedRecord.ageCategory,
      populatedRecord.ageMonths || ageMonths,
      populatedRecord.formContext
    );
    const spec = SPM_NORMATIVE_FORMS[formKey];
    const scales = makeEmptyDisplayScales();
    const mapRec: Array<[SPMNormScaleKey, keyof SPMEvaluationRecord['scales']]> = [
      ['SOC', 'soc'],
      ['VIS', 'vis'],
      ['HEA', 'hea'],
      ['TOU', 'tou'],
      ['TS', 'ts'],
      ['BOD', 'bod'],
      ['BAL', 'bal'],
      ['PLA', 'pln'],
      ['ST', 'st']
    ];

    let any = false;
    for (const [normKey, recKey] of mapRec) {
      const sc = populatedRecord.scales[recKey];
      if (!sc) continue;
      let finalT: number | null = typeof sc.tScore === 'number' ? sc.tScore : null;
      if (typeof sc.raw === 'number' && sc.raw > 0) {
        const officialT = lookupRawToTScore(formKey, normKey, sc.raw);
        if (officialT !== null) finalT = officialT;
        else if (normKey === 'TS' && !spec.hasStandaloneTScoreForTS) finalT = null;
      }
      if (finalT !== null || (typeof sc.raw === 'number' && sc.raw > 0)) {
        any = true;
        scales[normKey] = {
          key: normKey,
          label: SCALE_LABELS[normKey],
          raw: sc.raw ?? null,
          tScore: finalT,
          range: finalT !== null ? classifySPMTScore(finalT).range : null
        };
      }
    }

    if (any) {
      return {
        hasData: true,
        sourceType: 'spm_record_scales',
        formKey,
        formTitle: spec.title,
        formContext: populatedRecord.formContext,
        evaluationDate: populatedRecord.evaluationDate,
        scales
      };
    }
  }

  return {
    hasData: false,
    sourceType: 'none',
    formKey: fallbackKey,
    formTitle: SPM_NORMATIVE_FORMS[fallbackKey].title,
    formContext: 'No especificado',
    scales: emptyScales
  };
}

import { HammersmithHINE } from '../types';

export type HineSectionKey =
  | 'cranialNerves'
  | 'posture'
  | 'movements'
  | 'tone'
  | 'reflexesAndReactions';

export interface HineItemDefinition {
  key: keyof HammersmithHINE;
  label: string;
  section: HineSectionKey;
}

export const HINE_SECTIONS: Array<{
  key: HineSectionKey;
  title: string;
  shortTitle: string;
  maxScore: number;
  items: Array<{ key: keyof HammersmithHINE; label: string }>;
}> = [
  {
    key: 'cranialNerves',
    title: '1. Pares Craneales',
    shortTitle: 'Pares Craneales',
    maxScore: 15,
    items: [
      { key: 'facialAppearance', label: 'Expresión Facial' },
      { key: 'eyeMovements', label: 'Movimientos Oculares' },
      { key: 'auditoryResponse', label: 'Respuesta Auditiva' },
      { key: 'visualResponse', label: 'Respuesta Visual' },
      { key: 'suckingSwallowing', label: 'Succión / Deglución' }
    ]
  },
  {
    key: 'posture',
    title: '2. Postura',
    shortTitle: 'Postura',
    maxScore: 18,
    items: [
      { key: 'headPosture', label: 'Cabeza en sentado' },
      { key: 'trunkPosture', label: 'Tronco en sentado' },
      { key: 'armsPosture', label: 'Brazos en reposo' },
      { key: 'handsPosture', label: 'Manos' },
      { key: 'legPosture', label: 'Piernas (en sedente y supino)' },
      { key: 'feetPosture', label: 'Pies' }
    ]
  },
  {
    key: 'movements',
    title: '3. Movimientos',
    shortTitle: 'Movimientos',
    maxScore: 6,
    items: [
      { key: 'quantityMovements', label: 'Cantidad de movimientos' },
      { key: 'qualityMovements', label: 'Calidad de movimientos' }
    ]
  },
  {
    key: 'tone',
    title: '4. Tono Muscular',
    shortTitle: 'Tono Muscular',
    maxScore: 24,
    items: [
      { key: 'scarfSign', label: 'Signo de la bufanda' },
      { key: 'passiveShoulderElevation', label: 'Elevación pasiva de hombros' },
      { key: 'pronationSupination', label: 'Pronación / supinación' },
      { key: 'adductorsAngle', label: 'Ángulo de aductores' },
      { key: 'poplitealAngle', label: 'Ángulo poplíteo' },
      { key: 'ankleDorsiflexion', label: 'Dorsiflexión de tobillo' },
      { key: 'pullToSit', label: 'Tracción a sedente (Pull-to-sit)' },
      { key: 'ventralSuspension', label: 'Suspensión ventral' }
    ]
  },
  {
    key: 'reflexesAndReactions',
    title: '5. Reflejos y Reacciones',
    shortTitle: 'Reflejos y Reacc.',
    maxScore: 15,
    items: [
      { key: 'tendonReflexes', label: 'Reflejos tendinosos (ROT)' },
      { key: 'armProtection', label: 'Reacción protectora de brazos (paracaídas)' },
      { key: 'verticalSuspension', label: 'Suspensión vertical' },
      { key: 'lateralTilting', label: 'Reacciones de inclinación lateral' },
      { key: 'forwardParachute', label: 'Paracaídas anterior' }
    ]
  }
];

export const HINE_TOTAL_ITEMS = 26;
export const HINE_MAX_SCORE = 78;

export interface HineSectionSummary {
  key: HineSectionKey;
  title: string;
  shortTitle: string;
  maxScore: number;
  totalItems: number;
  answeredCount: number;
  isComplete: boolean;
  score: number | null;
  partialSum: number | null;
  displayBadge: string;
  displayFraction: string;
}

export interface HineEvaluationSummary {
  hasAnyData: boolean;
  answeredItems: number;
  totalItems: number;
  isComplete: boolean;
  totalScore: number | null;
  partialSum: number | null;
  maxScore: number;
  displayTotal: string;
  displayStatus: string;
  riskLabel: string;
  clinicalMeaning: string;
  sections: Record<HineSectionKey, HineSectionSummary>;
  sectionList: HineSectionSummary[];
}

const HINE_LEGACY_KEY_MAP: Partial<Record<keyof HammersmithHINE, keyof HammersmithHINE>> = {
  facialAppearance: 'facialAnimation',
  visualResponse: 'visualFollow',
  suckingSwallowing: 'suckSwallow',
  armsPosture: 'armPosture',
  legPosture: 'legsSupineProne',
  quantityMovements: 'movementsQuantity',
  qualityMovements: 'movementsQuality',
  ankleDorsiflexion: 'ankleDorsiflexionAngle',
  armProtection: 'armProtectionReaction'
};

export function getHineItemNumericScore(
  hine: HammersmithHINE | null | undefined,
  key: keyof HammersmithHINE
): number | undefined {
  if (!hine) return undefined;
  const direct = hine[key];
  if (typeof direct === 'number' && !Number.isNaN(direct)) {
    return direct;
  }
  const legacyKey = HINE_LEGACY_KEY_MAP[key];
  if (legacyKey) {
    const legacyVal = hine[legacyKey];
    if (typeof legacyVal === 'number' && !Number.isNaN(legacyVal)) {
      return legacyVal;
    }
  }
  return undefined;
}

export function explainHineItemScore(
  val: number | undefined | null,
  type: 'normal' | 'tone' | 'reflex' = 'normal'
): string {
  if (val === undefined || val === null || Number.isNaN(val)) {
    return 'Sin evaluar';
  }
  if (val === 3) {
    return '3 pts — Óptimo / Respuesta acorde y simétrica para la edad';
  }
  if (val === 2) {
    if (type === 'tone') return '2 pts — Levemente alterado o asimetría discreta';
    if (type === 'reflex') return '2 pts — Levemente asimétrico / variable';
    return '2 pts — Leve desviación o variación postural menor';
  }
  if (val === 1) {
    if (type === 'tone') return '1 pt — Moderadamente alterado (hipertonía o hipotonía evidente)';
    return '1 pt — Respuesta incompleta, asimétrica o moderadamente alterada';
  }
  return '0 pts — Respuesta ausente o severamente alterada (bandera roja clínica)';
}

export function evaluateHINE(hine?: HammersmithHINE | null): HineEvaluationSummary {
  const sectionsRecord = {} as Record<HineSectionKey, HineSectionSummary>;
  const sectionList: HineSectionSummary[] = [];

  let totalAnswered = 0;
  let totalSum = 0;

  for (const sec of HINE_SECTIONS) {
    let secAnswered = 0;
    let secSum = 0;

    for (const item of sec.items) {
      const val = getHineItemNumericScore(hine, item.key);
      if (val !== undefined) {
        secAnswered += 1;
        secSum += val;
      }
    }

    totalAnswered += secAnswered;
    totalSum += secSum;

    const isSecComplete = secAnswered === sec.items.length;
    const summary: HineSectionSummary = {
      key: sec.key,
      title: sec.title,
      shortTitle: sec.shortTitle,
      maxScore: sec.maxScore,
      totalItems: sec.items.length,
      answeredCount: secAnswered,
      isComplete: isSecComplete,
      score: isSecComplete ? secSum : null,
      partialSum: secAnswered > 0 ? secSum : null,
      displayBadge: isSecComplete
        ? `${secSum}/${sec.maxScore}`
        : `Incompleto (${secAnswered}/${sec.items.length})`,
      displayFraction: isSecComplete ? `${secSum} / ${sec.maxScore}` : 'Incompleto'
    };

    sectionsRecord[sec.key] = summary;
    sectionList.push(summary);
  }

  const isComplete = totalAnswered === HINE_TOTAL_ITEMS;
  const hasAnyData = totalAnswered > 0 || Boolean(
    hine?.observations?.trim() ||
    hine?.clinicalObservations?.trim() ||
    hine?.asymmetriesNotes?.trim() ||
    hine?.motorHeadControl ||
    hine?.motorSitting ||
    hine?.motorMilestones?.headControl ||
    hine?.motorMilestones?.sitting
  );

  let riskLabel = 'Incompleto';
  let clinicalMeaning =
    'Evaluación HINE incompleta. Complete los 26 ítems puntuados (máx. 78 puntos) para obtener el puntaje global válido.';

  if (totalAnswered === 0) {
    riskLabel = 'Sin evaluar';
    clinicalMeaning = 'Aún no se han registrado puntajes del examen neurológico infantil Hammersmith (HINE).';
  } else if (isComplete) {
    if (totalSum >= 73) {
      riskLabel = 'Óptimo';
      clinicalMeaning =
        'Puntaje óptimo (≥73/78): neuromaduración y simetría acorde a lo esperado; bajo riesgo neuromotor.';
    } else if (totalSum >= 60) {
      riskLabel = 'Limítrofe / Seguimiento';
      clinicalMeaning =
        'Puntaje limítrofe (60–72/78): variaciones neuromotoras o posturales leves que requieren estimulación y reevaluación.';
    } else {
      riskLabel = 'Riesgo Neuromotor';
      clinicalMeaning =
        'Puntaje bajo (<60/78): signos neuromotores significativos; requiere intervención intensiva y coordinación neuropediátrica.';
    }
  }

  return {
    hasAnyData,
    answeredItems: totalAnswered,
    totalItems: HINE_TOTAL_ITEMS,
    isComplete,
    totalScore: isComplete ? totalSum : null,
    partialSum: totalAnswered > 0 ? totalSum : null,
    maxScore: HINE_MAX_SCORE,
    displayTotal: isComplete ? `${totalSum} / ${HINE_MAX_SCORE}` : 'Incompleto',
    displayStatus: isComplete
      ? `${totalSum}/${HINE_MAX_SCORE} (${riskLabel})`
      : totalAnswered === 0
      ? 'Sin evaluar'
      : `Incompleto (${totalAnswered}/${HINE_TOTAL_ITEMS} ítems)`,
    riskLabel,
    clinicalMeaning,
    sections: sectionsRecord,
    sectionList
  };
}

export function createEmptyHineExam(evaluationDate?: string): HammersmithHINE {
  return {
    evaluationDate: evaluationDate || new Date().toISOString().split('T')[0],
    facialAppearance: undefined,
    eyeMovements: undefined,
    auditoryResponse: undefined,
    visualResponse: undefined,
    suckingSwallowing: undefined,
    cranialNervesScore: undefined,
    headPosture: undefined,
    trunkPosture: undefined,
    armsPosture: undefined,
    handsPosture: undefined,
    legPosture: undefined,
    feetPosture: undefined,
    postureScore: undefined,
    quantityMovements: undefined,
    qualityMovements: undefined,
    movementsScore: undefined,
    scarfSign: undefined,
    passiveShoulderElevation: undefined,
    pronationSupination: undefined,
    adductorsAngle: undefined,
    poplitealAngle: undefined,
    ankleDorsiflexion: undefined,
    pullToSit: undefined,
    ventralSuspension: undefined,
    toneScore: undefined,
    tendonReflexes: undefined,
    armProtection: undefined,
    verticalSuspension: undefined,
    lateralTilting: undefined,
    forwardParachute: undefined,
    reflexesAndReactionsScore: undefined,
    globalScore: undefined,
    asymmetriesCount: 0,
    asymmetriesNotes: '',
    motorHeadControl: '',
    motorSitting: '',
    motorVoluntaryGrasp: '',
    motorSupineKicking: '',
    motorRolling: '',
    motorCrawling: '',
    motorStanding: '',
    motorWalking: '',
    behaviorConsciousState: undefined,
    behaviorEmotionalState: undefined,
    behaviorSocialOrientation: undefined,
    observations: ''
  };
}

import { HammersmithHINE, HineEvaluationRecord } from '../types';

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

export interface ResolvedHineRecord extends HineEvaluationRecord {
  source: 'hineEvaluations' | 'evaluation';
}

export const HINE_ITEM_OPTION_LABELS: Partial<
  Record<keyof HammersmithHINE, Record<number, string>>
> = {
  // 1. Pares Craneales
  facialAppearance: {
    3: 'Sonríe o reacciona cerrando ojos y muecas',
    2: 'Respuesta intermedia / parcial',
    1: 'Cierra ojos no fuertemente, pobre expresión',
    0: 'Indiferente, no reacciona a estimulación'
  },
  eyeMovements: {
    3: 'Conjugado normal',
    2: 'Intermedio / leve desviación',
    1: 'Intermitente desviación u oscilación',
    0: 'Continuo desvío o movimientos anormales'
  },
  visualResponse: {
    3: 'Sigue al objetivo en un arco completo',
    2: 'Sigue parcialmente',
    1: 'Arco incompleto o asimétrico',
    0: 'No sigue el objetivo'
  },
  auditoryResponse: {
    3: 'Reacciona a estimulación de ambos lados',
    2: 'Respuesta parcial o levemente retardada',
    1: 'Reacción dudosa o asimétrica',
    0: 'Sin respuesta'
  },
  suckingSwallowing: {
    3: 'Buen chupete y deglución (coordinado)',
    2: 'Dificultad leve / fatiga alimentaria ocasional',
    1: 'Mal chupete y/o tragar, tos, babeo excesivo',
    0: 'Sin reflejo de succión / no traga / sonda'
  },
  // 2. Postura
  headPosture: {
    3: 'Recta; en la línea media',
    2: 'Intermedio',
    1: 'Ligera desviación a un lado/atrás/adelante',
    0: 'Notablemente hacia un lado o caída fija'
  },
  trunkPosture: {
    3: 'Recto y estable',
    2: 'Intermedio',
    1: 'Ligeramente curvado / doblado',
    0: 'Muy redondeado / bamboleante / flexionado'
  },
  armsPosture: {
    3: 'Posición neutral central o recto leve flexionado',
    2: 'Intermedio',
    1: 'Ligera rotación interna o externa / distonía leve',
    0: 'Marcada rotación interna/externa o hemipléjica'
  },
  handsPosture: {
    3: 'Manos abiertas libres',
    2: 'Intermedio',
    1: 'Intermitente pulgar aducido o empuñado',
    0: 'Persistente pulgar aducido / puño cortical'
  },
  legPosture: {
    3: 'Neutras o ligeramente flexionadas',
    2: 'Leve asimetría o ligera rotación',
    1: 'Rotación interna/externa o flexión parcial (15-20°)',
    0: 'Marcada rotación, flexión fija o contractura'
  },
  feetPosture: {
    3: 'Central en neutro, dedos rectos (flex/ext)',
    2: 'Intermedio',
    1: 'Leve rotación o tendencia intermitente puntillas',
    0: 'Marcada rotación o persistente de puntillas / garra'
  },
  // 3. Movimientos
  quantityMovements: {
    3: 'Normal (activo, variado y continuo)',
    2: 'Intermedio',
    1: 'Excesivo o marcadamente lento',
    0: 'Mínimo o ninguno (pobreza motriz)'
  },
  qualityMovements: {
    3: 'Libre, alternándose, suave y liso',
    2: 'Intermedio',
    1: 'Temblores leves o sobresaltos',
    0: 'Aprisionado/sincrónico, espasmos extensores, atetósico, atáxico, distónico'
  },
  // 4. Tono Muscular
  scarfSign: {
    3: 'Rango normal (codo entre línea media y pezón opuesto)',
    2: 'Intermedio',
    1: 'Resistencia difícil / pasa levemente',
    0: 'Resistencia rígida o pasa completamente sin resistencia'
  },
  passiveShoulderElevation: {
    3: 'Resistencia superable normal al elevar',
    2: 'Resistencia difícil de superar',
    1: 'Sin resistencia (hiperlaxitud)',
    0: 'Resistencia que no se puede superar (bloqueo)'
  },
  pronationSupination: {
    3: 'Pronación y supinación completas sin resistencia',
    2: 'Intermedio',
    1: 'Resistencia a la pronación/supinación pero superable',
    0: 'Pronación o supinación no posible, marcada resistencia'
  },
  adductorsAngle: {
    3: 'Rango normal 150° - 80°',
    2: '150° - 160°',
    1: '> 170° (marcada hipotonía)',
    0: '< 80° (marcada resistencia / espasticidad)'
  },
  poplitealAngle: {
    3: 'Rango normal 150° - 100°',
    2: '150° - 160°',
    1: '~90° o > 170°',
    0: '< 80° (muy resistente)'
  },
  ankleDorsiflexion: {
    3: 'Rango normal 30° - 85°',
    2: '20° - 30°',
    1: '< 20° o 90°',
    0: '> 90° (pie equino rígido)'
  },
  pullToSit: {
    3: 'Cabeza se mantiene alineada y acompaña activa',
    2: 'Intermedio / retraso leve',
    1: 'Retraso marcado con caída posterior',
    0: 'Cabeza cae completamente hacia atrás o hiperflexión'
  },
  ventralSuspension: {
    3: 'Cabeza y tronco horizontales, miembros flexionados',
    2: 'Intermedio',
    1: 'Caída en U moderada',
    0: 'Cae en U invertida fláccida o hiperextensión rígida'
  },
  // 5. Reflejos y Reacciones
  tendonReflexes: {
    3: 'Fácil de evocar (normal ++/++++)',
    2: 'Levemente acelerado',
    1: 'Vigoroso / hiperreflexia (+++)',
    0: 'Clonus persistente o ausente (0 o ++++)'
  },
  armProtection: {
    3: 'Brazo y mano contrarios se extienden',
    2: 'Intermedio',
    1: 'Brazo semi-flexionado',
    0: 'Brazo completamente flexionado o ausente'
  },
  verticalSuspension: {
    3: 'Patea simétricamente',
    2: 'Intermedio',
    1: 'Patea más una pierna o pataleo pobre',
    0: 'No patea incluso si estimulado o cruza en tijera'
  },
  lateralTilting: {
    3: 'Curvatura compensatoria simétrica de columna y cabeza',
    2: 'Intermedio',
    1: 'Respuesta pobre o asimétrica',
    0: 'Cae con la gravedad sin reacción'
  },
  forwardParachute: {
    3: 'Extensión simétrica de brazos y manos abiertas',
    2: 'Intermedio',
    1: 'Extensión incompleta o asimétrica',
    0: 'Sin extensión de brazos'
  }
};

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

function parseReadOnlyHineScore(raw: unknown): number | undefined {
  if (typeof raw === 'number' && !Number.isNaN(raw)) {
    return raw;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^[0-3]$/.test(trimmed)) {
      return Number(trimmed);
    }
  }
  return undefined;
}

export function getHineItemNumericScore(
  hine: HammersmithHINE | null | undefined,
  key: keyof HammersmithHINE
): number | undefined {
  if (!hine) return undefined;
  const direct = parseReadOnlyHineScore(hine[key]);
  if (direct !== undefined) {
    return direct;
  }
  const legacyKey = HINE_LEGACY_KEY_MAP[key];
  if (legacyKey) {
    const legacyVal = parseReadOnlyHineScore(hine[legacyKey]);
    if (legacyVal !== undefined) {
      return legacyVal;
    }
  }
  return undefined;
}

export function getHineItemOptionText(
  val: number | undefined | null,
  itemKey?: keyof HammersmithHINE
): string | null {
  if (val === undefined || val === null || Number.isNaN(val) || !itemKey) return null;
  return HINE_ITEM_OPTION_LABELS[itemKey]?.[val] ?? null;
}

export function explainHineItemScore(
  val: number | undefined | null,
  type: 'normal' | 'tone' | 'reflex' = 'normal',
  itemKey?: keyof HammersmithHINE
): string {
  if (val === undefined || val === null || Number.isNaN(val)) {
    return 'Sin registrar';
  }
  const exactLabel = getHineItemOptionText(val, itemKey);
  if (exactLabel) {
    return `${val} pts — ${exactLabel}`;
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

export function getHineMotorMilestonesList(hine?: HammersmithHINE | null): Array<{ label: string; value: string }> {
  return [
    { label: 'Control de cabeza', value: hine?.motorHeadControl || hine?.motorMilestones?.headControl || '' },
    { label: 'Sedente', value: hine?.motorSitting || hine?.motorMilestones?.sitting || '' },
    { label: 'Agarre voluntario', value: hine?.motorVoluntaryGrasp || hine?.motorMilestones?.voluntaryGrasp || '' },
    { label: 'Patada en supino', value: hine?.motorSupineKicking || hine?.motorMilestones?.supineKicking || '' },
    { label: 'Giros (rodando)', value: hine?.motorRolling || hine?.motorMilestones?.rolling || '' },
    { label: 'Gateo / prono', value: hine?.motorCrawling || hine?.motorMilestones?.crawling || '' },
    { label: 'De pie', value: hine?.motorStanding || hine?.motorMilestones?.standing || '' },
    { label: 'Caminando', value: hine?.motorWalking || hine?.motorMilestones?.walking || '' }
  ];
}

export function getHineBehaviorList(hine?: HammersmithHINE | null): Array<{ label: string; value: number | undefined }> {
  return [
    { label: 'Estado consciente', value: hine?.behaviorConsciousState ?? hine?.behavior?.consciousState },
    { label: 'Estado emocional', value: hine?.behaviorEmotionalState ?? hine?.behavior?.emotionalState },
    { label: 'Orientación social', value: hine?.behaviorSocialOrientation ?? hine?.behavior?.socialOrientation }
  ];
}

/**
 * Fuente única de verdad (solo lectura, nunca modifica datos guardados):
 * Combina las evaluaciones fechadas de `users/{uid}/hineEvaluations` con la copia
 * incrustada `evaluations.hineExam` (si existe y su fecha no está ya en `hineEvaluations`).
 * Ordena de MÁS RECIENTE a MÁS ANTIGUA.
 */
export function resolveHineEvaluations(
  hineHistory: HineEvaluationRecord[] = [],
  embeddedHineExam?: HammersmithHINE | null,
  fallbackDate?: string
): ResolvedHineRecord[] {
  const byDate = new Map<string, ResolvedHineRecord>();
  const undated: ResolvedHineRecord[] = [];

  for (const rec of hineHistory || []) {
    if (!rec || !rec.hine) continue;
    const summary = evaluateHINE(rec.hine);
    const dateKey = (rec.evaluationDate || rec.hine.evaluationDate || '').slice(0, 10);
    const resolved: ResolvedHineRecord = {
      ...rec,
      evaluationDate: dateKey,
      isComplete: summary.isComplete,
      answeredItems: summary.answeredItems,
      totalScore: summary.totalScore,
      source: 'hineEvaluations'
    };
    if (dateKey) {
      // If duplicated date exists in hineHistory, prefer the one with more recent updatedAt
      const existing = byDate.get(dateKey);
      if (!existing || (resolved.updatedAt || '').localeCompare(existing.updatedAt || '') >= 0) {
        byDate.set(dateKey, resolved);
      }
    } else {
      undated.push(resolved);
    }
  }

  if (embeddedHineExam) {
    const embSummary = evaluateHINE(embeddedHineExam);
    if (embSummary.hasAnyData) {
      const dateKey = (embeddedHineExam.evaluationDate || fallbackDate || '').slice(0, 10);
      const embRecord: ResolvedHineRecord = {
        id: `eval_hine_${dateKey || 'sin_fecha'}`,
        patientId: embeddedHineExam.patientId || '',
        evaluationDate: dateKey,
        hine: embeddedHineExam,
        isComplete: embSummary.isComplete,
        answeredItems: embSummary.answeredItems,
        totalScore: embSummary.totalScore,
        updatedAt: embeddedHineExam.updatedAt || '',
        source: 'evaluation'
      };
      if (dateKey) {
        // Canonical dated record in hineEvaluations takes priority over embedded snapshot
        if (!byDate.has(dateKey)) {
          byDate.set(dateKey, embRecord);
        }
      } else if (byDate.size === 0 && undated.length === 0) {
        undated.push(embRecord);
      }
    }
  }

  const combined = [...Array.from(byDate.values()), ...undated];
  return combined.sort((a, b) => {
    const dateCmp = (b.evaluationDate || '').localeCompare(a.evaluationDate || '');
    if (dateCmp !== 0) return dateCmp;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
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
    hine?.motorVoluntaryGrasp ||
    hine?.motorSupineKicking ||
    hine?.motorRolling ||
    hine?.motorCrawling ||
    hine?.motorStanding ||
    hine?.motorWalking ||
    hine?.motorMilestones?.headControl ||
    hine?.motorMilestones?.sitting ||
    hine?.behaviorConsciousState !== undefined ||
    hine?.behaviorEmotionalState !== undefined ||
    hine?.behaviorSocialOrientation !== undefined ||
    hine?.behavior?.consciousState !== undefined ||
    hine?.behavior?.emotionalState !== undefined ||
    hine?.behavior?.socialOrientation !== undefined
  );

  let riskLabel = 'Incompleto';
  let clinicalMeaning =
    'Evaluación HINE incompleta. Complete los 26 ítems puntuados (máx. 78 puntos) para obtener el puntaje global válido.';

  if (totalAnswered === 0) {
    riskLabel = 'Sin registrar';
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
      ? 'Sin registrar'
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

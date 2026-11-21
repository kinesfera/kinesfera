import { CranialMeasurements } from '../types';

export type CephalicSeverity =
  | 'normal'
  | 'mild'
  | 'moderate'
  | 'severe'
  | 'out_of_range'
  | 'unmeasured';

export interface CephalicClassificationResult {
  label: string;
  severity: CephalicSeverity;
  badgeClass: string;
  textClass: string;
  colorHex: string;
  description: string;
}

export interface EvaluatedCranialStage {
  apMm?: number;
  bpMm?: number;
  cephalicIndex: number | null;
  formattedIndex: string;
  classification: CephalicClassificationResult;
  d1Mm?: number;
  d2Mm?: number;
  differenceMm: number | null;
  cvaiPercent: number | null;
  plagiocephalySeverity: string;
}

/**
 * Formatea un número con decimales usando coma decimal (ej. 85,2) para presentación clínica en español.
 */
export function formatDecimalES(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Sin evaluar';
  }
  return value.toFixed(decimals).replace('.', ',');
}

/**
 * Índice Cefálico = (BP / AP) × 100, redondeado a 1 decimal.
 * Retorna null si AP o BP no están ingresados o son <= 0.
 */
export function calculateCephalicIndex(
  apMm?: number | null,
  bpMm?: number | null
): number | null {
  if (
    apMm === null ||
    apMm === undefined ||
    bpMm === null ||
    bpMm === undefined ||
    Number.isNaN(apMm) ||
    Number.isNaN(bpMm) ||
    apMm <= 0 ||
    bpMm <= 0
  ) {
    return null;
  }
  return Math.round(((bpMm / apMm) * 100) * 10) / 10;
}

/**
 * Clasificación clínica exacta sin solapamientos de Braquicefalia / Dolicocefalia:
 * - Normal: 75,0 a 85,0%
 * - Braquicefalia leve: > 85,0 a 90,0%
 * - Braquicefalia moderada: > 90,0 a 100,0%
 * - Braquicefalia grave: > 100,0%
 * - Dolicocefalia leve: < 75,0 a 70,0%
 * - Dolicocefalia moderada: < 70,0 a 60,0%
 * - Menor de 60,0%: "Valor fuera de rango: revisar medidas"
 */
export function classifyCephalicIndex(
  ci: number | null | undefined
): CephalicClassificationResult {
  if (ci === null || ci === undefined || Number.isNaN(ci)) {
    return {
      label: 'Sin evaluar',
      severity: 'unmeasured',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
      textClass: 'text-slate-500',
      colorHex: '#64748b',
      description: 'Requiere ingresar diámetros anteroposterior (AP) y biparietal (BP) en mm.'
    };
  }

  const rounded = Math.round(ci * 10) / 10;

  if (rounded < 60.0) {
    return {
      label: 'Valor fuera de rango: revisar medidas',
      severity: 'out_of_range',
      badgeClass: 'bg-rose-100 text-rose-900 border-rose-400',
      textClass: 'text-rose-800',
      colorHex: '#9f1239',
      description: 'Índice cefálico menor a 60,0%. Verificar medición en mm de AP y BP.'
    };
  }

  if (rounded < 70.0) {
    return {
      label: 'Dolicocefalia moderada',
      severity: 'moderate',
      badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
      textClass: 'text-orange-700',
      colorHex: '#ea580c',
      description: 'Rango < 70,0% a 60,0%: alargamiento anteroposterior acentuado del cráneo.'
    };
  }

  if (rounded < 75.0) {
    return {
      label: 'Dolicocefalia leve',
      severity: 'mild',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      textClass: 'text-amber-700',
      colorHex: '#d97706',
      description: 'Rango < 75,0% a 70,0%: tendencia leve a cráneo alargado (dolicocefalia).'
    };
  }

  if (rounded <= 85.0) {
    return {
      label: 'Normal',
      severity: 'normal',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      textClass: 'text-emerald-700',
      colorHex: '#059669',
      description: 'Rango 75,0% a 85,0%: proporción craneal anteroposterior-biparietal normocefálica.'
    };
  }

  if (rounded <= 90.0) {
    return {
      label: 'Braquicefalia leve',
      severity: 'mild',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      textClass: 'text-amber-700',
      colorHex: '#d97706',
      description: 'Rango > 85,0% a 90,0%: aplanamiento occipital posterior leve.'
    };
  }

  if (rounded <= 100.0) {
    return {
      label: 'Braquicefalia moderada',
      severity: 'moderate',
      badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
      textClass: 'text-orange-700',
      colorHex: '#ea580c',
      description: 'Rango > 90,0% a 100,0%: braquicefalia moderada que requiere manejo posicional activo.'
    };
  }

  return {
    label: 'Braquicefalia grave',
    severity: 'severe',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    textClass: 'text-rose-700',
    colorHex: '#e11d48',
    description: 'Rango > 100,0%: diámetro transversal supera al anteroposterior; evaluar ortesis craneal y derivación.'
  };
}

export function computePlagiocephalyDifference(
  d1Mm?: number | null,
  d2Mm?: number | null
): number | null {
  if (
    d1Mm === null ||
    d1Mm === undefined ||
    d2Mm === null ||
    d2Mm === undefined ||
    Number.isNaN(d1Mm) ||
    Number.isNaN(d2Mm) ||
    d1Mm <= 0 ||
    d2Mm <= 0
  ) {
    return null;
  }
  return Math.round(Math.abs(d1Mm - d2Mm) * 10) / 10;
}

export function computeCVAI(
  d1Mm?: number | null,
  d2Mm?: number | null
): number | null {
  if (
    d1Mm === null ||
    d1Mm === undefined ||
    d2Mm === null ||
    d2Mm === undefined ||
    Number.isNaN(d1Mm) ||
    Number.isNaN(d2Mm) ||
    d1Mm <= 0 ||
    d2Mm <= 0
  ) {
    return null;
  }
  const diff = Math.abs(d1Mm - d2Mm);
  const maxD = Math.max(d1Mm, d2Mm);
  return Math.round(((diff / maxD) * 100) * 10) / 10;
}

export function classifyPlagiocephalySeverity(diffMm: number | null): string {
  if (diffMm === null || Number.isNaN(diffMm)) return 'Sin evaluar';
  if (diffMm < 3) return 'Normal (< 3 mm)';
  if (diffMm <= 10) return 'Leve (3-10 mm)';
  if (diffMm <= 12) return 'Moderada (10-12 mm)';
  return 'Severa (> 12 mm)';
}

/**
 * Recalcula siempre al mostrar desde AP y BP / D1 y D2 (ignora la clasificación guardada).
 */
export function evaluateCranialMeasurements(
  cranial?: CranialMeasurements | null,
  stage: 'initial' | 'intermediate' | 'final' = 'initial'
): EvaluatedCranialStage {
  if (!cranial) {
    const emptyClass = classifyCephalicIndex(null);
    return {
      cephalicIndex: null,
      formattedIndex: 'Sin evaluar',
      classification: emptyClass,
      differenceMm: null,
      cvaiPercent: null,
      plagiocephalySeverity: 'Sin evaluar'
    };
  }

  const apMm =
    stage === 'initial'
      ? cranial.apMm
      : stage === 'intermediate'
      ? cranial.intermediateApMm
      : cranial.finalApMm;

  const bpMm =
    stage === 'initial'
      ? cranial.bpMm
      : stage === 'intermediate'
      ? cranial.intermediateBpMm
      : cranial.finalBpMm;

  const d1Mm =
    stage === 'initial'
      ? cranial.d1Mm
      : stage === 'intermediate'
      ? cranial.intermediateD1Mm
      : cranial.finalD1Mm;

  const d2Mm =
    stage === 'initial'
      ? cranial.d2Mm
      : stage === 'intermediate'
      ? cranial.intermediateD2Mm
      : cranial.finalD2Mm;

  const ci = calculateCephalicIndex(apMm, bpMm);
  const classification = classifyCephalicIndex(ci);
  const diff = computePlagiocephalyDifference(d1Mm, d2Mm);
  const cvai = computeCVAI(d1Mm, d2Mm);

  return {
    apMm,
    bpMm,
    cephalicIndex: ci,
    formattedIndex: ci !== null ? `${formatDecimalES(ci, 1)}%` : 'Sin evaluar',
    classification,
    d1Mm,
    d2Mm,
    differenceMm: diff,
    cvaiPercent: cvai,
    plagiocephalySeverity: classifyPlagiocephalySeverity(diff)
  };
}

import { ClinicalEvaluations, PatientAnamnesis, SPMEvaluationRecord } from '../types';
import { getSPMQuestions } from '../data/spmQuestionnaires';
import { calculatePatientAge } from './ageHelper';
import { evaluateHINE } from './hineHelper';
import { evaluateCranialMeasurements } from './cranialHelper';
import { resolveClinicalSPMForDisplay } from './spmScoringHelper';

export type ComparisonAgreementStatus = 'Coincide' | 'Difiere' | 'Sin datos para comparar';

export interface FamilyObservationComparisonRow {
  area: string;
  familyReportSummary: string;
  clinicalObservationSummary: string;
  status: ComparisonAgreementStatus;
  interpretationNote: string;
}

export interface FamilyObservationRelationResult {
  overallStatus: ComparisonAgreementStatus;
  rows: FamilyObservationComparisonRow[];
  plainLanguageExplanation: string;
  interventionSynthesis: string;
}

function classifyClinicalMotorDomain(
  score: number | undefined | null,
  thresholdGood: number = 3
): 'typical' | 'altered' | 'missing' {
  if (typeof score !== 'number' || Number.isNaN(score) || score <= 0) return 'missing';
  return score >= thresholdGood ? 'typical' : 'altered';
}

/**
 * Construye automáticamente la sección editable:
 * "Relación entre lo que informa la familia y lo observado en la evaluación"
 * Comparando puntajes normativos del SPM (hogar/aula) con hallazgos clínicos objetivos
 * (HINE, Da Fonseca BPM, Pilar Arnaiz, examen craneocervical y control postural/marcha),
 * sin inventar puntajes y evitando terminología prohibida.
 */
export function generateFamilyObservationRelation(params: {
  childName: string;
  birthDate?: string;
  anamnesis?: PatientAnamnesis | null;
  evaluations?: ClinicalEvaluations | null;
  spmRecords?: SPMEvaluationRecord[];
}): FamilyObservationRelationResult {
  const { childName, birthDate, anamnesis, evaluations, spmRecords } = params;
  const firstName = (childName || 'el/la usuario/a').split(' ')[0];
  const ageInfo = calculatePatientAge(birthDate);

  const spmDisplay = resolveClinicalSPMForDisplay({
    spmData: evaluations?.spmSensoryMeasure,
    ageMonths: ageInfo.totalMonths,
    questionsLookup: getSPMQuestions,
    spmRecords
  });

  const bpm = evaluations?.daFonsecaBpm;
  const arnaiz = evaluations?.psychomotorObservation;
  const hineSummary = evaluations?.hineExam ? evaluateHINE(evaluations.hineExam) : null;
  const cranialInitial = anamnesis?.cranialMeasurements
    ? evaluateCranialMeasurements(anamnesis.cranialMeasurements, 'initial')
    : null;

  const hasAnyClinicalExam = Boolean(
    bpm ||
      arnaiz ||
      (hineSummary && hineSummary.hasAnyData) ||
      (evaluations?.headAndTrunkControl && evaluations.headAndTrunkControl.trim()) ||
      (evaluations?.balanceSittingAndStanding && evaluations.balanceSittingAndStanding.trim()) ||
      (evaluations?.gaitObservation && evaluations.gaitObservation.trim()) ||
      (evaluations?.tonePattern && evaluations.tonePattern.trim())
  );

  const rows: FamilyObservationComparisonRow[] = [];

  // 1. Equilibrio, postura y control del movimiento (SPM BAL vs Clínica)
  const balT = spmDisplay.scales.BAL?.tScore ?? null;
  const balFamilyText =
    balT !== null
      ? `Equilibrio y Movimiento (BAL): T=${balT} (${spmDisplay.scales.BAL?.range})`
      : 'Sin puntaje T válido registrado en SPM (BAL)';

  let balClinicalText = 'Sin evaluación clínica postural/equilibrio registrada';
  let balClinState: 'typical' | 'altered' | 'missing' = 'missing';

  if (bpm?.equilibriumScore !== undefined) {
    balClinState = classifyClinicalMotorDomain(bpm.equilibriumScore, 3);
    balClinicalText = `Equilibrio BPM Da Fonseca: ${bpm.equilibriumScore}/4 (${bpm.equilibriumScore >= 3 ? 'funcional' : 'requiere apoyo en estabilidad'})`;
  } else if (hineSummary?.isComplete && hineSummary.totalScore !== null) {
    const postScore = hineSummary.sections.posture.score;
    balClinState = hineSummary.totalScore >= 73 ? 'typical' : 'altered';
    balClinicalText = `HINE Global ${hineSummary.totalScore}/78 (Postura ${postScore ?? '—'}/18): ${hineSummary.riskLabel}`;
  } else if (arnaiz?.posturesFrequent || arnaiz?.toneQuality || evaluations?.balanceSittingAndStanding) {
    const text = [arnaiz?.posturesFrequent, evaluations?.balanceSittingAndStanding].filter(Boolean).join(' · ');
    const lowFlag = /inestable|apoyo|hipoton|torpe|dificultad|cae|desequilibrio/i.test(text);
    balClinState = lowFlag ? 'altered' : 'typical';
    balClinicalText = text || 'Observación postural en sesión';
  }

  rows.push(
    buildComparisonRow(
      'Equilibrio, postura y control del movimiento',
      balT,
      balFamilyText,
      balClinState,
      balClinicalText,
      firstName
    )
  );

  // 2. Conciencia corporal, tono y regulación de la fuerza (SPM BOD vs BPM Tonicidad/Noción corporal / Arnaiz / HINE Tono)
  const bodT = spmDisplay.scales.BOD?.tScore ?? null;
  const bodFamilyText =
    bodT !== null
      ? `Conciencia Corporal (BOD): T=${bodT} (${spmDisplay.scales.BOD?.range})`
      : 'Sin puntaje T válido registrado en SPM (BOD)';

  let bodClinicalText = 'Sin evaluación de tono o esquema corporal registrada';
  let bodClinState: 'typical' | 'altered' | 'missing' = 'missing';

  if (bpm?.bodyNotionScore !== undefined || bpm?.tonicityScore !== undefined) {
    const avg =
      bpm.bodyNotionScore && bpm.tonicityScore
        ? (bpm.bodyNotionScore + bpm.tonicityScore) / 2
        : bpm.bodyNotionScore || bpm.tonicityScore || 0;
    bodClinState = classifyClinicalMotorDomain(avg, 3);
    bodClinicalText = `BPM Noción Corporal ${bpm.bodyNotionScore ?? '—'}/4 · Tonicidad ${bpm.tonicityScore ?? '—'}/4`;
  } else if (hineSummary?.sections.tone.isComplete && hineSummary.sections.tone.score !== null) {
    const toneScore = hineSummary.sections.tone.score;
    bodClinState = toneScore >= 20 ? 'typical' : 'altered';
    bodClinicalText = `Tono muscular HINE: ${toneScore}/24`;
  } else if (arnaiz?.toneQuality || evaluations?.tonePattern) {
    const txt = [arnaiz?.toneQuality, evaluations?.tonePattern].filter(Boolean).join(' · ');
    const flag = /hipot|hipert|fluct|paraton|brusco|fuerza excesiva/i.test(txt);
    bodClinState = flag ? 'altered' : 'typical';
    bodClinicalText = txt;
  }

  rows.push(
    buildComparisonRow(
      'Conciencia corporal, tono y graduación de fuerza',
      bodT,
      bodFamilyText,
      bodClinState,
      bodClinicalText,
      firstName
    )
  );

  // 3. Planificación motora y uso funcional de objetos (SPM PLA vs Praxias BPM / Arnaiz Objetos)
  const plaT = spmDisplay.scales.PLA?.tScore ?? null;
  const plaFamilyText =
    plaT !== null
      ? `Planificación e Ideas / Praxis (PLA): T=${plaT} (${spmDisplay.scales.PLA?.range})`
      : 'Sin puntaje T válido registrado en SPM (PLA)';

  let plaClinicalText = 'Sin evaluación de praxias o uso de objetos registrada';
  let plaClinState: 'typical' | 'altered' | 'missing' = 'missing';

  if (bpm?.globalPraxiaScore !== undefined || bpm?.finePraxiaScore !== undefined) {
    const pAvg =
      bpm.globalPraxiaScore && bpm.finePraxiaScore
        ? (bpm.globalPraxiaScore + bpm.finePraxiaScore) / 2
        : bpm.globalPraxiaScore || bpm.finePraxiaScore || 0;
    plaClinState = classifyClinicalMotorDomain(pAvg, 3);
    plaClinicalText = `Praxia Global ${bpm.globalPraxiaScore ?? '—'}/4 · Praxia Fina ${bpm.finePraxiaScore ?? '—'}/4 · Esp.-Temp. ${bpm.spatialTemporalScore ?? '—'}/4`;
  } else if (arnaiz?.objectUsage || arnaiz?.movementsFrequent) {
    const txt = [arnaiz.objectUsage, arnaiz.movementsQuality].filter(Boolean).join(' · ');
    const flag = /estereotip|impulsiv|difícil|rígid|torpe|repetitiv/i.test(txt);
    plaClinState = flag ? 'altered' : 'typical';
    plaClinicalText = txt;
  } else if (evaluations?.gaitObservation || evaluations?.transferAbility) {
    const txt = [evaluations.gaitObservation, evaluations.transferAbility].filter(Boolean).join(' · ');
    if (txt.trim()) {
      plaClinState = /dificultad|alterad|apoyo|compens/i.test(txt) ? 'altered' : 'typical';
      plaClinicalText = txt;
    }
  }

  rows.push(
    buildComparisonRow(
      'Planificación motriz y organización de secuencias de juego',
      plaT,
      plaFamilyText,
      plaClinState,
      plaClinicalText,
      firstName
    )
  );

  // 4. Participación social y respuesta visual/auditiva/táctil (SPM SOC/VIS/HEA/TOU vs Vínculo/Observación)
  const socT = spmDisplay.scales.SOC?.tScore ?? null;
  const stT = spmDisplay.scales.ST?.tScore ?? null;
  const domSensoryT = [socT, stT, spmDisplay.scales.VIS?.tScore ?? null, spmDisplay.scales.HEA?.tScore ?? null, spmDisplay.scales.TOU?.tScore ?? null].filter(
    (v): v is number => typeof v === 'number'
  );
  const maxSensoryT = domSensoryT.length > 0 ? Math.max(...domSensoryT) : null;
  const sensFamilyParts = [
    stT !== null ? `Total Sensorial (ST) T=${stT}` : null,
    socT !== null ? `Social (SOC) T=${socT}` : null,
    spmDisplay.scales.TOU?.tScore !== null ? `Tacto T=${spmDisplay.scales.TOU?.tScore}` : null,
    spmDisplay.scales.HEA?.tScore !== null ? `Audición T=${spmDisplay.scales.HEA?.tScore}` : null,
    spmDisplay.scales.VIS?.tScore !== null ? `Visión T=${spmDisplay.scales.VIS?.tScore}` : null
  ].filter(Boolean);

  let relClinicalText = 'Sin registro de interacción o respuesta conductual en sesión';
  let relClinState: 'typical' | 'altered' | 'missing' = 'missing';

  if (arnaiz?.adultRelation || arnaiz?.companionsRelation) {
    const txt = [arnaiz.adultRelation, arnaiz.companionsRelation].filter(Boolean).join(' · ');
    const flag = /ignora|rechaza|aislad|evita|llanto|desregul/i.test(txt);
    relClinState = flag ? 'altered' : 'typical';
    relClinicalText = txt;
  } else if (hineSummary?.hasAnyData && (evaluations?.hineExam?.behaviorSocialOrientation || evaluations?.hineExam?.cranialNervesScore)) {
    const beh = evaluations?.hineExam?.behaviorSocialOrientation;
    const cn = hineSummary.sections.cranialNerves.score;
    relClinState = (beh !== undefined && beh <= 3) || (cn !== null && cn < 12) ? 'altered' : 'typical';
    relClinicalText = `Orientación social y pares craneales HINE (${cn ?? '—'}/15)`;
  } else if (cranialInitial?.cephalicIndex !== null || anamnesis?.currentMotorStatus) {
    const txt = anamnesis?.currentMotorStatus || evaluations?.gaitObservation || evaluations?.sensoryProfile || '';
    if (txt.trim()) {
      relClinState = /rechazo|molest|llanto|dificultad|irrita/i.test(txt) ? 'altered' : 'typical';
      relClinicalText = txt;
    }
  }

  rows.push(
    buildComparisonRow(
      'Regulación sensoriomotriz, interacción y respuesta al entorno',
      maxSensoryT,
      sensFamilyParts.length > 0 ? sensFamilyParts.join(' · ') : 'Sin puntajes T sensoriales/sociales registrados',
      relClinState,
      relClinicalText,
      firstName
    )
  );

  // Determine overall status strictly from comparable rows
  const comparableRows = rows.filter((r) => r.status !== 'Sin datos para comparar');
  let overallStatus: ComparisonAgreementStatus = 'Sin datos para comparar';
  if (comparableRows.length > 0) {
    const diffCount = comparableRows.filter((r) => r.status === 'Difiere').length;
    overallStatus = diffCount > 0 ? 'Difiere' : 'Coincide';
  }

  // Plain-language narrative for family
  let plainLanguageExplanation = '';
  let interventionSynthesis = '';

  if (!spmDisplay.hasData && !hasAnyClinicalExam) {
    plainLanguageExplanation = `Aún no se registran cuestionarios SPM completos ni hallazgos motores comparables para ${firstName}. Una vez que la familia complete el cuestionario y se realice la evaluación kinésica, aquí aparecerá la comparación entre ambos entornos.`;
    interventionSynthesis = `Pendiente de completar evaluación clínica y cuestionario familiar para definir la relación entre el desempeño en casa y el trabajo psicomotriz en sala.`;
  } else if (!spmDisplay.hasData) {
    plainLanguageExplanation = `Se cuenta con hallazgos clínicos de la sesión kinésica de ${firstName}, pero aún no se ha registrado un cuestionario SPM válido por parte de la familia (o sus puntajes están incompletos).`;
    interventionSynthesis = `Aplicar o completar el cuestionario SPM correspondiente a la edad de ${firstName} permitirá contrastar lo observado en consulta con las rutinas cotidianas del hogar.`;
  } else if (!hasAnyClinicalExam) {
    plainLanguageExplanation = `La familia ya entregó información relevante a través del cuestionario SPM (${spmDisplay.formTitle}), la cual servirá de guía para observar en sala el movimiento, el tono muscular y el juego espontáneo de ${firstName}.`;
    interventionSynthesis = `Realizar el registro de evaluación motora y psicomotriz en consulta para contrastar los desafíos cotidianos referidos por la familia con el desempeño clínico directo.`;
  } else {
    const coincided = comparableRows.filter((r) => r.status === 'Coincide');
    const differed = comparableRows.filter((r) => r.status === 'Difiere');

    const parts: string[] = [];
    if (coincided.length > 0) {
      parts.push(
        `En ${coincided.map((r) => r.area.toLowerCase()).join(', ')}, lo que observa la familia en el día a día coincide directamente con lo evaluado en sala kinésica.`
      );
    }
    if (differed.length > 0) {
      parts.push(
        `En ${differed.map((r) => r.area.toLowerCase()).join(' y ')}, se aprecia una diferencia natural entre el cuestionario familiar y la observación clínica en un entorno estructurado: en casa hay múltiples estímulos simultáneos o rutinas cambiantes, mientras que en consulta el juego guiado uno-a-uno ayuda a organizar mejor la respuesta motora.`
      );
    }
    if (parts.length === 0) {
      parts.push(
        `Los resultados registrados muestran concordancia parcial entre la percepción familiar y el desempeño psicomotriz observado en evaluación.`
      );
    }
    plainLanguageExplanation = parts.join(' ');

    const challengedAreas = comparableRows.filter(
      (r) =>
        (r.familyReportSummary.includes('Moderadas') ||
          r.familyReportSummary.includes('Severas') ||
          r.status === 'Difiere') &&
        r.area
    );

    interventionSynthesis =
      challengedAreas.length > 0
        ? `Síntesis para la intervención: Se priorizará el trabajo psicomotriz y kinésico en ${challengedAreas
            .map((a) => a.area.toLowerCase())
            .slice(0, 3)
            .join(', ')}, articulando ejercicios lúdicos en sala con estrategias prácticas para que ${firstName} transfiera estas habilidades al hogar.`
        : `Síntesis para la intervención: Tanto la familia como la evaluación clínica reflejan una base psicomotriz favorable para ${firstName}; la intervención se enfocará en potenciar la coordinación, autonomía y disfrute del movimiento acorde a su etapa.`;
  }

  return {
    overallStatus,
    rows,
    plainLanguageExplanation,
    interventionSynthesis
  };
}

function buildComparisonRow(
  area: string,
  tScore: number | null,
  familyReportSummary: string,
  clinState: 'typical' | 'altered' | 'missing',
  clinicalObservationSummary: string,
  firstName: string
): FamilyObservationComparisonRow {
  if (tScore === null || clinState === 'missing') {
    return {
      area,
      familyReportSummary,
      clinicalObservationSummary,
      status: 'Sin datos para comparar',
      interpretationNote:
        tScore === null && clinState === 'missing'
          ? 'Requiere completar ambos registros.'
          : tScore === null
          ? 'Falta puntaje T válido del cuestionario familiar/escolar.'
          : 'Falta dato clínico comparable de la evaluación en sala.'
    };
  }

  const famAltered = tScore >= 60;
  const clinAltered = clinState === 'altered';

  if (famAltered === clinAltered) {
    return {
      area,
      familyReportSummary,
      clinicalObservationSummary,
      status: 'Coincide',
      interpretationNote: famAltered
        ? `Tanto la familia como la evaluación clínica detectan necesidad de apoyo en ${area.toLowerCase()} para ${firstName}.`
        : `Tanto en casa como en evaluación clínica ${firstName} muestra un desempeño acorde y funcional.`
    };
  }

  return {
    area,
    familyReportSummary,
    clinicalObservationSummary,
    status: 'Difiere',
    interpretationNote: famAltered
      ? `La familia percibe mayor exigencia en el hogar/entorno cotidiano, mientras que en consulta ${firstName} compensa mejor con apoyo uno-a-uno.`
      : `En casa la familia lo percibe sin mayores alertas, mientras que en evaluación clínica específica se observan signos motores a fortalecer.`
  };
}

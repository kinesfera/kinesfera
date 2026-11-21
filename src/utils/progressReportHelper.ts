import {
  ClinicalEvaluations,
  CranialMeasurements,
  HineEvaluationRecord,
  PatientAnamnesis,
  ProgressChartSeries,
  ProgressMetricRow,
  ProgressNote,
  ProgressOutcomeStatus,
  ProgressReportRecord,
  SPMEvaluationRecord,
  User
} from '../types';
import { calculatePatientAge, formatDateDMY } from './ageHelper';
import { evaluateCranialMeasurements, formatDecimalES } from './cranialHelper';
import { evaluateHINE } from './hineHelper';
import { resolveClinicalSPMForDisplay } from './spmScoringHelper';
import { getSPMQuestions } from '../data/spmQuestionnaires';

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
  if (currentNum === null) {
    return {
      changeLabel: 'Sin datos para comparar',
      direction: 'equal',
      clinicalOutcome: 'igual'
    };
  }
  const baseline = initialNum !== null ? initialNum : previousNum;
  if (baseline === null) {
    return {
      changeLabel: 'Registro base inicial',
      direction: 'equal',
      clinicalOutcome: 'igual'
    };
  }

  const diff = Number((currentNum - baseline).toFixed(1));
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
    const distBase = Math.abs(baseline - 80);
    const distCurr = Math.abs(currentNum - 80);
    if (Math.abs(distCurr - distBase) < 0.3) clinicalOutcome = 'igual';
    else clinicalOutcome = distCurr < distBase ? 'mejora' : 'retroceso';
  }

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
      curr: { ic: null as number | null, diff: null as number | null, cvai: null as number | null, rotR: null as number | null, rotL: null as number | null }
    };
  }

  const evalInit = evaluateCranialMeasurements(c, 'initial');
  const evalInter = evaluateCranialMeasurements(c, 'intermediate');
  const evalFinal = evaluateCranialMeasurements(c, 'final');

  const hasCranialStageData = (ev: typeof evalInit) =>
    ev.cephalicIndex !== null || ev.differenceMm !== null || ev.cvaiPercent !== null;

  const currEval = hasCranialStageData(evalFinal)
    ? evalFinal
    : hasCranialStageData(evalInter)
    ? evalInter
    : evalInit;

  const cExt = c as CranialMeasurements & {
    cervicalRomRightDegIntermediate?: number;
    cervicalRomLeftDegIntermediate?: number;
  };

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
      ic: currEval.cephalicIndex,
      diff: currEval.differenceMm,
      cvai: currEval.cvaiPercent,
      rotR:
        typeof c.cervicalRomRightDegFinal === 'number'
          ? c.cervicalRomRightDegFinal
          : typeof cExt.cervicalRomRightDegIntermediate === 'number'
          ? cExt.cervicalRomRightDegIntermediate
          : typeof c.cervicalRomRightDegInitial === 'number'
          ? c.cervicalRomRightDegInitial
          : null,
      rotL:
        typeof c.cervicalRomLeftDegFinal === 'number'
          ? c.cervicalRomLeftDegFinal
          : typeof cExt.cervicalRomLeftDegIntermediate === 'number'
          ? cExt.cervicalRomLeftDegIntermediate
          : typeof c.cervicalRomLeftDegInitial === 'number'
          ? c.cervicalRomLeftDegInitial
          : null
    }
  };
}

export function buildProgressReportDraft(params: {
  patient: User;
  anamnesis?: PatientAnamnesis | null;
  evaluations?: ClinicalEvaluations | null;
  progressNotes: ProgressNote[];
  hineHistory?: HineEvaluationRecord[];
  spmRecords?: SPMEvaluationRecord[];
  previousReports?: ProgressReportRecord[];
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
    hineHistory = [],
    spmRecords = [],
    previousReports = [],
    clinicianName = 'Aldo Olivares Araya',
    clinicianSpecialty = 'Kinesiología Pediátrica y Psicomotricidad',
    clinicianRegistry = 'SIS 515956',
    institution = 'Centro Clínico Kinesfera'
  } = params;

  const todayISO = new Date().toISOString().slice(0, 10);
  const fullName = `${patient.firstName} ${patient.lastName || ''}`.trim();
  const ageInfo = calculatePatientAge(patient.birthDate);

  const patientNotes = [...progressNotes]
    .filter(n => n.patientId === patient.id)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const sortedPrevReports = [...previousReports]
    .filter(r => r.patientId === patient.id)
    .sort((a, b) => (b.createdDate || '').localeCompare(a.createdDate || ''));

  const latestPrevReport = sortedPrevReports[0] || null;
  const interval = Math.max(1, Number(patient.progressReportIntervalSessions) || 10);
  const sessionsCompleted = patientNotes.length;

  // Attendance calculation from registered notes (using attendanceStatus if present; never fabricate fake absences)
  const notesWithAttendance = patientNotes.filter(n => Boolean((n as any).attendanceStatus));
  let attendancePercent = 0;
  if (notesWithAttendance.length > 0) {
    const attended = notesWithAttendance.filter(n => (n as any).attendanceStatus === 'presente').length;
    attendancePercent = Math.round((attended / notesWithAttendance.length) * 100);
  } else if (sessionsCompleted > 0) {
    attendancePercent = 100;
  }

  const prevMetricMap = new Map<string, ProgressMetricRow>();
  if (latestPrevReport) {
    latestPrevReport.tables.forEach(row => prevMetricMap.set(row.id, row));
  }

  const rows: ProgressMetricRow[] = [];
  const charts: ProgressChartSeries[] = [];

  // --------------------------------------------------------------------------
  // 1. MEDIDAS CRANEALES Y RANGOS CERVICALES (solo si existen medidas registradas)
  // --------------------------------------------------------------------------
  const cranial = anamnesis?.cranialMeasurements;
  const cranialStages = extractCranialStageValues(cranial);
  const hasCranialData =
    cranialStages.curr.ic !== null ||
    cranialStages.curr.diff !== null ||
    cranialStages.curr.cvai !== null;

  if (hasCranialData) {
    if (cranialStages.init.ic !== null || cranialStages.curr.ic !== null) {
      const prevIc = cranialStages.inter.ic ?? (prevMetricMap.get('cranial_ic')?.currentValue ? parseFloat(prevMetricMap.get('cranial_ic')!.currentValue.replace(',', '.')) : null);
      const delta = makeDeltaMeta(cranialStages.init.ic, prevIc, cranialStages.curr.ic, 'target-80', '%');
      rows.push({
        id: 'cranial_ic',
        domain: 'craneal',
        metricLabel: 'Índice Cefálico (IC = BP / AP × 100)',
        unit: '%',
        initialValue: cranialStages.init.ic !== null ? `${formatDecimalES(cranialStages.init.ic, 1)}%` : 'Sin registro',
        previousValue: prevIc !== null ? `${formatDecimalES(prevIc, 1)}%` : '—',
        currentValue: cranialStages.curr.ic !== null ? `${formatDecimalES(cranialStages.curr.ic, 1)}%` : 'Sin registro',
        ...delta
      });
    }

    if (cranialStages.init.diff !== null || cranialStages.curr.diff !== null) {
      const prevDiff = cranialStages.inter.diff ?? (prevMetricMap.get('cranial_diff')?.currentValue ? parseFloat(prevMetricMap.get('cranial_diff')!.currentValue.replace(',', '.')) : null);
      const delta = makeDeltaMeta(cranialStages.init.diff, prevDiff, cranialStages.curr.diff, 'lower-better', ' mm');
      rows.push({
        id: 'cranial_diff',
        domain: 'craneal',
        metricLabel: 'Diferencia Diagonal Craneal (D1 − D2)',
        unit: 'mm',
        initialValue: cranialStages.init.diff !== null ? `${formatDecimalES(cranialStages.init.diff, 1)} mm` : 'Sin registro',
        previousValue: prevDiff !== null ? `${formatDecimalES(prevDiff, 1)} mm` : '—',
        currentValue: cranialStages.curr.diff !== null ? `${formatDecimalES(cranialStages.curr.diff, 1)} mm` : 'Sin registro',
        ...delta
      });
    }

    if (cranialStages.init.cvai !== null || cranialStages.curr.cvai !== null) {
      const prevCvai = cranialStages.inter.cvai ?? (prevMetricMap.get('cranial_cvai')?.currentValue ? parseFloat(prevMetricMap.get('cranial_cvai')!.currentValue.replace(',', '.')) : null);
      const delta = makeDeltaMeta(cranialStages.init.cvai, prevCvai, cranialStages.curr.cvai, 'lower-better', '%');
      rows.push({
        id: 'cranial_cvai',
        domain: 'craneal',
        metricLabel: 'Índice de Asimetría Craneal (CVAI)',
        unit: '%',
        initialValue: cranialStages.init.cvai !== null ? `${formatDecimalES(cranialStages.init.cvai, 1)}%` : 'Sin registro',
        previousValue: prevCvai !== null ? `${formatDecimalES(prevCvai, 1)}%` : '—',
        currentValue: cranialStages.curr.cvai !== null ? `${formatDecimalES(cranialStages.curr.cvai, 1)}%` : 'Sin registro',
        ...delta
      });
    }

    charts.push({
      id: 'chart_cranial',
      title: 'Evolución Craneal: Simetría e Índice Cefálico',
      chartType: 'line',
      unit: '% / mm',
      higherIsBetter: false,
      points: [
        ...(cranialStages.curr.ic !== null
          ? [{ label: 'IC (%)', initialNumeric: cranialStages.init.ic, previousNumeric: cranialStages.inter.ic, currentNumeric: cranialStages.curr.ic }]
          : []),
        ...(cranialStages.curr.cvai !== null
          ? [{ label: 'CVAI (%)', initialNumeric: cranialStages.init.cvai, previousNumeric: cranialStages.inter.cvai, currentNumeric: cranialStages.curr.cvai }]
          : []),
        ...(cranialStages.curr.diff !== null
          ? [{ label: 'Asimetría (mm)', initialNumeric: cranialStages.init.diff, previousNumeric: cranialStages.inter.diff, currentNumeric: cranialStages.curr.diff }]
          : [])
      ],
      parentExplanation:
        'Valores más bajos en CVAI y diferencia diagonal (mm) muestran una cabecita cada vez más simétrica; en Índice Cefálico el objetivo es acercarse al rango armónico (75%–85%).'
    });
  }

  // Cervical ROM
  if (cranialStages.curr.rotR !== null || cranialStages.curr.rotL !== null) {
    if (cranialStages.curr.rotR !== null) {
      const deltaR = makeDeltaMeta(cranialStages.init.rotR, cranialStages.inter.rotR, cranialStages.curr.rotR, 'higher-better', '°');
      rows.push({
        id: 'cervical_rot_r',
        domain: 'cervical',
        metricLabel: 'Rotación Cervical Activa Derecha',
        unit: '°',
        initialValue: cranialStages.init.rotR !== null ? `${cranialStages.init.rotR}°` : 'Sin registro',
        previousValue: cranialStages.inter.rotR !== null ? `${cranialStages.inter.rotR}°` : '—',
        currentValue: `${cranialStages.curr.rotR}°`,
        ...deltaR
      });
    }
    if (cranialStages.curr.rotL !== null) {
      const deltaL = makeDeltaMeta(cranialStages.init.rotL, cranialStages.inter.rotL, cranialStages.curr.rotL, 'higher-better', '°');
      rows.push({
        id: 'cervical_rot_l',
        domain: 'cervical',
        metricLabel: 'Rotación Cervical Activa Izquierda',
        unit: '°',
        initialValue: cranialStages.init.rotL !== null ? `${cranialStages.init.rotL}°` : 'Sin registro',
        previousValue: cranialStages.inter.rotL !== null ? `${cranialStages.inter.rotL}°` : '—',
        currentValue: `${cranialStages.curr.rotL}°`,
        ...deltaL
      });
    }

    if (charts.length < 4) {
      charts.push({
        id: 'chart_cervical',
        title: 'Movilidad Cervical Activa (Antes vs. Ahora)',
        chartType: 'bar',
        unit: '°',
        higherIsBetter: true,
        points: [
          { label: 'Rotación Derecha', initialNumeric: cranialStages.init.rotR, previousNumeric: cranialStages.inter.rotR, currentNumeric: cranialStages.curr.rotR },
          { label: 'Rotación Izquierda', initialNumeric: cranialStages.init.rotL, previousNumeric: cranialStages.inter.rotL, currentNumeric: cranialStages.curr.rotL }
        ],
        parentExplanation:
          'Mayor ángulo de giro hacia ambos lados significa que su cuello está más libre y simétrico para mirar, jugar y girar sin preferencia postural.'
      });
    }
  }

  // --------------------------------------------------------------------------
  // 2. HINE (para lactantes o historial HINE registrado)
  // --------------------------------------------------------------------------
  const sortedHineAsc = [...hineHistory].sort((a, b) => (a.evaluationDate || '').localeCompare(b.evaluationDate || ''));
  const firstHineRec = sortedHineAsc[0] || null;
  const prevHineRec = sortedHineAsc.length >= 3 ? sortedHineAsc[sortedHineAsc.length - 2] : (sortedHineAsc.length === 2 ? sortedHineAsc[0] : null);
  const currHineObj = sortedHineAsc[sortedHineAsc.length - 1]?.hine || evaluations?.hineExam || null;
  const firstHineEval = firstHineRec ? evaluateHINE(firstHineRec.hine) : (currHineObj ? evaluateHINE(currHineObj) : null);
  const prevHineEval = prevHineRec ? evaluateHINE(prevHineRec.hine) : null;
  const currHineEval = currHineObj ? evaluateHINE(currHineObj) : null;

  if (currHineEval?.hasAnyData) {
    const globalInit = firstHineEval?.totalScore ?? null;
    const globalPrev = prevHineEval?.totalScore ?? null;
    const globalCurr = currHineEval.totalScore;
    const deltaGlobal = makeDeltaMeta(globalInit, globalPrev, globalCurr, 'higher-better', ' pts');
    rows.push({
      id: 'hine_global',
      domain: 'hine',
      metricLabel: 'HINE Puntaje Global (/78)',
      unit: 'pts',
      initialValue: globalInit !== null ? `${globalInit}/78` : 'Incompleto',
      previousValue: globalPrev !== null ? `${globalPrev}/78` : '—',
      currentValue: globalCurr !== null ? `${globalCurr}/78` : `${currHineEval.answeredItems}/26 ítems`,
      ...deltaGlobal
    });

    const secPairs: Array<{ key: keyof typeof currHineEval.sections; label: string }> = [
      { key: 'cranialNerves', label: 'HINE Nervios Craneales (/15)' },
      { key: 'posture', label: 'HINE Postura (/18)' },
      { key: 'movements', label: 'HINE Movimientos (/6)' },
      { key: 'tone', label: 'HINE Tono (/24)' },
      { key: 'reflexesAndReactions', label: 'HINE Reflejos y Reacciones (/15)' }
    ];
    secPairs.forEach(sp => {
      const iVal = firstHineEval?.sections[sp.key]?.score ?? null;
      const pVal = prevHineEval?.sections[sp.key]?.score ?? null;
      const cVal = currHineEval.sections[sp.key]?.score ?? null;
      if (iVal !== null || cVal !== null) {
        const d = makeDeltaMeta(iVal, pVal, cVal, 'higher-better', ' pts');
        rows.push({
          id: `hine_${String(sp.key)}`,
          domain: 'hine',
          metricLabel: sp.label,
          unit: 'pts',
          initialValue: iVal !== null ? `${iVal}` : '—',
          previousValue: pVal !== null ? `${pVal}` : '—',
          currentValue: cVal !== null ? `${cVal}` : '—',
          ...d
        });
      }
    });

    if (charts.length < 4 && (globalInit !== null || globalCurr !== null)) {
      charts.push({
        id: 'chart_hine',
        title: 'Evolución Neurológica Temprana (HINE por Áreas)',
        chartType: 'bar',
        unit: 'pts',
        higherIsBetter: true,
        points: secPairs
          .filter(sp => currHineEval.sections[sp.key].score !== null)
          .map(sp => ({
            label: sp.label.replace('HINE ', '').replace(/ \(\/\d+\)/, ''),
            initialNumeric: firstHineEval?.sections[sp.key]?.score ?? null,
            previousNumeric: prevHineEval?.sections[sp.key]?.score ?? null,
            currentNumeric: currHineEval.sections[sp.key]?.score ?? null
          })),
        parentExplanation:
          'En el examen HINE, puntajes más altos reflejan una maduración neurológica y control postural más sólido acorde a los meses del bebé.'
      });
    }
  }

  // --------------------------------------------------------------------------
  // 3. COMPONENTES PSICOMOTRICES (Da Fonseca BPM o Desempeño por Área en Sesiones)
  // --------------------------------------------------------------------------
  const bpm = evaluations?.daFonsecaBpm;
  if (bpm && typeof bpm.totalScore === 'number') {
    const bpmFields: Array<{ id: string; label: string; score?: number }> = [
      { id: 'bpm_tonicity', label: 'BPM Tonicidad (1–4)', score: bpm.tonicityScore },
      { id: 'bpm_equilibrium', label: 'BPM Equilibrio (1–4)', score: bpm.equilibriumScore },
      { id: 'bpm_laterality', label: 'BPM Lateralidad (1–4)', score: bpm.lateralityScore },
      { id: 'bpm_body_notion', label: 'BPM Noción del Cuerpo (1–4)', score: bpm.bodyNotionScore },
      { id: 'bpm_spatial', label: 'BPM Espacio-Temporal (1–4)', score: bpm.spatialTemporalScore },
      { id: 'bpm_global_praxia', label: 'BPM Praxia Global (1–4)', score: bpm.globalPraxiaScore },
      { id: 'bpm_fine_praxia', label: 'BPM Praxia Fina (1–4)', score: bpm.finePraxiaScore }
    ];

    bpmFields.forEach(f => {
      if (typeof f.score !== 'number') return;
      const prevRow = prevMetricMap.get(f.id);
      const initNum = prevRow?.initialValue ? parseFloat(prevRow.initialValue) : f.score;
      const prevNum = prevRow?.currentValue ? parseFloat(prevRow.currentValue) : null;
      const delta = makeDeltaMeta(Number.isFinite(initNum) ? initNum : f.score, prevNum, f.score, 'higher-better', ' pts');
      rows.push({
        id: f.id,
        domain: 'psicomotriz',
        metricLabel: f.label,
        unit: 'pts',
        initialValue: Number.isFinite(initNum) ? `${initNum}/4` : `${f.score}/4`,
        previousValue: prevNum !== null && Number.isFinite(prevNum) ? `${prevNum}/4` : '—',
        currentValue: `${f.score}/4`,
        ...delta
      });
    });

    if (charts.length < 4) {
      charts.push({
        id: 'chart_bpm',
        title: 'Perfil Psicomotor (Factores de Da Fonseca 1–4)',
        chartType: 'bar',
        unit: 'pts',
        higherIsBetter: true,
        points: bpmFields
          .filter(f => typeof f.score === 'number')
          .map(f => {
            const prevRow = prevMetricMap.get(f.id);
            const initVal = prevRow?.initialValue ? parseFloat(prevRow.initialValue) : f.score!;
            const prevVal = prevRow?.currentValue ? parseFloat(prevRow.currentValue) : null;
            return {
              label: f.label.replace('BPM ', '').replace(' (1–4)', ''),
              initialNumeric: Number.isFinite(initVal) ? initVal : f.score!,
              previousNumeric: prevVal !== null && Number.isFinite(prevVal) ? prevVal : null,
              currentNumeric: f.score!
            };
          }),
        parentExplanation:
          'Cada barra muestra del 1 al 4 cómo está coordinando su cuerpo, equilibrio y destrezas motoras; acercarse a 3 y 4 indica mayor seguridad y autonomía.'
      });
    }
  }

  // --------------------------------------------------------------------------
  // 4. SPM-2 (Exploración y Respuesta a Estímulos, solo escalas registradas)
  // --------------------------------------------------------------------------
  const sortedSpmAsc = [...spmRecords].sort((a, b) => (a.evaluationDate || '').localeCompare(b.evaluationDate || ''));
  const firstSpmDisp = sortedSpmAsc.length >= 2
    ? resolveClinicalSPMForDisplay({
        ageMonths: ageInfo.totalMonths,
        questionsLookup: getSPMQuestions,
        spmRecords: [sortedSpmAsc[0]]
      })
    : null;
  const currSpmDisp = resolveClinicalSPMForDisplay({
    spmData: evaluations?.spmSensoryMeasure,
    ageMonths: ageInfo.totalMonths,
    questionsLookup: getSPMQuestions,
    spmRecords: sortedSpmAsc.length > 0 ? [sortedSpmAsc[sortedSpmAsc.length - 1]] : []
  });

  if (currSpmDisp.hasData) {
    const spmKeys: Array<'ST' | 'BAL' | 'BOD' | 'TOU' | 'PLA' | 'SOC'> = ['ST', 'BAL', 'BOD', 'TOU', 'PLA', 'SOC'];
    const spmChartPts: ProgressChartSeries['points'] = [];

    spmKeys.forEach(k => {
      const currSc = currSpmDisp.scales[k];
      if (!currSc || typeof currSc.tScore !== 'number') return;
      const currT: number = currSc.tScore;
      const prevRow = prevMetricMap.get(`spm_${k}`);
      const firstT = firstSpmDisp?.scales[k]?.tScore;
      const parsedPrevInit = prevRow?.initialValue ? parseFloat(prevRow.initialValue) : NaN;
      const initNum: number =
        typeof firstT === 'number' && Number.isFinite(firstT)
          ? firstT
          : Number.isFinite(parsedPrevInit)
          ? parsedPrevInit
          : currT;
      const parsedPrevCurr = prevRow?.currentValue ? parseFloat(prevRow.currentValue) : NaN;
      const prevNum: number | null = Number.isFinite(parsedPrevCurr) ? parsedPrevCurr : null;
      // En SPM T-Score: MENOR puntaje T (acercarse a 40-59T) significa MENOS dificultad -> lower-better
      const delta = makeDeltaMeta(initNum, prevNum, currT, 'lower-better', 'T');
      rows.push({
        id: `spm_${k}`,
        domain: 'spm',
        metricLabel: `SPM-2 ${currSc.label}`,
        unit: 'T',
        initialValue: `${initNum} T`,
        previousValue: prevNum !== null ? `${prevNum} T` : '—',
        currentValue: `${currT} T (${currSc.range})`,
        ...delta
      });
      spmChartPts.push({
        label: k,
        initialNumeric: initNum,
        previousNumeric: prevNum,
        currentNumeric: currT
      });
    });

    if (charts.length < 4 && spmChartPts.length > 0) {
      charts.push({
        id: 'chart_spm',
        title: 'Perfil de Exploración de Estímulos (SPM-2 Puntaje T)',
        chartType: 'bar',
        unit: 'T',
        higherIsBetter: false,
        points: spmChartPts,
        parentExplanation:
          'En este cuestionario, bajar hacia el rango 40–59 T indica una respuesta cada vez más cómoda y regulada frente a estímulos cotidianos.'
      });
    }
  }

  // --------------------------------------------------------------------------
  // 5. EVOLUCIÓN EN SESIONES REGISTRADAS (según áreas evaluadas al cierre de sesión)
  // --------------------------------------------------------------------------
  const notesWithOutcomes = patientNotes.filter(
    n => n.areaOutcomes && n.areaOutcomes.length > 0
  );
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
    const prevN = notesWithOutcomes.length >= 3 ? notesWithOutcomes[notesWithOutcomes.length - 2] : firstN;
    const lastN = notesWithOutcomes[notesWithOutcomes.length - 1];
    charts.push({
      id: 'chart_sessions_trend',
      title: 'Evolución en Sesiones Clínicas (Desempeño por Áreas)',
      chartType: 'line',
      unit: '%',
      higherIsBetter: true,
      points: [
        {
          label: 'Índice de Desempeño',
          initialNumeric: computeImprovementPct(firstN),
          previousNumeric: computeImprovementPct(prevN),
          currentNumeric: computeImprovementPct(lastN)
        }
      ].filter(p => p.currentNumeric !== null),
      parentExplanation:
        'Muestra cómo ha evolucionado el desempeño activo en las áreas trabajadas desde el inicio del registro hasta la sesión más reciente.'
    });
  }

  // Aggregate accomplishments / challenges from registered session areaOutcomes and rows
  const improvedAreas = new Set<string>();
  const maintainedOrRegressedAreas = new Set<string>();
  patientNotes.forEach(n => {
    (n.areaOutcomes || []).forEach(o => {
      const r = o.rating || ((o as unknown as { performance?: string }).performance ?? 'Se mantuvo');
      if (r === 'Mejoró') improvedAreas.add(o.area);
      else maintainedOrRegressedAreas.add(o.area);
    });
  });
  rows.forEach(r => {
    if (r.clinicalOutcome === 'mejora') improvedAreas.add(r.metricLabel);
    else if (r.clinicalOutcome === 'retroceso') maintainedOrRegressedAreas.add(r.metricLabel);
  });

  const firstName = patient.firstName || fullName;
  const logrosDefault =
    improvedAreas.size > 0
      ? `Durante las ${sessionsCompleted} sesiones registradas, ${firstName} ha mostrado avances positivos en: ${Array.from(improvedAreas).slice(0, 5).join(', ')}. La asistencia registrada ha permitido dar continuidad al proceso terapéutico.`
      : sessionsCompleted > 0
      ? `Durante el período de ${sessionsCompleted} sesiones registradas, ${firstName} ha participado en rutinas de juego kinésico y psicomotor adaptadas a su edad, consolidando progresivamente su tolerancia al trabajo guiado.`
      : `Ficha clínica inicial de ${firstName} preparada para comparar su punto de partida con las próximas reevaluaciones.`;

  const trabajarDefault =
    maintainedOrRegressedAreas.size > 0
      ? `Continuar reforzando de manera gradual y lúdica: ${Array.from(maintainedOrRegressedAreas).slice(0, 4).join(', ')}, respetando los tiempos de descanso y regulación en sesión y hogar.`
      : `Mantener la consolidación de los hitos posturales, coordinación bilateral y respuesta cómoda a los desafíos del entorno cotidiano.`;

  const goalsRaw = sanitizeFamilyLanguage(
    evaluations?.therapeuticGoalsShortTerm ||
      patientNotes[patientNotes.length - 1]?.workedGoals?.join('\n• ') ||
      `1. Fortalecer las habilidades psicomotrices funcionales de ${firstName} acordes a su etapa.\n2. Mantener la práctica lúdica breve en casa con la familia.`
  );

  return {
    id: `progrep_${patient.id}_${Date.now()}`,
    patientId: patient.id,
    patientName: fullName,
    patientRut: patient.rut || '',
    patientBirthDate: patient.birthDate,
    medicalRecordNumber: patient.medicalRecordNumber,
    createdDate: todayISO,
    previousReportId: latestPrevReport?.id,
    previousReportDate: latestPrevReport?.createdDate,
    sessionsCompleted,
    scheduledTargetSessions: interval,
    attendancePercent,
    configuredIntervalSessions: interval,
    tables: rows,
    charts: charts.slice(0, 4),
    narrative: {
      logros: sanitizeFamilyLanguage(logrosDefault),
      aspectosPorTrabajar: sanitizeFamilyLanguage(trabajarDefault),
      objetivosProximoPeriodo: goalsRaw
    },
    professionalName: clinicianName,
    professionalSpecialty: clinicianSpecialty,
    professionalRegistry: clinicianRegistry,
    institution
  };
}

export function formatProgressReportWhatsApp(report: ProgressReportRecord): string {
  const improvedCount = report.tables.filter(t => t.clinicalOutcome === 'mejora').length;
  const lines = [
    `*INFORME DE PROGRESO KINÉSICO — CENTRO CLÍNICO KINESFERA*`,
    `👤 Usuario/a: *${report.patientName}*`,
    `📅 Fecha del informe: ${formatDateDMY(report.createdDate)}`,
    `📊 Sesiones registradas: *${report.sessionsCompleted}* · Asistencia: *${report.attendancePercent}%*`,
    ``,
    `🌟 *Principales Logros:*`,
    sanitizeFamilyLanguage(report.narrative.logros),
    ``,
    `🧩 *Aspectos por Seguir Trabajando:*`,
    sanitizeFamilyLanguage(report.narrative.aspectosPorTrabajar),
    ``,
    `🎯 *Objetivos Próximo Período:*`,
    sanitizeFamilyLanguage(report.narrative.objetivosProximoPeriodo),
    ...(improvedCount > 0
      ? [``, `📈 Indicadores con evolución favorable: ${improvedCount} de ${report.tables.length} mediciones registradas.`]
      : []),
    ``,
    `Atentamente,`,
    `${report.professionalName} · ${report.institution || 'Centro Clínico Kinesfera'}`
  ];

  return sanitizeFamilyLanguage(lines.join('\n'));
}

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx';
import {
  ClinicalEvaluations,
  ComprehensiveReport,
  PatientAnamnesis,
  ProgressNote,
  SPMEvaluationRecord,
  SchoolMeetingCommitment,
  SchoolMeetingMotives,
  SchoolMeetingRecord,
  SchoolSuggestedStrategyItem,
  User
} from '../types';
import { getSPMQuestions } from '../data/spmQuestionnaires';
import { calculatePatientAge, formatDateDMY } from './ageHelper';
import { getCompanyBranding } from './brandingConfig';
import {
  extractIsoDateYMD,
  getOfficialKinesferaLogoStandaloneSvg,
  renderBrandingLogoPng,
  sanitizeFilenameSegment
} from './docxExportHelper';
import { sanitizeStoryText } from './relaxationStoryHelper';
import { NormalizedSPMScaleDisplay, resolveClinicalSPMForDisplay } from './spmScoringHelper';

export interface CommitmentDeadlineEvaluation {
  state: 'cumplido' | 'vencido' | 'proximo_vencer' | 'en_plazo' | 'sin_fecha';
  daysRemaining: number | null;
  label: string;
  badgeClass: string;
}

/**
 * Evalúa si un compromiso está cumplido, vencido o próximo a vencer (<= 3 días).
 */
export function evaluateCommitmentDeadlineStatus(
  commitment: SchoolMeetingCommitment,
  referenceDateYMD?: string
): CommitmentDeadlineEvaluation {
  if (commitment.status === 'cumplido') {
    return {
      state: 'cumplido',
      daysRemaining: null,
      label: 'Cumplido',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200'
    };
  }

  const rawDate = (commitment.dueDate || '').trim();
  if (!rawDate) {
    return {
      state: 'sin_fecha',
      daysRemaining: null,
      label: 'Sin fecha límite',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200'
    };
  }

  const refYmd = referenceDateYMD || new Date().toISOString().slice(0, 10);
  const dueMs = new Date(`${rawDate}T00:00:00`).getTime();
  const refMs = new Date(`${refYmd}T00:00:00`).getTime();
  if (Number.isNaN(dueMs) || Number.isNaN(refMs)) {
    return {
      state: 'sin_fecha',
      daysRemaining: null,
      label: rawDate,
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200'
    };
  }

  const diffDays = Math.round((dueMs - refMs) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return {
      state: 'vencido',
      daysRemaining: diffDays,
      label: `Vencido (${Math.abs(diffDays)} d)`,
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300'
    };
  }

  if (diffDays <= 3) {
    return {
      state: 'proximo_vencer',
      daysRemaining: diffDays,
      label: diffDays === 0 ? 'Vence hoy' : `Vence en ${diffDays} d`,
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300'
    };
  }

  return {
    state: 'en_plazo',
    daysRemaining: diffDays,
    label: `En plazo (${diffDays} d)`,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200'
  };
}

export function summarizeSchoolMotives(
  motives: SchoolMeetingMotives,
  patientFirstName: string
): string[] {
  const list: string[] = [];
  if (motives.sensoryProfileDelivery) {
    list.push(`Entrega de encuesta de perfil sensorial de ${patientFirstName || 'el/la niño/a'}`);
  }
  if (motives.classroomApproachStrategies) {
    list.push('Entregar estrategias de abordaje en aula según necesidades');
  }
  if (motives.schoolInclusionStrategies) {
    list.push('Entregar estrategias de inclusión escolar en el aula/escuela');
  }
  if (motives.otherMotiveChecked) {
    list.push(motives.otherMotiveText?.trim() || 'Otro motivo registrado');
  }
  return list;
}

export function summarizeAgreementsStatus(meeting: SchoolMeetingRecord): {
  totalAgreements: number;
  totalCommitments: number;
  fulfilledCount: number;
  overdueCount: number;
  dueSoonCount: number;
  summaryText: string;
} {
  const totalAgreements = meeting.agreements.filter(a => a.trim()).length;
  const commitments = meeting.commitments || [];
  let fulfilledCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;

  for (const c of commitments) {
    const evalRes = evaluateCommitmentDeadlineStatus(c);
    if (evalRes.state === 'cumplido') fulfilledCount++;
    else if (evalRes.state === 'vencido') overdueCount++;
    else if (evalRes.state === 'proximo_vencer') dueSoonCount++;
  }

  const summaryText =
    commitments.length === 0
      ? `${totalAgreements} acuerdo(s) · Sin compromisos registrados`
      : `${fulfilledCount}/${commitments.length} compromiso(s) cumplido(s)`;

  return {
    totalAgreements,
    totalCommitments: commitments.length,
    fulfilledCount,
    overdueCount,
    dueSoonCount,
    summaryText
  };
}

/**
 * Conecta la evidencia clínica existente del paciente (SPM-2, evaluaciones, objetivos, notas)
 * con estrategias de aula e inclusión escolar, citando siempre la fuente exacta y nunca inventando datos.
 */
export function buildEvidenceLinkedClassroomStrategies(params: {
  patient: User;
  anamnesis?: PatientAnamnesis;
  evaluation?: ClinicalEvaluations;
  spmRecords: SPMEvaluationRecord[];
  progressNotes: ProgressNote[];
  comprehensiveReports: ComprehensiveReport[];
}): {
  strategies: SchoolSuggestedStrategyItem[];
  clinicalSourcesFound: string[];
  missingSourcesNotes: string[];
} {
  const { patient, anamnesis, evaluation, spmRecords, progressNotes, comprehensiveReports } = params;
  const strategies: SchoolSuggestedStrategyItem[] = [];
  const clinicalSourcesFound: string[] = [];
  const missingSourcesNotes: string[] = [];

  // 1. SPM-2 Escuela / Hogar
  const patientSpm = spmRecords
    .filter(r => r.patientId === patient.id)
    .sort((a, b) => (b.evaluationDate || '').localeCompare(a.evaluationDate || ''));

  const schoolSpm =
    patientSpm.find(r => (r.formContext || r.evaluatorRole || '').toLowerCase().includes('escuela')) ||
    patientSpm[0];
  const ageMonths = patient.birthDate ? calculatePatientAge(patient.birthDate).totalMonths : 60;
  const spmDisplay = resolveClinicalSPMForDisplay({
    spmData: evaluation?.spmSensoryMeasure,
    ageMonths,
    questionsLookup: getSPMQuestions,
    spmRecords: schoolSpm ? [schoolSpm] : patientSpm
  });

  if (schoolSpm || spmDisplay.hasData) {
    const sourceDate =
      schoolSpm?.evaluationDate || spmDisplay.evaluationDate
        ? formatDateDMY(schoolSpm?.evaluationDate || spmDisplay.evaluationDate || '')
        : 'ficha clínica';
    const envLabel = schoolSpm?.formContext || spmDisplay.formContext || 'Evaluación clínica';
    const sourceCitation = `Según SPM-2 (${envLabel}, ${sourceDate})`;
    clinicalSourcesFound.push(sourceCitation);

    const domainLabels: [string, NormalizedSPMScaleDisplay][] = [
      ['Participación Social', spmDisplay.scales.SOC],
      ['Visión', spmDisplay.scales.VIS],
      ['Audición', spmDisplay.scales.HEA],
      ['Tacto', spmDisplay.scales.TOU],
      ['Conciencia Corporal', spmDisplay.scales.BOD],
      ['Equilibrio y Movimiento', spmDisplay.scales.BAL],
      ['Planificación e Ideas', spmDisplay.scales.PLA]
    ];

    const flaggedAreas = domainLabels
      .filter(([, dom]) => typeof dom?.tScore === 'number' && dom.tScore >= 60)
      .map(([name, dom]) => ({
        name,
        tScore: dom.tScore as number,
        interp: dom.range || 'Dificultad significativa'
      }));

    if (flaggedAreas.length > 0) {
      for (const area of flaggedAreas) {
        let strategy = '';
        if (area.name === 'Audición') {
          strategy = `Reducir sobrecarga sonora en momentos de instrucción clave, entregar consignas breves frente al niño/a con apoyo visual y anticipar ruidos intensos o cambios de actividad (${area.name}: T=${area.tScore}, ${area.interp}).`;
        } else if (area.name === 'Participación Social') {
          strategy = `Asignar un rol concreto en actividades grupales o parejas guiadas con turnos explícitos y apoyo del adulto mediador (${area.name}: T=${area.tScore}, ${area.interp}).`;
        } else if (area.name === 'Planificación e Ideas') {
          strategy = `Desglosar tareas escolares en pasos secuenciados (1 a 2 indicaciones por vez), modelar el inicio de la actividad y dar tiempo adicional de organización (${area.name}: T=${area.tScore}, ${area.interp}).`;
        } else if (area.name === 'Conciencia Corporal' || area.name === 'Equilibrio y Movimiento') {
          strategy = `Incorporar pausas activas de movimiento funcional (trasladar material, cambiar de postura de pie/sentado) y asegurar apoyo firme de pies en la silla (${area.name}: T=${area.tScore}, ${area.interp}).`;
        } else if (area.name === 'Tacto') {
          strategy = `Respetar preferencias ante materiales nuevos o contacto físico en filas/juegos, permitiendo herramientas intermedias (pincel, esponja) y anticipación verbal (${area.name}: T=${area.tScore}, ${area.interp}).`;
        } else {
          strategy = `Ajustar la presentación visual de la mesa despejando distractores y ubicando al estudiante cerca del referente docente (${area.name}: T=${area.tScore}, ${area.interp}).`;
        }
        strategies.push({
          strategyText: sanitizeStoryText(strategy),
          sourceCitation
        });
      }
    } else if (spmDisplay.scales.ST?.range) {
      strategies.push({
        strategyText: sanitizeStoryText(
          `Mantener ambiente predecible y apoyos visuales acordes a puntaje total SPM-2 (${spmDisplay.scales.ST.range}).`
        ),
        sourceCitation
      });
    }
  } else {
    missingSourcesNotes.push('SPM-2: No registrado.');
  }

  // 2. Evaluación kinésica / Objetivos / Recomendaciones escolares previas
  if (evaluation) {
    const evalDate = evaluation.evaluationDate ? formatDateDMY(evaluation.evaluationDate) : 'fecha no registrada';
    const evalCite = `Según Evaluación Clínica Kinesfera (${evalDate})`;
    clinicalSourcesFound.push(evalCite);

    const goals = [
      ...(evaluation.interventionGoals || []),
      evaluation.therapeuticGoalsShortTerm || '',
      evaluation.schoolRecommendations || evaluation.homeAndSchoolRecommendations || ''
    ]
      .map(s => s.trim())
      .filter(Boolean);

    if (goals.length > 0) {
      strategies.push({
        strategyText: sanitizeStoryText(
          `Alinear metas de aula con objetivos terapéuticos vigentes: ${goals.slice(0, 2).join(' | ').slice(0, 260)}.`
        ),
        sourceCitation: evalCite
      });
    }

    if (evaluation.psychomotorObservation?.activityDuration) {
      strategies.push({
        strategyText: sanitizeStoryText(
          `Permanencia en la actividad observada como "${evaluation.psychomotorObservation.activityDuration}": dividir bloques de trabajo en tramos cortos con verificación visual de logro.`
        ),
        sourceCitation: evalCite
      });
    }
  } else {
    missingSourcesNotes.push('Evaluación inicial kinésica: No registrada.');
  }

  // 3. Notas de progreso recientes
  const patientNotes = progressNotes
    .filter(n => n.patientId === patient.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  if (patientNotes.length > 0) {
    const latest = patientNotes[0];
    const noteCite = `Según Nota de progreso (${formatDateDMY(latest.date)})`;
    clinicalSourcesFound.push(noteCite);

    const worked = (latest.workedGoals || latest.guidedSession?.selectedObjectives || []).join(', ');
    const obsText = (latest.sessionObservations || latest.notes || '').trim();
    if (worked || obsText) {
      strategies.push({
        strategyText: sanitizeStoryText(
          `Reforzar en el aula estrategias trabajadas recientemente en sesión${worked ? ` (${worked})` : ''}${obsText ? `: ${obsText.slice(0, 180)}` : '.'}`
        ),
        sourceCitation: noteCite
      });
    }
  } else {
    missingSourcesNotes.push('Notas de progreso de sesiones: No registrado.');
  }

  // 4. Informe consolidado (si existe diagnóstico funcional)
  const latestReport = comprehensiveReports
    .filter(r => r.patientId === patient.id)
    .sort((a, b) => (b.dateGenerated || '').localeCompare(a.dateGenerated || ''))[0];
  if (latestReport?.evaluations?.functionalDiagnosisCIF) {
    const repCite = `Según Informe Consolidado (${formatDateDMY(latestReport.dateGenerated)})`;
    clinicalSourcesFound.push(repCite);
  }

  if (!anamnesis?.schoolOrCenter && !anamnesis?.educationalLevel) {
    missingSourcesNotes.push('Establecimiento/Curso en anamnesis: No registrado.');
  }

  return {
    strategies,
    clinicalSourcesFound: Array.from(new Set(clinicalSourcesFound)),
    missingSourcesNotes
  };
}

/**
 * Genera el texto editable del Informe de Reunión con la Escuela (reunión individual).
 * Incluye únicamente datos de la reunión + apoyos vinculados con fuente explícita.
 * Omite RUT/teléfonos personales e historial clínico ajeno o pagos familiares.
 */
export function generateSchoolMeetingReportText(params: {
  meeting: SchoolMeetingRecord;
  patient: User;
  strategies: SchoolSuggestedStrategyItem[];
  missingSourcesNotes: string[];
  clinicianName: string;
  clinicianSpecialty: string;
  institution: string;
}): string {
  const { meeting, patient, strategies, missingSourcesNotes, clinicianName, clinicianSpecialty, institution } = params;
  const fullName = `${patient.firstName} ${patient.lastName}`.trim();
  const motivesList = summarizeSchoolMotives(meeting.motives, patient.firstName);

  const lines: string[] = [];
  lines.push(`INFORME DE COORDINACIÓN Y REUNIÓN ESCOLAR`);
  lines.push(`${institution} · Kinesiología y Psicomotricidad Infantil`);
  lines.push(`Fecha de reunión: ${meeting.meetingDate ? formatDateDMY(meeting.meetingDate) : 'No registrado'}`);
  lines.push(`Establecimiento educacional: ${meeting.schoolName.trim() || 'No registrado'}`);
  lines.push(`Estudiante: ${fullName || 'No registrado'}`);
  lines.push(
    `Autorización del apoderado para entrega escolar: ${
      meeting.guardianAuthorization?.authorized
        ? `Autorizado por ${meeting.guardianAuthorization.authorizedBy || 'Apoderado'} (${meeting.guardianAuthorization.relationship || 'Apoderado'}) el ${formatDateDMY(meeting.guardianAuthorization.authorizationDate)}`
        : 'Pendiente de autorización escrita'
    }`
  );
  lines.push('');

  lines.push('1. PARTICIPANTES EN LA REUNIÓN');
  if (meeting.participants.length > 0) {
    for (const p of meeting.participants) {
      lines.push(`• ${p.name || 'Sin nombre'} — ${p.role || 'Rol no especificado'}`);
    }
  } else {
    lines.push('• No registrado');
  }
  lines.push('');

  lines.push('2. MOTIVO(S) DE LA REUNIÓN');
  if (motivesList.length > 0) {
    for (const m of motivesList) lines.push(`• ${m}`);
  } else {
    lines.push('• No registrado');
  }
  lines.push('');

  lines.push('3. ANTECEDENTES OBSERVADOS EN CONTEXTO ESCOLAR');
  lines.push(`• Problemática planteada: ${meeting.problemDescription.trim() || 'No registrado'}`);
  lines.push(`• Fortalezas descritas por la escuela: ${meeting.schoolStrengths.trim() || 'No registrado'}`);
  lines.push(`• Estrategias utilizadas por los docentes: ${meeting.teacherStrategiesUsed.trim() || 'No registrado'}`);
  lines.push('');

  lines.push('4. ESTRATEGIAS DE ABORDAJE EN AULA E INCLUSIÓN ESCOLAR (CON FUENTE CLÍNICA)');
  if (strategies.length > 0) {
    for (const st of strategies) {
      lines.push(`• ${st.strategyText} [${st.sourceCitation}]`);
    }
  } else {
    lines.push('• No registrado (sin evaluaciones vinculadas aún).');
  }
  if (missingSourcesNotes.length > 0) {
    lines.push(`• Fuentes sin registro disponible: ${missingSourcesNotes.join(' ')}`);
  }
  lines.push('');

  lines.push('5. ACUERDOS TOMADOS');
  const cleanAgreements = meeting.agreements.map(a => a.trim()).filter(Boolean);
  if (cleanAgreements.length > 0) {
    cleanAgreements.forEach((ag, idx) => lines.push(`${idx + 1}. ${ag}`));
  } else {
    lines.push('• No registrado');
  }
  lines.push('');

  lines.push('6. COMPROMISOS Y PLAZOS DE SEGUIMIENTO');
  if (meeting.commitments.length > 0) {
    for (const c of meeting.commitments) {
      const statusTxt =
        c.status === 'cumplido' ? 'Cumplido' : c.status === 'en_proceso' ? 'En proceso' : 'Pendiente';
      const evalDue = evaluateCommitmentDeadlineStatus(c);
      lines.push(
        `• [${c.responsible.toUpperCase()}] ${c.description || 'Sin descripción'} | Plazo: ${
          c.dueDate ? formatDateDMY(c.dueDate) : 'Sin fecha'
        } | Estado: ${statusTxt} (${evalDue.label})`
      );
    }
  } else {
    lines.push('• No registrado');
  }
  lines.push('');
  lines.push(`Profesional responsable: ${clinicianName} (${clinicianSpecialty})`);

  return sanitizeStoryText(lines.join('\n'));
}

/**
 * Genera el Informe de Seguimiento longitudinal combinando todas las reuniones del niño/a
 * con las notas clínicas de sesiones para mostrar evolución real sin inventar datos.
 */
export function generateSchoolFollowUpReportText(params: {
  patient: User;
  meetings: SchoolMeetingRecord[];
  progressNotes: ProgressNote[];
  strategies: SchoolSuggestedStrategyItem[];
  clinicianName: string;
  institution: string;
}): string {
  const { patient, meetings, progressNotes, strategies, clinicianName, institution } = params;
  const fullName = `${patient.firstName} ${patient.lastName}`.trim();

  const sortedMeetings = [...meetings].sort((a, b) =>
    (a.meetingDate || '').localeCompare(b.meetingDate || '')
  );
  const patientNotes = progressNotes
    .filter(n => n.patientId === patient.id)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const lines: string[] = [];
  lines.push(`INFORME DE SEGUIMIENTO ESCOLAR Y EVOLUCIÓN`);
  lines.push(`${institution} · Kinesiología Infantil`);
  lines.push(`Estudiante: ${fullName || 'No registrado'}`);
  lines.push(`Fecha de emisión: ${formatDateDMY(new Date().toISOString().slice(0, 10))}`);
  lines.push(`Reuniones escolares consideradas: ${sortedMeetings.length}`);
  lines.push('');

  lines.push('1. TRAYECTORIA DE REUNIONES CON EL ESTABLECIMIENTO');
  if (sortedMeetings.length === 0) {
    lines.push('• No registrado.');
  } else {
    sortedMeetings.forEach((m, i) => {
      const motives = summarizeSchoolMotives(m.motives, patient.firstName);
      const summary = summarizeAgreementsStatus(m);
      lines.push(
        `${i + 1}. ${formatDateDMY(m.meetingDate)} — ${m.schoolName || 'Escuela no especificada'} | Motivos: ${
          motives.join('; ') || 'No registrado'
        } | Compromisos: ${summary.summaryText}`
      );
      if (m.agreements.filter(a => a.trim()).length > 0) {
        lines.push(`   Acuerdos: ${m.agreements.filter(a => a.trim()).join(' / ')}`);
      }
    });
  }
  lines.push('');

  lines.push('2. ESTADO CONSOLIDADO DE COMPROMISOS');
  const allCommitments = sortedMeetings.flatMap(m =>
    m.commitments.map(c => ({ meetingDate: m.meetingDate, ...c }))
  );
  if (allCommitments.length === 0) {
    lines.push('• No registrado.');
  } else {
    for (const c of allCommitments) {
      const due = evaluateCommitmentDeadlineStatus(c);
      lines.push(
        `• (${formatDateDMY(c.meetingDate)}) [${c.responsible}] ${c.description || 'Sin descripción'} — Plazo: ${
          c.dueDate ? formatDateDMY(c.dueDate) : 'Sin fecha'
        } — ${due.label}`
      );
    }
  }
  lines.push('');

  lines.push('3. EVOLUCIÓN OBSERVADA EN SESIONES CLÍNICAS (RESUMEN VINCULADO AL AULA)');
  if (patientNotes.length === 0) {
    lines.push('• Notas de progreso de sesiones: No registrado.');
  } else {
    const recent = patientNotes.slice(-4);
    for (const n of recent) {
      const perf = n.guidedSession?.phase2Play.metSessionGoals || (n.areaOutcomes?.length ? n.areaOutcomes.map(a => `${a.area}: ${a.rating}`).join(', ') : 'No registrado');
      const worked = (n.workedGoals || n.guidedSession?.selectedObjectives || []).join(', ') || 'No registrado';
      const obs = (n.sessionObservations || n.notes || '').trim();
      lines.push(
        `• Sesión ${formatDateDMY(n.date)}: Desempeño ${perf}. Objetivos: ${worked}.${obs ? ` Obs.: ${obs.slice(0, 180)}` : ''}`
      );
    }
  }
  lines.push('');

  lines.push('4. ESTRATEGIAS ACTUALIZADAS RECOMENDADAS PARA EL AULA');
  if (strategies.length > 0) {
    for (const s of strategies) {
      lines.push(`• ${s.strategyText} [${s.sourceCitation}]`);
    }
  } else {
    lines.push('• No registrado.');
  }
  lines.push('');
  lines.push(`Atentamente, ${clinicianName}`);

  return sanitizeStoryText(lines.join('\n'));
}

export function formatSchoolMeetingWhatsAppText(
  meeting: SchoolMeetingRecord,
  patient: User,
  reportText: string
): string {
  const fullName = `${patient.firstName} ${patient.lastName}`.trim();
  const trimmed = reportText.trim().slice(0, 1600);
  return sanitizeStoryText(
    `Hola, comparto el informe de coordinación escolar para ${fullName} (${meeting.schoolName || 'Establecimiento'}, reunión ${formatDateDMY(
      meeting.meetingDate
    )}):\n\n${trimmed}`
  );
}

export function buildSchoolMeetingMailtoHref(
  meeting: SchoolMeetingRecord,
  patient: User,
  reportText: string
): string {
  const fullName = `${patient.firstName} ${patient.lastName}`.trim();
  const subject = encodeURIComponent(
    `Informe Reunión Escolar - ${fullName} (${meeting.schoolName || 'Kinesfera'})`
  );
  const body = encodeURIComponent(sanitizeStoryText(reportText.slice(0, 1800)));
  return `mailto:?subject=${subject}&body=${body}`;
}

export async function downloadSchoolMeetingDocx(params: {
  meeting: SchoolMeetingRecord;
  patient: User;
  reportTitle: string;
  reportText: string;
  clinicianName: string;
  clinicianSpecialty?: string;
}): Promise<string> {
  const { meeting, patient, reportTitle, reportText, clinicianName, clinicianSpecialty } = params;
  const branding = getCompanyBranding();
  const logoPng = await renderBrandingLogoPng(branding);

  const ymd = extractIsoDateYMD(meeting.meetingDate);
  const safePatient = sanitizeFilenameSegment(`${patient.firstName}_${patient.lastName}`);
  const filename = `Informe_Escuela_${safePatient}_${ymd}.docx`;

  const children: (Paragraph | Table)[] = [];

  if (logoPng) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: 120 },
        children: [
          new ImageRun({
            data: logoPng.data,
            transformation: { width: Math.round(logoPng.width * 0.8), height: Math.round(logoPng.height * 0.8) },
            type: 'png'
          })
        ]
      })
    );
  }

  children.push(
    new Paragraph({
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: sanitizeStoryText(reportTitle),
          bold: true,
          size: 28,
          color: '0F172A',
          font: 'Calibri'
        })
      ]
    }),
    new Paragraph({
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `${branding.companyName} · ${clinicianName}${clinicianSpecialty ? ` (${clinicianSpecialty})` : ''}`,
          size: 20,
          color: '475569',
          font: 'Calibri'
        })
      ]
    })
  );

  // Clean body paragraphs from editable text
  const textBlocks = sanitizeStoryText(reportText)
    .split(/\n/)
    .map(l => l.trimEnd());

  for (const line of textBlocks) {
    if (!line.trim()) {
      children.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
      continue;
    }
    const isHeading = /^\d+\.\s+[A-ZÁÉÍÓÚÑ\s()/]+/.test(line.trim()) || line === line.toUpperCase();
    children.push(
      new Paragraph({
        spacing: { after: isHeading ? 100 : 80, line: 276 },
        children: [
          new TextRun({
            text: line,
            bold: isHeading,
            size: isHeading ? 24 : 22,
            color: isHeading ? '0E7490' : '1E293B',
            font: 'Calibri'
          })
        ]
      })
    );
  }

  // Commitments summary table
  if (meeting.commitments.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 200, after: 100 },
        children: [
          new TextRun({
            text: 'TABLA RESUMEN DE COMPROMISOS Y PLAZOS',
            bold: true,
            size: 24,
            color: '0E7490',
            font: 'Calibri'
          })
        ]
      })
    );

    const headerRow = new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: ['Compromiso', 'Responsable', 'Plazo', 'Estado'].map(
        h =>
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'F1F5F9' },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }
            },
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true, size: 20, font: 'Calibri' })]
              })
            ]
          })
      )
    });

    const rows = meeting.commitments.map(c => {
      const due = evaluateCommitmentDeadlineStatus(c);
      return new TableRow({
        cantSplit: true,
        children: [
          c.description || 'No registrado',
          c.responsible,
          c.dueDate ? formatDateDMY(c.dueDate) : 'Sin fecha',
          due.label
        ].map(
          val =>
            new TableCell({
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                left: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                right: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' }
              },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: sanitizeStoryText(val),
                      size: 20,
                      font: 'Calibri'
                    })
                  ]
                })
              ]
            })
        )
      });
    });

    children.push(
      new Table({
        width: { size: 9360, type: WidthType.DXA },
        rows: [headerRow, ...rows]
      })
    );
  }

  // Signature footer
  children.push(
    new Paragraph({
      spacing: { before: 360, after: 40 },
      children: [
        new TextRun({
          text: '________________________________________',
          size: 20,
          color: '64748B',
          font: 'Calibri'
        })
      ]
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${clinicianName} · ${branding.companyName}`,
          bold: true,
          size: 21,
          color: '0F172A',
          font: 'Calibri'
        })
      ]
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
          }
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${patient.firstName} ${patient.lastName} · Coordinación Escolar`,
                    size: 18,
                    color: '64748B',
                    font: 'Calibri'
                  })
                ]
              })
            ]
          })
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${branding.companyName} · Página `,
                    size: 18,
                    color: '64748B',
                    font: 'Calibri'
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '64748B' })
                ]
              })
            ]
          })
        },
        children
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function printSchoolMeetingPDF(params: {
  meeting: SchoolMeetingRecord;
  patient: User;
  reportTitle: string;
  reportText: string;
  clinicianName: string;
  clinicianSpecialty?: string;
}): void {
  const { patient, reportTitle, reportText, clinicianName, clinicianSpecialty } = params;
  const branding = getCompanyBranding();
  const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const safeBody = escapeHtml(sanitizeStoryText(reportText)).replace(/\n/g, '<br/>');

  const logoMarkup =
    branding.logoType === 'custom' && branding.customLogoUrl
      ? `<img src="${branding.customLogoUrl}" alt="Kinesfera" style="height:44px;object-fit:contain;" />`
      : getOfficialKinesferaLogoStandaloneSvg().replace('width="380" height="120"', 'width="160" height="50"');

  const html = `<!doctype html>
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(reportTitle)}</title>
      <style>
        @page { size: letter; margin: 18mm; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; line-height: 1.5; font-size: 12px; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0e7490; padding-bottom: 10px; margin-bottom: 16px; }
        h1 { font-size: 17px; color: #0f172a; margin: 0 0 6px 0; }
        .meta { font-size: 11px; color: #475569; margin-bottom: 14px; }
        .content { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; }
        .sig { margin-top: 32px; border-top: 1px solid #64748b; display: inline-block; padding-top: 6px; font-weight: bold; font-size: 11px; }
      </style>
    </head>
    <body>
      <div class="hdr">
        <div>
          <h1>${escapeHtml(sanitizeStoryText(reportTitle))}</h1>
          <div class="meta">${escapeHtml(branding.companyName)} · Estudiante: ${escapeHtml(
    `${patient.firstName} ${patient.lastName}`
  )}</div>
        </div>
        <div>${logoMarkup}</div>
      </div>
      <div class="content">${safeBody}</div>
      <div class="sig">${escapeHtml(clinicianName)}${
    clinicianSpecialty ? ` · ${escapeHtml(clinicianSpecialty)}` : ''
  } · ${escapeHtml(branding.companyName)}</div>
    </body>
  </html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1000);
    }, 250);
  }
}

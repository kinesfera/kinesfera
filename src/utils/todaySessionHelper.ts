import {
  ClinicalEvaluations,
  ComprehensiveReport,
  GoalAchievementStatus,
  HineEvaluationRecord,
  LibraryFileDocument,
  MeasurableGoalRecord,
  ProgressNote,
  PsychomotorParticipant,
  PsychomotorParticipantEvaluation,
  PsychomotorPhaseKey,
  PsychomotorWorkshopGroup,
  PsychomotorWorkshopSession,
  RelaxationStoryRecord,
  ScheduleEntry,
  SessionProposalActivity,
  SessionProposalComplexityAdjustment,
  SessionProposalGoalItem,
  SessionProposalRecord,
  User
} from '../types';
import { calculatePatientAge, formatDateDMY } from './ageHelper';
import {
  collectSelectableObjectivesForPatient,
  collectSelectableObjectivesForWorkshop,
  sanitizeGuidedText
} from './guidedSessionHelper';
import { evaluateMeasurableGoal } from './goalEvolutionHelper';
import { parseDateSortable } from './progressReportHelper';

export const DAY_OF_WEEK_LABELS = [
  { value: 1, label: 'Lunes', short: 'Lun' },
  { value: 2, label: 'Martes', short: 'Mar' },
  { value: 3, label: 'Miércoles', short: 'Mié' },
  { value: 4, label: 'Jueves', short: 'Jue' },
  { value: 5, label: 'Viernes', short: 'Vie' },
  { value: 6, label: 'Sábado', short: 'Sáb' },
  { value: 0, label: 'Domingo', short: 'Dom' }
];

export const PHASE_LABELS: Record<PsychomotorPhaseKey, string> = {
  circulo: '1. Explicación en círculo',
  juego: '2. Juego',
  representacion: '3. Representación',
  relajacion: '4. Relajación',
  ordenar: '5. Ordenar la sala'
};

export function getDayLabel(dayOfWeek: number): string {
  return DAY_OF_WEEK_LABELS.find(d => d.value === dayOfWeek)?.label || 'Día';
}

export function getIsoDayOfWeek(ymd: string): number {
  const [y, m, d] = (ymd || '').split('-').map(Number);
  if (!y || !m || !d) return new Date().getDay();
  return new Date(y, m - 1, d).getDay();
}

export function buildProposalId(params: {
  date: string;
  scheduleEntryId?: string;
  targetType: 'paciente' | 'taller';
  targetId: string;
}): string {
  const base = params.scheduleEntryId || `${params.targetType}_${params.targetId}`;
  return `prop_${params.date}_${base}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function priorityOrder(status: GoalAchievementStatus): number {
  switch (status) {
    case 'Retroceso':
      return 0;
    case 'Sin cambios':
      return 1;
    case 'En progreso':
      return 2;
    case 'Sin datos suficientes':
      return 3;
    case 'Logrado':
    default:
      return 4;
  }
}

function priorityBadge(status: GoalAchievementStatus): SessionProposalGoalItem['priorityLabel'] {
  if (status === 'Retroceso' || status === 'Sin cambios') return 'Prioridad alta';
  if (status === 'Logrado') return 'Mantención breve';
  return 'Continuidad';
}

function computeComplexityFromIndividualNote(
  latestNote?: ProgressNote
): SessionProposalComplexityAdjustment {
  if (!latestNote) {
    return {
      direction: 'mantiene',
      label: 'Nivel base de exploración',
      reason: 'Sin nota de sesión previa; se propone un punto de partida amigable y observable.'
    };
  }
  const ratings = (latestNote.areaOutcomes || []).map(o => o.rating);
  const improved = ratings.filter(r => r === 'Mejoró').length;
  const maintained = ratings.filter(r => r === 'Se mantuvo').length;
  const regressed = ratings.filter(r => r === 'Retrocedió').length;

  if (regressed > 0) {
    return {
      direction: 'simplifica',
      label: 'Simplifica apoyos y consignas',
      reason: `En la sesión anterior (${formatDateDMY(latestNote.date)}) se registró ${regressed} área(s) con retroceso; se recomienda bajar exigencia y reforzar apoyos visuales.`
    };
  }
  if (improved > 0 && improved >= maintained) {
    return {
      direction: 'sube',
      label: 'Sube complejidad gradualmente',
      reason: `En la sesión anterior (${formatDateDMY(latestNote.date)}) hubo ${improved} área(s) con mejora; se propone un desafío ligeramente mayor.`
    };
  }
  if (maintained > 0) {
    return {
      direction: 'variacion',
      label: 'Variación del juego manteniendo nivel',
      reason: `En la sesión anterior (${formatDateDMY(latestNote.date)}) el desempeño se mantuvo estable; se varía material o contexto para sostener motivación.`
    };
  }
  return {
    direction: 'mantiene',
    label: 'Continuidad progresiva',
    reason: `Basado en la nota del ${formatDateDMY(latestNote.date)}.`
  };
}

function pickLibraryActivityHints(libraryDocs: LibraryFileDocument[]): Array<{ title: string; detail: string; sourceName: string }> {
  const hints: Array<{ title: string; detail: string; sourceName: string }> = [];
  libraryDocs.forEach(doc => {
    const kps = (doc.keyPoints || []).map(sanitizeGuidedText).filter(k => k.length > 10);
    if (kps.length > 0 && /juego|actividad|circuito|taller|psicomotr|comunic|instruccion|protocolo/i.test(`${doc.name} ${doc.category} ${doc.summary}`)) {
      hints.push({
        title: sanitizeGuidedText(doc.name).slice(0, 60),
        detail: kps[0],
        sourceName: sanitizeGuidedText(doc.name)
      });
    }
  });
  return hints;
}

function findSuggestedStory(params: {
  stories: RelaxationStoryRecord[];
  scope: 'individual' | 'grupal';
  patientId?: string;
  groupId?: string;
}): RelaxationStoryRecord | undefined {
  const candidates = params.stories.filter(s => {
    if (s.pendingGeneration || !s.storyText?.trim()) return false;
    if (params.scope === 'individual') return s.scope === 'individual' && s.patientId === params.patientId;
    return s.scope === 'grupal' && s.groupId === params.groupId;
  });
  candidates.sort((a, b) => (b.createdAt || b.createdDate || '').localeCompare(a.createdAt || a.createdDate || ''));
  return candidates[0];
}

function buildIndividualActivitiesByPhase(params: {
  isInfant: boolean;
  priorityGoal?: SessionProposalGoalItem;
  complexity: SessionProposalComplexityAdjustment;
  libraryHints: Array<{ title: string; detail: string; sourceName: string }>;
  suggestedStory?: RelaxationStoryRecord;
}): SessionProposalActivity[] {
  const goalPhrase = params.priorityGoal?.goalText
    ? sanitizeGuidedText(params.priorityGoal.goalText).slice(0, 90)
    : 'explorar el movimiento y la calma con seguridad';

  const complexityPlayHint =
    params.complexity.direction === 'sube'
      ? 'Agregar un paso extra, cambio de ritmo o menor apoyo físico/verbal.'
      : params.complexity.direction === 'simplifica'
      ? 'Dividir la consigna en 1 paso simple con apoyo visual y pausas breves.'
      : params.complexity.direction === 'variacion'
      ? 'Mantener la exigencia cambiando el material o el orden del recorrido.'
      : 'Observar respuesta espontánea y acompañar a su ritmo.';

  const libHint = params.libraryHints[0];

  if (params.isInfant) {
    return [
      {
        id: 'act_circulo',
        phase: 'circulo',
        phaseLabel: PHASE_LABELS.circulo,
        title: 'Encuentro calmado y canción de saludo',
        description: 'Presentar la sesión con voz suave, contacto visual tranquilo y anticipación corporal junto al cuidador.',
        materials: 'Colchoneta tibia, manta suave',
        durationMinutes: 5,
        source: 'Banco base (lactantes)'
      },
      {
        id: 'act_juego',
        phase: 'juego',
        phaseLabel: PHASE_LABELS.juego,
        title: `Juego motor guiado orientado a: ${params.priorityGoal?.area || 'desarrollo temprano'}`,
        description: `Favorecer "${goalPhrase}" mediante cambios de posición respetuosos (supino, lateral, prono/sedente según tolerancia). ${complexityPlayHint}`,
        materials: 'Rollo de espuma o cojín firme, juguete sonoro de contraste visual, telas suaves',
        durationMinutes: 20,
        source: libHint ? `Reglas + Biblioteca (${libHint.sourceName})` : 'Reglas clínicas (lactantes)'
      },
      {
        id: 'act_rep',
        phase: 'representacion',
        phaseLabel: PHASE_LABELS.representacion,
        title: 'Exploración frente al espejo y eco vocal',
        description: 'Acompañar gestos, vocalizaciones y reconocimiento corporal frente al espejo bajo, celebrando cada intento sin forzar.',
        materials: 'Espejo de piso seguro, pañuelos livianos',
        durationMinutes: 7,
        source: 'Banco base (lactantes)'
      },
      {
        id: 'act_relajacion',
        phase: 'relajacion',
        phaseLabel: PHASE_LABELS.relajacion,
        title: params.suggestedStory
          ? `Lectura calma: "${params.suggestedStory.title}"`
          : 'Mecimiento suave y masaje/respiración acompañados',
        description: params.suggestedStory
          ? 'Leer el cuento guardado en voz pausada con iluminación baja.'
          : 'Contacto contenedor, balanceo lento y modelado de respiración tranquila junto al cuidador.',
        materials: params.suggestedStory ? 'Cuento guardado en ficha, manta liviana' : 'Manta liviana, luz tenue',
        durationMinutes: 6,
        source: params.suggestedStory ? 'Cuento sugerido guardado' : 'Banco base'
      },
      {
        id: 'act_ordenar',
        phase: 'ordenar',
        phaseLabel: PHASE_LABELS.ordenar,
        title: 'Guardado tranquilo y cierre con la familia',
        description: 'Guardar los objetos de juego cantando suave y compartir un ajuste concreto para casa.',
        materials: 'Canasto de juguetes',
        durationMinutes: 5,
        source: 'Banco base'
      }
    ];
  }

  return [
    {
      id: 'act_circulo',
      phase: 'circulo',
      phaseLabel: PHASE_LABELS.circulo,
      title: 'Círculo inicial y anticipación visual de las 5 fases',
      description: `Sentados en círculo, revisar brevemente las fases del día y presentar la consigna principal enfocada en: ${goalPhrase}.`,
      materials: 'Cojines, láminas o pizarra visual de fases',
      durationMinutes: 5,
      source: 'Banco base'
    },
    {
      id: 'act_juego',
      phase: 'juego',
      phaseLabel: PHASE_LABELS.juego,
      title: `Circuito / juego principal (${params.complexity.label})`,
      description: `Propuesta lúdica para trabajar "${goalPhrase}". ${complexityPlayHint}${libHint ? ` Referencia de Biblioteca: ${libHint.detail}` : ''}`,
      materials: 'Colchonetas, bloques blandos, aros, cinta de papel en el suelo, pelotas livianas',
      durationMinutes: 22,
      source: libHint ? `Reglas + Biblioteca (${libHint.sourceName})` : 'Reglas clínicas'
    },
    {
      id: 'act_rep',
      phase: 'representacion',
      phaseLabel: PHASE_LABELS.representacion,
      title: 'Representación gráfica o modelado del juego',
      description: 'Invitar al niño a dibujar, construir con plasticina o contar qué parte del juego le gustó más y cómo se sintió su cuerpo.',
      materials: 'Hojas blancas, lápices gruesos o plasticina suave',
      durationMinutes: 8,
      source: 'Banco base'
    },
    {
      id: 'act_relajacion',
      phase: 'relajacion',
      phaseLabel: PHASE_LABELS.relajacion,
      title: params.suggestedStory
        ? `Cuento de calma: "${params.suggestedStory.title}"`
        : 'Relajación guiada y respiración de la pluma',
      description: params.suggestedStory
        ? 'Leer el cuento sugerido en tono lento, marcando pausas suaves y cerrando con respiración tranquila.'
        : 'Recostarse sobre la colchoneta, inhalar suave como oliendo una flor y exhalar lento como soplando una pluma.',
      materials: params.suggestedStory ? 'Cuento guardado en ficha, colchoneta, manta' : 'Colchoneta, manta suave',
      durationMinutes: 6,
      source: params.suggestedStory ? 'Cuento sugerido guardado' : 'Banco base'
    },
    {
      id: 'act_ordenar',
      phase: 'ordenar',
      phaseLabel: PHASE_LABELS.ordenar,
      title: 'Ordenar la sala y despedida',
      description: 'Clasificar juntos los materiales en su lugar y despedirse reconociendo un logro concreto del día.',
      materials: 'Canastos rotulados',
      durationMinutes: 5,
      source: 'Banco base'
    }
  ];
}

export function buildIndividualSessionProposal(params: {
  userId: string;
  date: string;
  scheduleEntry?: ScheduleEntry;
  patient: User;
  evaluations?: ClinicalEvaluations;
  comprehensiveReports?: ComprehensiveReport[];
  progressNotes: ProgressNote[];
  measurableGoals: MeasurableGoalRecord[];
  hineHistory?: HineEvaluationRecord[];
  relaxationStories: RelaxationStoryRecord[];
  libraryDocs?: LibraryFileDocument[];
}): SessionProposalRecord {
  const { patient, date } = params;
  const age = calculatePatientAge(patient.birthDate);
  const patientNotes = [...params.progressNotes]
    .filter(n => n.patientId === patient.id)
    .sort((a, b) => parseDateSortable(b.date) - parseDateSortable(a.date));
  const latestNote = patientNotes[0];

  const lastSessionSummary = latestNote
    ? `${formatDateDMY(latestNote.date)}: ${sanitizeGuidedText(latestNote.notes || latestNote.sessionObservations || 'Sesión registrada.').slice(0, 220)}`
    : 'Sin nota de sesión anterior registrada aún.';

  const patientMeasurable = params.measurableGoals.filter(
    g => g.patientId === patient.id && g.active !== false
  );

  let prioritizedGoals: SessionProposalGoalItem[] = [];
  if (patientMeasurable.length > 0) {
    prioritizedGoals = patientMeasurable
      .map(g => {
        const ev = evaluateMeasurableGoal({
          goal: g,
          patientNotes,
          hineHistory: params.hineHistory,
          embeddedHineExam: params.evaluations?.hineExam,
          fallbackEvalDate: params.evaluations?.evaluationDate
        });
        return {
          goalId: g.id,
          goalText: sanitizeGuidedText(g.text),
          area: g.area,
          status: ev.effectiveStatus,
          priorityLabel: priorityBadge(ev.effectiveStatus)
        };
      })
      .sort((a, b) => priorityOrder(a.status) - priorityOrder(b.status));
  } else {
    const rawObjectives = collectSelectableObjectivesForPatient({
      evaluations: params.evaluations,
      comprehensiveReports: params.comprehensiveReports,
      patientId: patient.id
    });
    prioritizedGoals = rawObjectives.slice(0, 5).map(text => ({
      goalText: sanitizeGuidedText(text),
      status: 'Sin datos suficientes' as GoalAchievementStatus,
      priorityLabel: 'Continuidad' as const
    }));
  }

  const complexityAdjustment = computeComplexityFromIndividualNote(latestNote);
  const suggestedStory = findSuggestedStory({
    stories: params.relaxationStories,
    scope: 'individual',
    patientId: patient.id
  });
  const libraryHints = pickLibraryActivityHints(params.libraryDocs || []);
  const activitiesByPhase = buildIndividualActivitiesByPhase({
    isInfant: age.isUnderTwo,
    priorityGoal: prioritizedGoals[0],
    complexity: complexityAdjustment,
    libraryHints,
    suggestedStory
  });

  const nowIso = new Date().toISOString();
  return {
    id: buildProposalId({
      date,
      scheduleEntryId: params.scheduleEntry?.id,
      targetType: 'paciente',
      targetId: patient.id
    }),
    userId: params.userId,
    scheduleEntryId: params.scheduleEntry?.id,
    date,
    targetType: 'paciente',
    patientId: patient.id,
    targetName: `${patient.firstName} ${patient.lastName}`.trim(),
    lastSessionSummary,
    prioritizedGoals,
    complexityAdjustment,
    activitiesByPhase,
    suggestedStoryId: suggestedStory?.id,
    suggestedStoryTitle: suggestedStory?.title,
    status: 'activa',
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

export function buildWorkshopSessionProposal(params: {
  userId: string;
  date: string;
  scheduleEntry?: ScheduleEntry;
  group: PsychomotorWorkshopGroup;
  participants: PsychomotorParticipant[];
  evaluations: PsychomotorParticipantEvaluation[];
  sessions: PsychomotorWorkshopSession[];
  relaxationStories: RelaxationStoryRecord[];
  libraryDocs?: LibraryFileDocument[];
}): SessionProposalRecord {
  const { group, date } = params;
  const groupSessions = [...params.sessions]
    .filter(s => s.groupId === group.id)
    .sort((a, b) => (b.sessionNumber || 0) - (a.sessionNumber || 0));
  const latestSession = groupSessions[0];

  const groupParticipants = params.participants.filter(p => p.groupId === group.id);
  const groupEvals = params.evaluations.filter(e => e.groupId === group.id);

  const lastSessionSummary = latestSession
    ? `Sesión #${latestSession.sessionNumber} (${formatDateDMY(latestSession.date)}): ${sanitizeGuidedText(latestSession.topicOrActivity || latestSession.generalNotes || 'Sesión grupal registrada.').slice(0, 220)}`
    : 'Sin sesión grupal previa registrada aún.';

  const objectiveTexts = collectSelectableObjectivesForWorkshop({
    group,
    evaluations: groupEvals
  });
  const prioritizedGoals: SessionProposalGoalItem[] = objectiveTexts.slice(0, 5).map(text => ({
    goalText: sanitizeGuidedText(text),
    area: 'Taller grupal',
    status: 'En progreso',
    priorityLabel: 'Continuidad'
  }));

  // Respectful, relevant-only individual adaptations (no shaming/labeling)
  const groupAdaptations: string[] = [];
  groupParticipants.forEach(p => {
    const pEvals = groupEvals
      .filter(e => e.participantId === p.id)
      .sort((a, b) => (b.evaluationDate || '').localeCompare(a.evaluationDate || ''));
    const latestEval = pEvals[0];
    if (!latestEval) return;
    if (latestEval.hasInstructionFollowLimitation) {
      groupAdaptations.push(
        `${p.firstName}: apoyar consignas grupales con señal visual breve y ejemplo modelado.`
      );
    } else if (
      (latestEval.scores?.movimiento && latestEval.scores.movimiento.score <= 2) ||
      (latestEval.scores?.posturaYTono && latestEval.scores.posturaYTono.score <= 2)
    ) {
      groupAdaptations.push(
        `${p.firstName}: ofrecer alternativa con apoyo lateral o menor altura en el recorrido.`
      );
    }
  });

  const complexityAdjustment: SessionProposalComplexityAdjustment = latestSession
    ? {
        direction: 'variacion',
        label: 'Variación cooperativa del grupo',
        reason: `Continuidad respecto a la sesión #${latestSession.sessionNumber} (${formatDateDMY(latestSession.date)}), manteniendo ritmo inclusivo.`
      }
    : {
        direction: 'mantiene',
        label: 'Nivel base grupal',
        reason: 'Primera propuesta del grupo; actividades abiertas que permiten distintos ritmos de participación.'
      };

  const suggestedStory = findSuggestedStory({
    stories: params.relaxationStories,
    scope: 'grupal',
    groupId: group.id
  });
  const libraryHints = pickLibraryActivityHints(params.libraryDocs || []);
  const mainGoalText = prioritizedGoals[0]?.goalText || 'disfrutar el juego compartido, los turnos y la calma';

  const activitiesByPhase: SessionProposalActivity[] = [
    {
      id: 'wk_circulo',
      phase: 'circulo',
      phaseLabel: PHASE_LABELS.circulo,
      title: 'Círculo de bienvenida y reglas amables del grupo',
      description: 'Saludar por turno, mostrar visualmente las 5 fases y acordar una señal tranquila para detenerse y escuchar.',
      materials: 'Cojines en círculo, pizarra visual de fases',
      durationMinutes: 7,
      source: 'Banco base (talleres)'
    },
    {
      id: 'wk_juego',
      phase: 'juego',
      phaseLabel: PHASE_LABELS.juego,
      title: 'Aventura cooperativa por estaciones',
      description: `Estaciones simples para moverse, construir y turnarse en torno a: "${mainGoalText}".${libraryHints[0] ? ` Apoyo Biblioteca: ${libraryHints[0].detail}` : ''}`,
      materials: 'Colchonetas, bloques grandes, aros, cuerdas suaves, pelotas livianas',
      durationMinutes: 25,
      source: libraryHints[0] ? `Reglas + Biblioteca (${libraryHints[0].sourceName})` : 'Reglas clínicas (talleres)'
    },
    {
      id: 'wk_rep',
      phase: 'representacion',
      phaseLabel: PHASE_LABELS.representacion,
      title: 'Mural grupal de la aventura',
      description: 'Dibujar en papel kraft o moldear un elemento del recorrido compartido; cada niño comparte lo que desee.',
      materials: 'Papel kraft, plumones gruesos o plasticina',
      durationMinutes: 10,
      source: 'Banco base (talleres)'
    },
    {
      id: 'wk_relajacion',
      phase: 'relajacion',
      phaseLabel: PHASE_LABELS.relajacion,
      title: suggestedStory ? `Cuento grupal: "${suggestedStory.title}"` : 'Viaje tranquilo y respiración compartida',
      description: suggestedStory
        ? 'Leer el cuento grupal guardado en voz pausada y cerrar con respiración lenta en círculo.'
        : 'Acostarse en colchonetas, escuchar voz lenta y soplar suavemente una pluma imaginaria tres veces.',
      materials: suggestedStory ? 'Cuento grupal guardado, colchonetas' : 'Colchonetas, luz suave',
      durationMinutes: 8,
      source: suggestedStory ? 'Cuento grupal guardado' : 'Banco base (talleres)'
    },
    {
      id: 'wk_ordenar',
      phase: 'ordenar',
      phaseLabel: PHASE_LABELS.ordenar,
      title: 'Ordenar en equipo y despedida',
      description: 'Cada equipo guarda un tipo de material y cierra con un saludo común.',
      materials: 'Canastos rotulados',
      durationMinutes: 5,
      source: 'Banco base (talleres)'
    }
  ];

  const nowIso = new Date().toISOString();
  return {
    id: buildProposalId({
      date,
      scheduleEntryId: params.scheduleEntry?.id,
      targetType: 'taller',
      targetId: group.id
    }),
    userId: params.userId,
    scheduleEntryId: params.scheduleEntry?.id,
    date,
    targetType: 'taller',
    groupId: group.id,
    targetName: group.name,
    lastSessionSummary,
    prioritizedGoals,
    complexityAdjustment,
    activitiesByPhase,
    suggestedStoryId: suggestedStory?.id,
    suggestedStoryTitle: suggestedStory?.title,
    groupAdaptations,
    status: 'activa',
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

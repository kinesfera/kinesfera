import {
  ClinicalEvaluations,
  ComprehensiveReport,
  GuidedClosingAreaKey,
  GuidedSessionData,
  ProgressNote,
  PsychomotorParticipant,
  PsychomotorParticipantEvaluation,
  PsychomotorWorkshopGroup,
  PsychomotorWorkshopSession,
  SessionAreaOutcome,
  SessionPerformanceRating
} from '../types';
import { formatDateDMY } from './ageHelper';

export const INSTRUCTION_GOAL_SUGGESTION =
  'Lograr que siga instrucciones a través de la intervención kinésica y psicomotriz';

export const GUIDED_CLOSING_AREAS: Array<{
  key: GuidedClosingAreaKey;
  label: string;
  shortDesc: string;
}> = [
  { key: 'movimiento', label: 'Movimiento', shortDesc: 'Saltos, equilibrio, desplazamientos y coordinación.' },
  { key: 'posturaYTono', label: 'Postura y tono', shortDesc: 'Regulación tónica, control postural y alineación.' },
  { key: 'relacionConObjetos', label: 'Relación con objetos', shortDesc: 'Exploración, uso creativo y manipulación.' },
  { key: 'espacioYTiempo', label: 'Espacio y tiempo', shortDesc: 'Ubicación en sala, límites espaciales y ritmo.' },
  { key: 'relacionConElOtro', label: 'Relación con el otro', shortDesc: 'Turnos, vínculo con pares y con el profesional.' },
  { key: 'lenguajeYComunicacion', label: 'Lenguaje y comunicación', shortDesc: 'Expresión verbal/gestual y pedidos funcionales.' },
  { key: 'seguimientoDeInstrucciones', label: 'Seguimiento de instrucciones', shortDesc: 'Comprensión y ejecución de consignas lúdicas.' }
];

export function sanitizeGuidedText(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/óptima integración sensorio-?motriz/gi, 'óptimo desarrollo en psicomotricidad')
    .replace(/integración sensorio-?motriz/gi, 'psicomotricidad')
    .replace(/integración sensorial/gi, 'psicomotricidad')
    .trim();
}

export function createDefaultAreaPerformance(): Record<GuidedClosingAreaKey, SessionPerformanceRating> {
  return {
    movimiento: 'Se mantuvo',
    posturaYTono: 'Se mantuvo',
    relacionConObjetos: 'Se mantuvo',
    espacioYTiempo: 'Se mantuvo',
    relacionConElOtro: 'Se mantuvo',
    lenguajeYComunicacion: 'Se mantuvo',
    seguimientoDeInstrucciones: 'Se mantuvo'
  };
}

export function createEmptyGuidedSessionData(params: {
  targetType: 'paciente' | 'taller';
  sessionNumber: number;
  groupId?: string;
  groupName?: string;
  selectedObjectives?: string[];
}): GuidedSessionData {
  return {
    targetType: params.targetType,
    groupId: params.groupId,
    groupName: params.groupName,
    sessionNumber: params.sessionNumber || 1,
    attendanceStatus: 'presente',
    selectedObjectives: params.selectedObjectives || [],
    phase1Circle: {
      skipped: false,
      communicationModes: []
    },
    phase2Play: {
      skipped: false,
      modalities: []
    },
    phase3Representation: {
      skipped: false,
      representationTypes: []
    },
    phase4Relaxation: {
      skipped: false
    },
    phase5TidyUp: {
      skipped: false
    },
    closing: {
      areaPerformance: createDefaultAreaPerformance(),
      areaNotes: {},
      highlightedAchievements: '',
      difficulties: '',
      nextSessionSuggestion: '',
      editableSummary: ''
    }
  };
}

function splitLinesToGoals(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(/\n+/)
    .map(l => l.replace(/^\s*(?:\d+[\.\)\-]|[-•*])\s*/, '').trim())
    .filter(l => l.length >= 4);
}

export function collectSelectableObjectivesForPatient(params: {
  evaluations?: ClinicalEvaluations | null;
  comprehensiveReports?: ComprehensiveReport[];
  patientId?: string;
}): string[] {
  const seen = new Set<string>();
  const list: string[] = [];

  const pushGoal = (g?: string) => {
    const clean = sanitizeGuidedText(g);
    if (!clean || clean.length < 4) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(clean);
  };

  const patientReports = (params.comprehensiveReports || []).filter(
    r => !params.patientId || r.patientId === params.patientId
  );
  const firstReport = patientReports[0];

  (firstReport?.interventionGoals || []).forEach(pushGoal);
  (params.evaluations?.interventionGoals || []).forEach(pushGoal);
  splitLinesToGoals(firstReport?.evaluations?.therapeuticGoalsShortTerm).forEach(pushGoal);
  splitLinesToGoals(params.evaluations?.therapeuticGoalsShortTerm).forEach(pushGoal);
  splitLinesToGoals(firstReport?.evaluations?.therapeuticGoalsLongTerm).forEach(pushGoal);
  splitLinesToGoals(params.evaluations?.therapeuticGoalsLongTerm).forEach(pushGoal);

  return list;
}

export function collectSelectableObjectivesForWorkshop(params: {
  group?: PsychomotorWorkshopGroup | null;
  groupParticipants?: PsychomotorParticipant[];
  evaluations?: PsychomotorParticipantEvaluation[];
}): string[] {
  const seen = new Set<string>();
  const list: string[] = [];

  const pushGoal = (g?: string) => {
    const clean = sanitizeGuidedText(g);
    if (!clean || clean.length < 4) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(clean);
  };

  if (params.group?.objectiveSummary) {
    splitLinesToGoals(params.group.objectiveSummary).forEach(pushGoal);
  }
  const pids = new Set((params.groupParticipants || []).map(p => p.id));
  (params.evaluations || [])
    .filter(e => (!params.group || e.groupId === params.group.id) && (pids.size === 0 || pids.has(e.participantId)))
    .forEach(ev => {
      (ev.recommendedGoals || []).forEach(pushGoal);
    });

  // Objetivos frecuentes de taller de psicomotricidad como respaldo seleccionable si el grupo aún no tiene metas específicas
  if (list.length === 0) {
    pushGoal('Favorecer coordinación dinámica, equilibrio y regulación postural mediante circuitos lúdicos');
    pushGoal('Promover el juego compartido, respeto de turnos y límites espaciales');
    pushGoal('Estimular la expresión motora, simbólica y la calma corporal al cierre');
  }

  return list;
}

function labelCircleSit(opt?: string): string {
  if (opt === 'si') return 'sí';
  if (opt === 'con_apoyo') return 'con apoyo';
  if (opt === 'no') return 'no';
  return 'Sin datos';
}

function labelInstructionFollow(opt?: string): string {
  if (opt === 'si') return 'sí';
  if (opt === 'a_veces') return 'a veces';
  if (opt === 'no') return 'no';
  return 'Sin datos';
}

function labelMovementStatus(opt?: string): string {
  if (opt === 'logrado') return 'logrado';
  if (opt === 'en_proceso') return 'en proceso';
  if (opt === 'dificultad') return 'con dificultad';
  return 'Sin datos';
}

function labelSocialRelation(opt?: string): string {
  if (opt === 'solo') return 'juega solo';
  if (opt === 'en_paralelo') return 'en paralelo';
  if (opt === 'con_otros') return 'con otros';
  return 'Sin datos';
}

function labelRepresentationTypes(types?: string[]): string {
  if (!types || types.length === 0) return '';
  const map: Record<string, string> = {
    dibujo: 'dibujo',
    construccion: 'construcción',
    modelado: 'modelado',
    juego_simbolico: 'juego simbólico',
    verbalizacion: 'verbalización'
  };
  return types.map(t => map[t] || t).join(', ');
}

function labelRelaxResult(opt?: string): string {
  if (opt === 'logro') return 'logró';
  if (opt === 'con_ayuda') return 'con ayuda';
  if (opt === 'no_logro') return 'no logró';
  return 'Sin datos';
}

function labelTidyParticipation(opt?: string): string {
  if (opt === 'activa') return 'activa';
  if (opt === 'con_ayuda') return 'con ayuda';
  if (opt === 'no_participo') return 'no participó';
  return 'Sin datos';
}

export function generateGuidedSessionSummary(
  guided: GuidedSessionData,
  subjectLabel?: string
): string {
  const who = sanitizeGuidedText(subjectLabel) || (guided.targetType === 'taller' ? 'el grupo' : 'el usuario');
  const lines: string[] = [];

  // Línea 1: Encuadre + Fase 1
  const objectivesSnippet =
    guided.selectedObjectives.length > 0
      ? `Objetivos: ${guided.selectedObjectives.slice(0, 2).map(sanitizeGuidedText).join('; ')}.`
      : 'Sin objetivos específicos seleccionados.';

  if (guided.phase1Circle.skipped) {
    lines.push(`Sesión #${guided.sessionNumber} (${who}): ${objectivesSnippet} Fase 1 (Círculo inicial): No registrada.`);
  } else {
    const p1 = guided.phase1Circle;
    const parts: string[] = [];
    if (p1.satInCircle) parts.push(`se sentó en círculo (${labelCircleSit(p1.satInCircle)})`);
    if (p1.attentionLevel) {
      parts.push(`atención ${p1.attentionLevel}${p1.attentionDuration ? ` (${sanitizeGuidedText(p1.attentionDuration)})` : ''}`);
    }
    if (p1.followedInstructions) parts.push(`siguió instrucciones: ${labelInstructionFollow(p1.followedInstructions)}`);
    lines.push(
      `Sesión #${guided.sessionNumber} (${who}): ${objectivesSnippet} Fase 1 (Círculo): ${
        parts.length > 0 ? parts.join(', ') : 'No registrada'
      }.`
    );
  }

  // Línea 2: Fase 2 Juego
  if (guided.phase2Play.skipped) {
    lines.push('Fase 2 (Juego): No registrada.');
  } else {
    const p2 = guided.phase2Play;
    const mods = (p2.modalities || []).join('/');
    const p2Parts: string[] = [];
    if (mods) p2Parts.push(`modalidad ${mods}`);
    if (p2.playAndMaterials?.trim()) p2Parts.push(`materiales/juego: ${sanitizeGuidedText(p2.playAndMaterials)}`);
    if (p2.movementStatus) p2Parts.push(`movimiento ${labelMovementStatus(p2.movementStatus)}`);
    if (p2.socialRelation) p2Parts.push(`relación social: ${labelSocialRelation(p2.socialRelation)}`);
    if (p2.metSessionGoals) p2Parts.push(`respuesta a objetivos: ${p2.metSessionGoals.toLowerCase()}`);
    lines.push(`Fase 2 (Juego): ${p2Parts.length > 0 ? p2Parts.join('; ') : 'No registrada'}.`);
  }

  // Línea 3: Fases 3, 4 y 5 (cada fase omitida figura explícitamente como "No registrada")
  const closingPhases: string[] = [];
  if (guided.phase3Representation.skipped) {
    closingPhases.push('Fase 3 (Representación): No registrada');
  } else {
    const p3 = guided.phase3Representation;
    const typesStr = labelRepresentationTypes(p3.representationTypes);
    const p3Items: string[] = [];
    if (typesStr) p3Items.push(typesStr);
    if (p3.elaborationLevel) p3Items.push(`elaboración ${p3.elaborationLevel}`);
    if (p3.couldExpressPlay) p3Items.push(`expresó lo jugado: ${labelCircleSit(p3.couldExpressPlay)}`);
    closingPhases.push(`Fase 3 (Representación): ${p3Items.length > 0 ? p3Items.join(', ') : 'No registrada'}`);
  }

  if (guided.phase4Relaxation.skipped) {
    closingPhases.push('Fase 4 (Relajación): No registrada');
  } else {
    const p4 = guided.phase4Relaxation;
    const p4Items: string[] = [];
    if (p4.acceptedActivity) p4Items.push(labelRelaxResult(p4.acceptedActivity));
    if (p4.calmDuration?.trim()) p4Items.push(`calma ${sanitizeGuidedText(p4.calmDuration)}`);
    if (p4.corporalEmotionalResponse?.trim()) p4Items.push(sanitizeGuidedText(p4.corporalEmotionalResponse));
    closingPhases.push(`Fase 4 (Relajación): ${p4Items.length > 0 ? p4Items.join(', ') : 'No registrada'}`);
  }

  if (guided.phase5TidyUp.skipped) {
    closingPhases.push('Fase 5 (Ordenar la sala): No registrada');
  } else {
    const p5 = guided.phase5TidyUp;
    const p5Items: string[] = [];
    if (p5.participation) p5Items.push(`participación ${labelTidyParticipation(p5.participation)}`);
    if (p5.followedTidyInstruction) p5Items.push(`consigna de orden: ${labelCircleSit(p5.followedTidyInstruction)}`);
    closingPhases.push(`Fase 5 (Ordenar): ${p5Items.length > 0 ? p5Items.join(', ') : 'No registrada'}`);
  }
  lines.push(`${closingPhases.join(' · ')}.`);

  // Línea 4: Cierre, logros, dificultades o sugerencia (solo si hay datos registrados)
  const improved = GUIDED_CLOSING_AREAS.filter(a => guided.closing.areaPerformance[a.key] === 'Mejoró').map(a => a.label);
  const regressed = GUIDED_CLOSING_AREAS.filter(a => guided.closing.areaPerformance[a.key] === 'Retrocedió').map(a => a.label);
  const line4Parts: string[] = [];
  if (improved.length > 0) line4Parts.push(`Avances en ${improved.join(', ')}`);
  if (regressed.length > 0) line4Parts.push(`requiere refuerzo en ${regressed.join(', ')}`);
  if (guided.closing.highlightedAchievements?.trim()) {
    line4Parts.push(`logro: ${sanitizeGuidedText(guided.closing.highlightedAchievements)}`);
  }
  if (guided.closing.difficulties?.trim()) {
    line4Parts.push(`dificultad: ${sanitizeGuidedText(guided.closing.difficulties)}`);
  }
  if (guided.closing.nextSessionSuggestion?.trim()) {
    line4Parts.push(`próxima sesión: ${sanitizeGuidedText(guided.closing.nextSessionSuggestion)}`);
  }
  if (line4Parts.length > 0) {
    lines.push(`Cierre: ${line4Parts.join(' · ')}.`);
  }

  return sanitizeGuidedText(lines.slice(0, 5).join('\n'));
}

export function buildAreaOutcomesFromGuidedClosing(
  closing: GuidedSessionData['closing']
): SessionAreaOutcome[] {
  const all = GUIDED_CLOSING_AREAS.map(area => {
    const rating = closing.areaPerformance?.[area.key] || 'Se mantuvo';
    const note = sanitizeGuidedText(closing.areaNotes?.[area.key]);
    return {
      area: area.label,
      rating,
      observation: note || undefined
    } satisfies SessionAreaOutcome;
  });

  // Priorizar en primer lugar Mejoró y Retrocedió para Pauta Semanal e Informes, conservando todas las 7 áreas
  const priorityWeight = (r: SessionPerformanceRating) =>
    r === 'Retrocedió' ? 0 : r === 'Mejoró' ? 1 : 2;
  return [...all].sort((a, b) => priorityWeight(a.rating) - priorityWeight(b.rating));
}

export function detectRecurrentInstructionDifficulty(params: {
  currentGuided: GuidedSessionData;
  previousPatientNotes?: ProgressNote[];
  previousWorkshopSessions?: PsychomotorWorkshopSession[];
  existingGoals?: string[];
}): {
  shouldSuggest: boolean;
  reason: string;
  goalText: string;
  alreadyInGoals: boolean;
} {
  const goalNormTarget = INSTRUCTION_GOAL_SUGGESTION.toLowerCase();
  const allGoals = [
    ...(params.existingGoals || []),
    ...(params.currentGuided.selectedObjectives || [])
  ].map(g => g.toLowerCase());

  const alreadyInGoals = allGoals.some(
    g => g.includes('siga instrucciones') || g === goalNormTarget
  );

  const isPhase1Weak = (g?: GuidedSessionData | null): boolean => {
    if (!g || g.phase1Circle?.skipped) return false;
    return g.phase1Circle?.followedInstructions === 'no' || g.phase1Circle?.followedInstructions === 'a_veces';
  };

  const isPhase1ExplicitNo = (g?: GuidedSessionData | null): boolean => {
    if (!g || g.phase1Circle?.skipped) return false;
    return g.phase1Circle?.followedInstructions === 'no';
  };

  const isPhase2OrClosingInstructionWeak = (g?: GuidedSessionData | null): boolean => {
    if (!g) return false;
    const p2Text = `${g.phase2Play?.workedAndResponse || ''} ${g.phase2Play?.observation || ''} ${g.closing?.difficulties || ''}`.toLowerCase();
    const mentionsInstructionIssue =
      /no\s+sigue\s+instruc|cuesta\s+seguir\s+instruc|dificultad\s+(?:con|para)\s+(?:las\s+)?consign|no\s+acata\s+consign/.test(p2Text);
    const closingRegressed = g.closing?.areaPerformance?.seguimientoDeInstrucciones === 'Retrocedió';
    const p2GoalRegressed = g.phase2Play?.metSessionGoals === 'Retrocedió';
    return mentionsInstructionIssue || closingRegressed || (p2GoalRegressed && isPhase1Weak(g));
  };

  const currentWeak =
    isPhase1ExplicitNo(params.currentGuided) ||
    isPhase1Weak(params.currentGuided) ||
    isPhase2OrClosingInstructionWeak(params.currentGuided);

  if (!currentWeak) {
    return {
      shouldSuggest: false,
      reason: '',
      goalText: INSTRUCTION_GOAL_SUGGESTION,
      alreadyInGoals
    };
  }

  let priorWeakCount = 0;
  (params.previousPatientNotes || []).forEach(n => {
    if (n.guidedSession) {
      if (isPhase1Weak(n.guidedSession) || isPhase2OrClosingInstructionWeak(n.guidedSession)) {
        priorWeakCount += 1;
      }
    } else {
      const hasInstrRetro = (n.areaOutcomes || []).some(
        ao =>
          ao.area.toLowerCase().includes('instruc') &&
          (ao.rating === 'Retrocedió' || (ao.observation || '').toLowerCase().includes('no sigue'))
      );
      if (hasInstrRetro) priorWeakCount += 1;
    }
  });

  (params.previousWorkshopSessions || []).forEach(s => {
    if (s.guidedSession) {
      if (isPhase1Weak(s.guidedSession) || isPhase2OrClosingInstructionWeak(s.guidedSession)) {
        priorWeakCount += 1;
      }
    }
  });

  // Sugerir si ocurre de forma recurrente (>= 2 sesiones) O en Fase 1 ("no") combinado con dificultad/retroceso en Fase 2 / Cierre
  const currentCombinedF1AndF2 =
    isPhase1ExplicitNo(params.currentGuided) && isPhase2OrClosingInstructionWeak(params.currentGuided);
  const recurrent = priorWeakCount >= 1 || currentCombinedF1AndF2;

  return {
    shouldSuggest: recurrent && !alreadyInGoals,
    reason:
      priorWeakCount >= 1
        ? `Se detectó dificultad recurrente para seguir instrucciones en esta sesión y en ${priorWeakCount} registro(s) previo(s) (Fase 1 / Fase 2).`
        : 'En esta sesión se registró dificultad tanto en Fase 1 (seguimiento de instrucciones) como en Fase 2 / Cierre.',
    goalText: INSTRUCTION_GOAL_SUGGESTION,
    alreadyInGoals
  };
}

export function extractGuidedPhaseEvidenceForReport(note: ProgressNote): {
  phaseHighlights: string[];
  phaseConcerns: string[];
} {
  const g = note.guidedSession;
  if (!g) return { phaseHighlights: [], phaseConcerns: [] };

  const dateDMY = formatDateDMY(note.date || '');
  const phaseHighlights: string[] = [];
  const phaseConcerns: string[] = [];

  if (g.phase1Circle && !g.phase1Circle.skipped) {
    if (g.phase1Circle.satInCircle === 'si' && g.phase1Circle.attentionLevel === 'alta') {
      phaseHighlights.push(`[${dateDMY}] Fase 1 (Círculo): buena atención y permanencia en círculo.`);
    }
    if (g.phase1Circle.followedInstructions === 'no' || g.phase1Circle.satInCircle === 'no') {
      phaseConcerns.push(
        `[${dateDMY}] Fase 1 (Círculo): dificultad para mantenerse sentado o seguir instrucciones iniciales.`
      );
    }
  }

  if (g.phase2Play && !g.phase2Play.skipped) {
    if (g.phase2Play.movementStatus === 'logrado' || g.phase2Play.metSessionGoals === 'Mejoró') {
      phaseHighlights.push(
        `[${dateDMY}] Fase 2 (Juego): ${g.phase2Play.playAndMaterials ? sanitizeGuidedText(g.phase2Play.playAndMaterials) : 'desempeño motriz logrado'}.`
      );
    }
    if (g.phase2Play.movementStatus === 'dificultad' || g.phase2Play.metSessionGoals === 'Retrocedió') {
      phaseConcerns.push(
        `[${dateDMY}] Fase 2 (Juego): dificultad motriz o necesidad de mayor apoyo en la propuesta.`
      );
    }
  }

  if (g.phase3Representation && !g.phase3Representation.skipped) {
    if (g.phase3Representation.couldExpressPlay === 'si') {
      phaseHighlights.push(
        `[${dateDMY}] Fase 3 (Representación): expresó lo jugado (${labelRepresentationTypes(g.phase3Representation.representationTypes) || 'registro activo'}).`
      );
    } else if (g.phase3Representation.couldExpressPlay === 'no') {
      phaseConcerns.push(`[${dateDMY}] Fase 3 (Representación): requirió apoyo para expresar lo realizado.`);
    }
  }

  if (g.phase4Relaxation && !g.phase4Relaxation.skipped) {
    if (g.phase4Relaxation.acceptedActivity === 'logro') {
      phaseHighlights.push(`[${dateDMY}] Fase 4 (Relajación): logró regulación corporal y calma.`);
    } else if (g.phase4Relaxation.acceptedActivity === 'no_logro') {
      phaseConcerns.push(`[${dateDMY}] Fase 4 (Relajación): dificultad para aceptar o sostener la calma.`);
    }
  }

  if (g.phase5TidyUp && !g.phase5TidyUp.skipped) {
    if (g.phase5TidyUp.participation === 'activa' && g.phase5TidyUp.followedTidyInstruction === 'si') {
      phaseHighlights.push(`[${dateDMY}] Fase 5 (Orden): participación activa en orden y transición.`);
    } else if (g.phase5TidyUp.participation === 'no_participo') {
      phaseConcerns.push(`[${dateDMY}] Fase 5 (Orden): dificultad en transición y orden de materiales.`);
    }
  }

  if (g.closing?.highlightedAchievements?.trim()) {
    phaseHighlights.push(`[${dateDMY}] Logro destacado: ${sanitizeGuidedText(g.closing.highlightedAchievements)}`);
  }
  if (g.closing?.difficulties?.trim()) {
    phaseConcerns.push(`[${dateDMY}] Dificultad observada: ${sanitizeGuidedText(g.closing.difficulties)}`);
  }

  return { phaseHighlights, phaseConcerns };
}

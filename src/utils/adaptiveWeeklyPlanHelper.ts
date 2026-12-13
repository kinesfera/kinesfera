import {
  AdaptiveWeeklyActivity,
  AdaptiveWeeklyPlanRecord,
  ClinicalEvaluations,
  PatientAnamnesis,
  ProgressNote,
  SessionAreaOutcome,
  SessionPerformanceRating,
  User
} from '../types';
import { calculatePatientAge, formatDateDMY } from './ageHelper';
import { sanitizeFamilyLanguage } from './progressReportHelper';
import { buildAreaOutcomesFromGuidedClosing } from './guidedSessionHelper';

export const CLINICAL_WORK_AREAS = [
  'Control cefálico y simetría cervical',
  'Equilibrio y control postural',
  'Tono muscular y fuerza',
  'Coordinación y praxia global',
  'Motricidad fina y bimanual',
  'Exploración de estímulos y autorregulación',
  'Seguimiento de instrucciones mediante el juego'
];

interface ActivityLibraryTemplate {
  area: string;
  motorFocus: string;
  baseTitle: string;
  materials: string;
  easyVariant: string;
  standardVariant: string;
  hardVariant: string;
  infantVariant?: string;
}

const HOMEMADE_ACTIVITY_TEMPLATES: Record<string, ActivityLibraryTemplate> = {
  'Control cefálico y simetría cervical': {
    area: 'Control cefálico y simetría cervical',
    motorFocus: 'Simetría cervical, extensión dorsal y seguimiento visual',
    baseTitle: 'Juego de Seguimiento Visual y Tiempo Boca Abajo (Tummy Time)',
    materials: 'Una toalla enrollada (o cojín firme del sofá) y un juguete sonoro o espejo irrompible de casa',
    easyVariant: 'Sobre el pecho del cuidador o con rollo alto de toalla bajo el pecho, mostrar un juguete colorido a 25 cm buscando giro suave hacia el lado que cuesta más (3 series cortas de 1 a 2 minutos).',
    standardVariant: 'En alfombra o colchoneta firme, apoyar antebrazos sobre toalla enrollada presentando objetos de alto contraste a izquierda y derecha para mantener la cabeza en línea media 3–4 minutos.',
    hardVariant: 'Boca abajo sin toalla (apoyo directo de manos/antebrazos), alternar alcances con una mano hacia juguetes ligeramente elevados a ambos lados durante 5 minutos totales en bloques lúdicos.',
    infantVariant: 'Aprovechar los cambios de pañal para girar suavemente hacia ambos lados y realizar pequeños bloques boca abajo en superficie firme siempre vigilado.'
  },
  'Equilibrio y control postural': {
    area: 'Equilibrio y control postural',
    motorFocus: 'Estabilidad del tronco, reacciones de equilibrio y control vestibular suave',
    baseTitle: 'Circuito de Almohadones y Camino de Cinta',
    materials: '2 o 3 almohadones de cama/sofá y cinta adhesiva o masking tape pegada en el piso',
    easyVariant: 'Caminar o desplazarse sobre una línea de cinta en el piso con apoyo de una mano del adulto, pisando stickers o papeles de colores pegados al camino (4 pasadas lentas).',
    standardVariant: 'Caminar sin apoyo sobre camino de cinta con curvas y cruzar 2 almohadones del sofá manteniendo brazos abiertos como avión durante 6 pasadas.',
    hardVariant: 'Recorrer el camino de almohadones y cinta llevando una cuchara con una pelota de papel o realizando pausas de 5 segundos en un pie cada 3 pasos sin apoyo de manos (6–8 repeticiones).'
  },
  'Tono muscular y fuerza': {
    area: 'Tono muscular y fuerza',
    motorFocus: 'Trabajo pesado propioceptivo, fuerza axial y activación de cinturas',
    baseTitle: 'Misión Empuje y Carga de Cajas',
    materials: 'Una caja de cartón o canasto plástico de ropa lleno con 3–4 botellas con agua o libros',
    easyVariant: 'Empujar la caja liviana deslizando sobre el piso por un pasillo corto de 2 metros, descansando entre idas y vueltas (4 repeticiones).',
    standardVariant: 'Hacer el "camión repartidor" empujando el canasto con 3 botellas con agua por 4 metros y descargando peluches uno a uno en cuclillas (6 repeticiones).',
    hardVariant: 'Caminar en postura de oso/carretilla suave con apoyo en cojín o empujar la caja en zigzag rodeando sillas ida y vuelta llevando dos objetos por turno (8 repeticiones).'
  },
  'Coordinación y praxia global': {
    area: 'Coordinación y praxia global',
    motorFocus: 'Planificación motora, coordinación óculo-manual y disociación de cinturas',
    baseTitle: 'Puntería con Calcetines y Aros de Papel',
    materials: '4 pares de calcetines enrollados en pelotitas y un balde plástico o caja de cartón abierta',
    easyVariant: 'Sentado estable en alfombra o piso a 1 metro del balde, lanzar las pelotas de calcetín con dos manos mirando el objetivo (5 lanzamientos).',
    standardVariant: 'De pie a 1,5 metros, lanzar alternando mano derecha e izquierda dentro del balde cambiando la distancia tras cada acierto (8 lanzamientos).',
    hardVariant: 'Realizar primero un salto a pies juntos o giro completo, tomar la pelota de calcetín del suelo sin sentarse y encestar mientras nombra un color o animal (doble tarea, 10 lanzamientos).'
  },
  'Motricidad fina y bimanual': {
    area: 'Motricidad fina y bimanual',
    motorFocus: 'Pinza funcional, coordinación bimanual y graduación de fuerza en manos',
    baseTitle: 'Rescate con Perros de Ropa y Tapitas',
    materials: 'Tapas plásticas limpias de botella, un colador o envase plástico y pinzas o perros de ropa',
    easyVariant: 'Trasvasar tapas grandes usando ambas manos o abrir perros de ropa grandes presionando junto con la mano del adulto (3–5 minutos).',
    standardVariant: 'Tomar tapas pequeñas con pinza de dedos o perros de ropa y clasificarlas por color dentro de dos vasos plásticos (6 minutos).',
    hardVariant: 'Ensartar fideos o tapas perforadas con un cordón de zapato o usar pinza fina cronometrando 10 piezas mientras estabiliza el envase sin ayuda externa.'
  },
  'Exploración de estímulos y autorregulación': {
    area: 'Exploración de estímulos y autorregulación',
    motorFocus: 'Modulación sensorial tranquila, calma propioceptiva y tolerancia táctil graduada',
    baseTitle: 'Rincón de Masaje Profundo "Sándwich de Cojines"',
    materials: 'Una frazada suave o toalla grande de baño, cojines y envase con arroz o porotos secos',
    easyVariant: 'Envolver con suavidad piernas y brazos en una manta haciendo presiones firmes y lentas ("masaje de pizza") durante 3 minutos en espacio tranquilo.',
    standardVariant: 'Esconder 4 juguetes pequeños dentro de un bol con arroz o legumbres y sacarlos con calma alternando presión firme con cojines ("abrazo de oso", 5–7 minutos).',
    hardVariant: 'Realizar exploración táctil con ojos cerrados identificando 3 texturas de casa (esponja, cuchara de madera, tela) seguida de respiración lenta soplando una bolita de algodón sobre la mesa.'
  },
  'Seguimiento de instrucciones mediante el juego': {
    area: 'Seguimiento de instrucciones mediante el juego',
    motorFocus: 'Atención conjunta, comprensión secuencial en 1–2 pasos y pausa motriz',
    baseTitle: 'Juego de "Luz Verde / Luz Roja" y Órdenes Cortas',
    materials: 'Un papel verde y uno rojo (o dos poleras de esos colores) y música o palmas del cuidador',
    easyVariant: 'Usar consignas visuales simples de 1 paso ("toma la pelota" / "dame"), premiando inmediatamente con el juego favorito al completar cada acción (4–5 minutos).',
    standardVariant: 'Alternar movimiento lento/detenerse frente a señal verde/roja e incorporar órdenes de 2 pasos lúdicas ("trae el cojín y ponlo en la silla", 6 minutos).',
    hardVariant: 'Secuencias lúdicas de 2 a 3 pasos con cambio de rol (el niño da una instrucción al adulto y luego ejecuta la propia, 8 minutos).'
  }
};

function findTemplateForArea(areaLabel: string): ActivityLibraryTemplate {
  const lower = (areaLabel || '').toLowerCase();
  if (lower.includes('cefál') || lower.includes('cervical') || lower.includes('cabeza') || lower.includes('crane')) {
    return HOMEMADE_ACTIVITY_TEMPLATES['Control cefálico y simetría cervical'];
  }
  if (lower.includes('equilib') || lower.includes('postur') || lower.includes('marcha')) {
    return HOMEMADE_ACTIVITY_TEMPLATES['Equilibrio y control postural'];
  }
  if (lower.includes('tono') || lower.includes('fuerza') || lower.includes('tronco')) {
    return HOMEMADE_ACTIVITY_TEMPLATES['Tono muscular y fuerza'];
  }
  if (lower.includes('fina') || lower.includes('mano') || lower.includes('pinza') || lower.includes('bimanual')) {
    return HOMEMADE_ACTIVITY_TEMPLATES['Motricidad fina y bimanual'];
  }
  if (lower.includes('estímul') || lower.includes('estimul') || lower.includes('táct') || lower.includes('regula')) {
    return HOMEMADE_ACTIVITY_TEMPLATES['Exploración de estímulos y autorregulación'];
  }
  if (lower.includes('instruc') || lower.includes('órden') || lower.includes('orden') || lower.includes('atenc')) {
    return HOMEMADE_ACTIVITY_TEMPLATES['Seguimiento de instrucciones mediante el juego'];
  }
  return HOMEMADE_ACTIVITY_TEMPLATES['Coordinación y praxia global'];
}

export function generateAdaptiveWeeklyPlan(params: {
  patient: User;
  anamnesis?: PatientAnamnesis | null;
  evaluations?: ClinicalEvaluations | null;
  sourceNote?: ProgressNote | null;
  recentNotes?: ProgressNote[];
  previousPlan?: AdaptiveWeeklyPlanRecord | null;
  clinicianName?: string;
}): AdaptiveWeeklyPlanRecord {
  const {
    patient,
    anamnesis,
    evaluations,
    sourceNote,
    recentNotes = [],
    previousPlan,
    clinicianName = 'Klgo. Tratante'
  } = params;

  const fullName = `${patient.firstName} ${patient.lastName || ''}`.trim();
  const ageInfo = calculatePatientAge(patient.birthDate);
  const followsCommands = evaluations?.followsCommands ?? true;

  const latestNote =
    sourceNote ||
    [...recentNotes]
      .filter(n => n.patientId === patient.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0] ||
    null;

  // Gather area outcomes from session closing (or guided closing if available), else infer neutral baselines
  let rawOutcomes: SessionAreaOutcome[] =
    latestNote?.areaOutcomes && latestNote.areaOutcomes.length > 0
      ? [...latestNote.areaOutcomes]
      : latestNote?.guidedSession?.closing
      ? buildAreaOutcomesFromGuidedClosing(latestNote.guidedSession.closing)
      : [];

  if (rawOutcomes.length === 0) {
    const defaults: string[] = [];
    if (ageInfo.isUnderTwo || anamnesis?.cranialMeasurements) {
      defaults.push('Control cefálico y simetría cervical', 'Equilibrio y control postural');
    } else {
      defaults.push('Equilibrio y control postural', 'Coordinación y praxia global', 'Motricidad fina y bimanual');
    }
    if (!followsCommands && !ageInfo.isUnderTwo) {
      defaults.push('Seguimiento de instrucciones mediante el juego');
    }
    defaults.push('Exploración de estímulos y autorregulación');

    rawOutcomes = defaults.slice(0, 4).map(area => ({
      area,
      rating: 'Se mantuvo' as SessionPerformanceRating,
      observation: 'Continuidad de pauta lúdica adaptada a la etapa actual.'
    }));
  }

  // Build up to 5 adaptive activities with clear progression rationale
  const days = ['Lunes y Miércoles', 'Martes y Jueves', 'Miércoles y Viernes', 'Jueves y Sábado', 'Fin de Semana'];
  const selectedOutcomes = rawOutcomes.slice(0, 5);

  const activities: AdaptiveWeeklyActivity[] = selectedOutcomes.map((item, idx) => {
    const tpl = findTemplateForArea(item.area);
    const itemRating: SessionPerformanceRating =
      item.rating || ((item as unknown as { performance?: SessionPerformanceRating }).performance ?? 'Se mantuvo');
    let description = tpl.standardVariant;
    let durationMinutes = ageInfo.isUnderTwo ? 5 : 10;
    let recommendedFrequency = '4 veces por semana';
    let adaptationReason = '';

    if (itemRating === 'Mejoró') {
      description =
        ageInfo.isUnderTwo && tpl.infantVariant && tpl.area === 'Control cefálico y simetría cervical'
          ? `${tpl.hardVariant} (${tpl.infantVariant})`
          : tpl.hardVariant;
      durationMinutes = ageInfo.isUnderTwo ? 6 : 12;
      recommendedFrequency = '4 a 5 veces por semana';
      adaptationReason = `Mejoró en ${item.area} → se aumenta complejidad, duración y exigencia con menor apoyo o doble objetivo.`;
    } else if (itemRating === 'Retrocedió') {
      description =
        ageInfo.isUnderTwo && tpl.infantVariant
          ? `${tpl.easyVariant} ${tpl.infantVariant}`
          : tpl.easyVariant;
      durationMinutes = ageInfo.isUnderTwo ? 4 : 7;
      recommendedFrequency = '3 veces por semana (bloques cortos)';
      adaptationReason = `Retrocedió / costó más en ${item.area} → se simplifica el paso previo con mayor apoyo y pausas cómodas.`;
    } else {
      description =
        ageInfo.isUnderTwo && tpl.infantVariant
          ? `${tpl.standardVariant} ${tpl.infantVariant}`
          : `${tpl.standardVariant} (Variación lúdica: usar un peluche o música favorita para mantener el interés).`;
      durationMinutes = ageInfo.isUnderTwo ? 5 : 10;
      recommendedFrequency = '4 veces por semana';
      adaptationReason = `Se mantuvo en ${item.area} → se conserva el nivel con una variación de juego para reforzar el logro.`;
    }

    if (item.observation && item.observation.trim()) {
      description = `${description} Nota clínica de sesión: ${item.observation.trim()}`;
    }

    return {
      id: `act_${Date.now()}_${idx + 1}`,
      area: item.area,
      dayLabel: days[idx] || '3–4 veces por semana',
      title: tpl.baseTitle,
      description: sanitizeFamilyLanguage(description),
      durationMinutes,
      recommendedFrequency,
      motorFocus: sanitizeFamilyLanguage(tpl.motorFocus),
      homeMaterialsNeeded: tpl.materials,
      adaptationStatus: itemRating,
      adaptationReason: sanitizeFamilyLanguage(adaptationReason)
    };
  });

  const workedGoals =
    latestNote?.workedGoals && latestNote.workedGoals.length > 0
      ? latestNote.workedGoals.map(sanitizeFamilyLanguage)
      : [
          sanitizeFamilyLanguage(
            evaluations?.therapeuticGoalsShortTerm?.split('\n')[0] ||
              `Favorecer el control postural, coordinación y participación lúdica de ${patient.firstName}`
          )
        ];

  const primaryWeeklyGoal =
    workedGoals[0] || `Acompañar los avances psicomotores de ${patient.firstName} en rutinas breves de juego en casa.`;

  const weekNumber = (previousPlan?.weekNumber || 0) + 1;
  const generatedDate = new Date().toISOString().slice(0, 10);

  const tips = [
    'Preferir bloques cortos y alegres de 5 a 12 minutos antes del cansancio o sueño.',
    'Felicitar el intento y el esfuerzo más que la perfección del movimiento.',
    ageInfo.isUnderTwo
      ? 'Supervisar siempre boca abajo y usar superficies firmes y seguras en casa.'
      : 'Anticipar el juego avisando con calma cuándo comienza y cuándo termina.'
  ];

  const guidedClosing = latestNote?.guidedSession?.closing;
  const guidedExtraNotes = [
    guidedClosing?.highlightedAchievements?.trim()
      ? `Logro destacado en sesión: ${guidedClosing.highlightedAchievements.trim()}`
      : '',
    guidedClosing?.nextSessionSuggestion?.trim()
      ? `Continuidad sugerida: ${guidedClosing.nextSessionSuggestion.trim()}`
      : '',
    !latestNote?.guidedSession?.phase4Relaxation?.skipped &&
    latestNote?.guidedSession?.phase4Relaxation?.corporalEmotionalResponse?.trim()
      ? `Calma y regulación: ${latestNote.guidedSession.phase4Relaxation.corporalEmotionalResponse.trim()}`
      : ''
  ]
    .filter(Boolean)
    .join(' · ');

  const kinesiologistNotes = sanitizeFamilyLanguage(
    [
      latestNote?.sessionObservations ||
        latestNote?.notes ||
        `Pauta semana ${weekNumber} ajustada automáticamente según lo observado en la última sesión (${formatDateDMY(latestNote?.date || generatedDate)}).`,
      guidedExtraNotes
    ]
      .filter(Boolean)
      .join(' — ')
  );

  const draft: AdaptiveWeeklyPlanRecord = {
    id: `plan_${patient.id}_${Date.now()}`,
    patientId: patient.id,
    sourceProgressNoteId: latestNote?.id,
    sourceSessionDate: latestNote?.date,
    generatedDate,
    weekNumber,
    childName: fullName,
    childAgeText: ageInfo.detailedChronologicalAge || ageInfo.ageText,
    diagnosis: sanitizeFamilyLanguage(patient.diagnosis || ''),
    followsCommands,
    primaryWeeklyGoal,
    workedGoals,
    areaOutcomes: selectedOutcomes,
    sessionObservations: sanitizeFamilyLanguage(latestNote?.sessionObservations || ''),
    activities,
    schoolRecommendations:
      !ageInfo.isUnderTwo && evaluations?.schoolRecommendations
        ? sanitizeFamilyLanguage(evaluations.schoolRecommendations)
        : undefined,
    homeEnvironmentTips: tips,
    kinesiologistNotes,
    whatsappFormattedMessage: ''
  };

  draft.whatsappFormattedMessage = buildAdaptivePlanWhatsAppMessage(draft, clinicianName);
  return draft;
}

export function buildAdaptivePlanWhatsAppMessage(
  plan: AdaptiveWeeklyPlanRecord,
  clinicianName: string = 'Equipo Centro Clínico Kinesfera'
): string {
  const actLines = plan.activities.slice(0, 5).map((act, i) => {
    const tag =
      act.adaptationStatus === 'Mejoró'
        ? '🔼 Sube desafío'
        : act.adaptationStatus === 'Retrocedió'
        ? '🔽 Paso simplificado'
        : '🔄 Refuerzo con variación';
    return [
      `*${i + 1}. ${act.title}* (${tag})`,
      `• Material de casa: ${act.homeMaterialsNeeded}`,
      `• Cómo jugar (${act.durationMinutes} min, ${act.recommendedFrequency}): ${act.description}`
    ].join('\n');
  });

  const lines = [
    `🏡 *PAUTA SEMANAL EN CASA — KINESFERA* (Semana ${plan.weekNumber})`,
    `👤 Usuario/a: *${plan.childName}* (${plan.childAgeText})`,
    `📅 Fecha: ${formatDateDMY(plan.generatedDate)}`,
    ``,
    `🎯 *Objetivo principal de esta semana:*`,
    sanitizeFamilyLanguage(plan.primaryWeeklyGoal),
    ``,
    `🧩 *Actividades adaptadas (máx. 5 con materiales del hogar):*`,
    ``,
    ...actLines,
    ``,
    `💡 *Sugerencias para la familia:*`,
    ...plan.homeEnvironmentTips.map(t => `• ${t}`),
    ...(plan.kinesiologistNotes ? [``, `📝 *Nota del kinesiólogo:* ${sanitizeFamilyLanguage(plan.kinesiologistNotes)}`] : []),
    ``,
    `Con cariño,`,
    `${clinicianName} · Centro Clínico Kinesfera`
  ];

  return sanitizeFamilyLanguage(lines.join('\n'));
}

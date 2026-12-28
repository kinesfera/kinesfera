import {
  AlignmentType,
  Document,
  Footer,
  Header,
  Packer,
  PageNumber,
  Paragraph,
  TextRun
} from 'docx';
import {
  AutoMonthlyContentPiece,
  AutoMonthlyContentPlan,
  AutoMonthlyWebSource
} from '../types';
import { AnonymizedClinicalMarketingInsights } from './clinicalMarketingInsightsHelper';
import { getCompanyBranding } from './brandingConfig';
import { extractIsoDateYMD } from './docxExportHelper';
import { libraryStorageService } from '../services/libraryStorageService';
import { callAiEndpointWithResilience } from './aiRequestHelper';

const SPANISH_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
];

export function sanitizeMarketingCopy(text: string): string {
  return String(text || '')
    .replace(/óptima integración sensorio-?motriz/gi, 'óptimo desarrollo psicomotor')
    .replace(/integración sensorio-?motriz/gi, 'psicomotricidad')
    .replace(/integración sensorial/gi, 'psicomotricidad y regulación');
}

export function getCurrentMonthKeyAndLabel(refDate = new Date()): {
  monthKey: string;
  monthLabel: string;
} {
  const year = refDate.getFullYear();
  const monthIdx = refDate.getMonth();
  const monthNum = String(monthIdx + 1).padStart(2, '0');
  return {
    monthKey: `${year}-${monthNum}`,
    monthLabel: `${SPANISH_MONTHS[monthIdx]} ${year}`
  };
}

export function collectPriorMonthTopics(
  plans: AutoMonthlyContentPlan[],
  currentMonthKey: string
): string[] {
  const topics: string[] = [];
  plans
    .filter(p => p.monthKey !== currentMonthKey)
    .forEach(plan => {
      [
        ...(plan.weeklyCalendar || []),
        ...(plan.educationalFamilyThemes || []),
        ...(plan.seasonalWorkshopIdeas || []),
        ...(plan.videoReelIdeas || []),
        ...(plan.acquisitionMessages || []),
        ...(plan.anonymousAchievementPosts || [])
      ].forEach(piece => {
        const clean = sanitizeMarketingCopy(piece.title || '').trim();
        if (clean && !topics.includes(clean)) {
          topics.push(clean);
        }
      });
    });
  return topics.slice(0, 40);
}

function normalizePiece(
  raw: Record<string, unknown>,
  fallbackId: string
): AutoMonthlyContentPiece {
  return {
    id: String(raw.id || fallbackId),
    weekLabel: raw.weekLabel ? sanitizeMarketingCopy(String(raw.weekLabel)) : undefined,
    dayAndChannel: raw.dayAndChannel ? sanitizeMarketingCopy(String(raw.dayAndChannel)) : undefined,
    channel: raw.channel ? sanitizeMarketingCopy(String(raw.channel)) : undefined,
    title: sanitizeMarketingCopy(String(raw.title || 'Propuesta de contenido')),
    objective: sanitizeMarketingCopy(String(raw.objective || 'Educar y generar confianza')),
    format: sanitizeMarketingCopy(String(raw.format || 'Carrusel / Reel')),
    suggestedText: sanitizeMarketingCopy(String(raw.suggestedText || '')),
    audience: sanitizeMarketingCopy(String(raw.audience || 'Familias y cuidadores')),
    basedOnSource: raw.basedOnSource ? sanitizeMarketingCopy(String(raw.basedOnSource)) : undefined,
    backingMetric: raw.backingMetric ? sanitizeMarketingCopy(String(raw.backingMetric)) : undefined,
    status: 'Planificado'
  };
}

export async function generateAutoMonthlyContentPlan(params: {
  userId: string;
  targetMonth?: string;
  targetMonthLabel?: string;
  mode: 'automatico' | 'regenerado';
  clinicalInsights: AnonymizedClinicalMarketingInsights;
  priorPlans: AutoMonthlyContentPlan[];
  onStatusChange?: (statusMessage: string) => void;
}): Promise<AutoMonthlyContentPlan> {
  const current = getCurrentMonthKeyAndLabel();
  const monthKey = params.targetMonth || current.monthKey;
  const monthLabel = params.targetMonthLabel || current.monthLabel;

  // Source 3: Library documents strictly of scope === 'negocio'
  const allLibraryFiles = await libraryStorageService.loadLibraryFiles(params.userId);
  const businessDocs = allLibraryFiles
    .filter(f => f.scope === 'negocio')
    .map(f => ({
      name: sanitizeMarketingCopy(f.name),
      category: sanitizeMarketingCopy(f.category),
      summary: sanitizeMarketingCopy(f.summary),
      keyPoints: (f.keyPoints || []).map(k => sanitizeMarketingCopy(k))
    }));

  const priorTopics = collectPriorMonthTopics(params.priorPlans, monthKey);

  // Strip any stray PII fields safeguard: build explicit anonymized insights payload (never includes schoolMeetings!)
  const anonymizedClinicalPayload = {
    generatedAt: params.clinicalInsights.generatedAt,
    totalUsers: params.clinicalInsights.totalUsers,
    ageCohorts: params.clinicalInsights.ageCohorts,
    totalSessionsLogged: params.clinicalInsights.totalSessionsLogged,
    outcomeSummary: params.clinicalInsights.outcomeSummary,
    topWorkedGoals: params.clinicalInsights.topWorkedGoals,
    areaBreakdown: params.clinicalInsights.areaBreakdown,
    topAdaptiveActivities: params.clinicalInsights.topAdaptiveActivities,
    topHomemadeMaterials: params.clinicalInsights.topHomemadeMaterials,
    workshopSummary: params.clinicalInsights.workshopSummary,
    progressReportsCount: params.clinicalInsights.progressReportsCount,
    adaptivePlansCount: params.clinicalInsights.adaptivePlansCount
  };

  const data = await callAiEndpointWithResilience<{
    plan?: Record<string, unknown>;
    webSources?: AutoMonthlyWebSource[];
  }>({
    url: '/api/marketing/monthly-plan',
    body: {
      targetMonth: monthKey,
      targetMonthLabel: monthLabel,
      locationContext: 'Copiapó, Región de Atacama, Chile',
      anonymizedClinicalInsights: anonymizedClinicalPayload,
      libraryBusinessDocs: businessDocs,
      previousMonthTopics: priorTopics
    },
    onStatusChange: params.onStatusChange
  });

  const rawPlan = (data.plan || {}) as Record<string, unknown>;
  const mapList = (key: string, prefix: string): AutoMonthlyContentPiece[] => {
    const arr = Array.isArray(rawPlan[key]) ? (rawPlan[key] as Record<string, unknown>[]) : [];
    return arr.map((item, idx) => normalizePiece(item, `${monthKey}-${prefix}-${idx + 1}`));
  };

  const webSources: AutoMonthlyWebSource[] = Array.isArray(data.webSources)
    ? data.webSources
        .filter((s: AutoMonthlyWebSource) => s && s.url)
        .map((s: AutoMonthlyWebSource) => ({
          title: sanitizeMarketingCopy(s.title || s.url),
          url: s.url
        }))
    : [];

  const nowIso = new Date().toISOString();
  const todayYmd = nowIso.slice(0, 10);

  return {
    id: monthKey,
    userId: params.userId,
    monthKey,
    monthLabel,
    generatedDate: todayYmd,
    generationMode: params.mode,
    monthSummary: sanitizeMarketingCopy(String(rawPlan.monthSummary || '')),
    seasonalAndTrendInsights: Array.isArray(rawPlan.seasonalAndTrendInsights)
      ? (rawPlan.seasonalAndTrendInsights as { insight?: string; sourceHint?: string }[]).map(x => ({
          insight: sanitizeMarketingCopy(String(x.insight || '')),
          sourceHint: x.sourceHint ? sanitizeMarketingCopy(String(x.sourceHint)) : undefined
        }))
      : [],
    competitorGapAnalysis: Array.isArray(rawPlan.competitorGapAnalysis)
      ? (
          rawPlan.competitorGapAnalysis as {
            observation?: string;
            kinesferaDifferentiator?: string;
          }[]
        ).map(x => ({
          observation: sanitizeMarketingCopy(String(x.observation || '')),
          kinesferaDifferentiator: sanitizeMarketingCopy(String(x.kinesferaDifferentiator || ''))
        }))
      : [],
    weeklyCalendar: mapList('weeklyCalendar', 'cal'),
    educationalFamilyThemes: mapList('educationalFamilyThemes', 'edu'),
    seasonalWorkshopIdeas: mapList('seasonalWorkshopIdeas', 'wk'),
    videoReelIdeas: mapList('videoReelIdeas', 'reel'),
    acquisitionMessages: mapList('acquisitionMessages', 'acq'),
    anonymousAchievementPosts: mapList('anonymousAchievementPosts', 'ach').slice(0, 5),
    webSources,
    libraryDocsUsed: businessDocs.map(d => d.name),
    priorMonthsAvoided: priorTopics.slice(0, 12),
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

function getChileanSeasonContext(monthNumber1to12: number): {
  season: string;
  keyDates: string[];
  seasonalTheme: string;
} {
  switch (monthNumber1to12) {
    case 1:
    case 2:
      return {
        season: 'Verano',
        keyDates: ['Vacaciones escolares', 'Preparación regreso a clases (fines de febrero)'],
        seasonalTheme: 'Juego libre seguro al aire libre, agua, equilibrio y rutinas relajadas de verano'
      };
    case 3:
      return {
        season: 'Otoño (inicio)',
        keyDates: ['Inicio de año escolar / jardín', 'Adaptación a nuevas rutinas'],
        seasonalTheme: 'Transiciones tranquilas al colegio, atención, seguimiento de consignas y postura en aula'
      };
    case 4:
      return {
        season: 'Otoño',
        keyDates: ['Semana del Libro y el Cuento', 'Día Mundial de la Actividad Física (6 de abril)'],
        seasonalTheme: 'Movimiento lúdico en casa, cuentos para la calma y coordinación en familia'
      };
    case 5:
      return {
        season: 'Otoño',
        keyDates: ['Día de la Madre', 'Evaluaciones tempranas de primer semestre'],
        seasonalTheme: 'Acompañamiento temprano en bebés, juego motor respetuoso y regulación emocional'
      };
    case 6:
      return {
        season: 'Invierno (inicio)',
        keyDates: ['Solsticio de invierno', 'Día del Padre', 'Cierre primer semestre escolar'],
        seasonalTheme: 'Juegos psicomotores dentro de casa con materiales simples y rutinas de descanso'
      };
    case 7:
      return {
        season: 'Invierno',
        keyDates: ['Vacaciones de invierno'],
        seasonalTheme: 'Talleres recreativos de vacaciones, circuitos caseros con cojines y relajación'
      };
    case 8:
      return {
        season: 'Invierno (salida)',
        keyDates: ['Día del Niño y la Niña', 'Retorno segundo semestre'],
        seasonalTheme: 'Derecho al juego, autonomía motriz y confianza en el propio cuerpo'
      };
    case 9:
      return {
        season: 'Primavera (inicio)',
        keyDates: ['Fiestas Patrias en Chile', 'Inicio de primavera'],
        seasonalTheme: 'Juegos tradicionales (equilibrio, ritmo, lanzamientos) y movimiento al aire libre'
      };
    case 10:
      return {
        season: 'Primavera',
        keyDates: ['Mes de la Salud Mental y Bienestar', 'Jornadas al aire libre'],
        seasonalTheme: 'Regulación emocional a través del juego, respiración y vínculo en grupo'
      };
    case 11:
      return {
        season: 'Primavera',
        keyDates: ['Día Universal del Niño (20 de noviembre)', 'Cierre de año escolar próximo'],
        seasonalTheme: 'Celebración de avances del año, autonomía y preparación de transiciones'
      };
    case 12:
    default:
      return {
        season: 'Verano (inicio)',
        keyDates: ['Fin de año escolar', 'Fiestas de fin de año', 'Preparación talleres de verano'],
        seasonalTheme: 'Cierre amoroso del año, calma ante cambios de rutina y juegos compartidos en familia'
      };
  }
}

/**
 * Borrador de planificación mensual SIN IA.
 * Usa estación del año (hemisferio sur / Chile), fechas del mes, temas educativos
 * y datos agregados 100% anónimos de la app + documentos de negocio de Biblioteca.
 */
export async function buildFallbackMonthlyPlan(params: {
  userId: string;
  targetMonth?: string;
  targetMonthLabel?: string;
  clinicalInsights: AnonymizedClinicalMarketingInsights;
  priorPlans: AutoMonthlyContentPlan[];
}): Promise<AutoMonthlyContentPlan> {
  const current = getCurrentMonthKeyAndLabel();
  const monthKey = params.targetMonth || current.monthKey;
  const monthLabel = params.targetMonthLabel || current.monthLabel;
  const monthNum = Number((monthKey.split('-')[1] || '1')) || 1;
  const seasonInfo = getChileanSeasonContext(monthNum);

  let businessDocsNames: string[] = [];
  try {
    const allLibraryFiles = await libraryStorageService.loadLibraryFiles(params.userId);
    businessDocsNames = allLibraryFiles
      .filter(f => f.scope === 'negocio')
      .map(f => sanitizeMarketingCopy(f.name));
  } catch {
    businessDocsNames = [];
  }

  const insights = params.clinicalInsights;
  const topArea = insights.areaBreakdown[0]?.area || 'equilibrio y coordinación';
  const topGoal = insights.topWorkedGoals[0]?.goal || 'seguimiento de instrucciones mediante el juego';
  const topMaterial = insights.topHomemadeMaterials[0]?.material || 'cojines, cintas de papel y pelotas';
  const improvedPct = insights.outcomeSummary.improvedPct || 0;
  const totalSessions = insights.totalSessionsLogged || 0;
  const workshopCount = insights.workshopSummary.activeGroups || 0;
  const priorTopics = collectPriorMonthTopics(params.priorPlans, monthKey);

  const nowIso = new Date().toISOString();
  const todayYmd = nowIso.slice(0, 10);

  const makePiece = (
    id: string,
    title: string,
    objective: string,
    format: string,
    suggestedText: string,
    audience: string,
    extra?: Partial<AutoMonthlyContentPiece>
  ): AutoMonthlyContentPiece => ({
    id: `${monthKey}-noai-${id}`,
    title: sanitizeMarketingCopy(title),
    objective: sanitizeMarketingCopy(objective),
    format: sanitizeMarketingCopy(format),
    suggestedText: sanitizeMarketingCopy(suggestedText),
    audience: sanitizeMarketingCopy(audience),
    status: 'Planificado',
    ...extra
  });

  const weeklyCalendar: AutoMonthlyContentPiece[] = [
    makePiece(
      'cal-1',
      `Bienvenido ${monthLabel}: ${seasonInfo.season} en movimiento`,
      'Conectar con la estación y fechas del mes',
      'Carrusel (Instagram)',
      `En ${seasonInfo.season}, los niños necesitan espacios seguros para explorar su cuerpo. Este mes compartiremos ideas simples para acompañar ${seasonInfo.seasonalTheme.toLowerCase()}. Fechas clave: ${seasonInfo.keyDates.join(' · ')}.`,
      'Familias de 0 a 10 años',
      { weekLabel: 'Semana 1', dayAndChannel: 'Lunes · Instagram', basedOnSource: 'Estacionalidad Chile' }
    ),
    makePiece(
      'cal-2',
      `Juego simple en casa con ${topMaterial}`,
      'Educar con actividades realizables en el hogar',
      'Reel / Video corto',
      `No necesitas juguetes caros: con ${topMaterial} puedes armar un circuito entretenido de 10 minutos para fortalecer ${topArea.toLowerCase()} y cerrar con respiración tranquila.`,
      'Madres, padres y cuidadores',
      { weekLabel: 'Semana 2', dayAndChannel: 'Miércoles · Instagram / WhatsApp', basedOnSource: 'Métricas anónimas de pautas' }
    ),
    makePiece(
      'cal-3',
      `¿Cómo apoyar ${topGoal.toLowerCase()} sin presionar?`,
      'Responder dudas frecuentes de crianza y psicomotricidad',
      'Post educativo / Correo',
      `Cuando las consignas se presentan a través del juego, el cuerpo y la voz tranquila del adulto, los niños comprenden y participan con más confianza. Te compartimos 3 pasos concretos para probar esta semana.`,
      'Familias y educadoras',
      { weekLabel: 'Semana 3', dayAndChannel: 'Viernes · Correo / Redes', basedOnSource: 'Objetivos frecuentes anónimos' }
    ),
    makePiece(
      'cal-4',
      `Cupos y agenda ${monthLabel}: sesiones individuales y talleres`,
      'Invitar a evaluación inicial o talleres grupales',
      'Historia / WhatsApp',
      `¿Te gustaría conocer cómo va el desarrollo psicomotor de tu hijo/a en ${seasonInfo.season}? Escríbenos por WhatsApp para coordinar una evaluación inicial o sumarte a nuestros grupos de taller (${workshopCount > 0 ? `${workshopCount} grupo(s) activo(s)` : 'inscripciones abiertas'}).`,
      'Nuevas familias',
      { weekLabel: 'Semana 4', dayAndChannel: 'Martes · WhatsApp / Instagram', basedOnSource: 'Invitación directa' }
    )
  ];

  const educationalFamilyThemes: AutoMonthlyContentPiece[] = [
    makePiece(
      'edu-1',
      `Claves de ${seasonInfo.season} para el movimiento y el descanso`,
      'Educación preventiva para familias',
      'Carrusel',
      `Guía breve con 4 rutinas de ${seasonInfo.season.toLowerCase()} para equilibrar juego activo y momentos de calma antes de dormir.`
      , 'Familias 0-8 años'
    ),
    makePiece(
      'edu-2',
      'Las 5 fases de una sesión de psicomotricidad explicadas fácil',
      'Dar transparencia al método de trabajo',
      'Post / Infografía',
      'Círculo de bienvenida, juego, representación, relajación y orden de la sala: así ayudamos a los niños a organizarse y disfrutar.'
      , 'Familias nuevas'
    ),
    makePiece(
      'edu-3',
      'Señales para consultar a tiempo en el desarrollo motor infantil',
      'Fomentar consulta oportuna sin alarmismo',
      'Carrusel educativo',
      'Cada niño tiene su ritmo, y acompañar a tiempo hace una gran diferencia. Revisa hitos y señales en las que una mirada profesional puede ayudar.'
      , 'Familias de bebés y preescolares'
    )
  ];

  const seasonalWorkshopIdeas: AutoMonthlyContentPiece[] = [
    makePiece(
      'wk-1',
      `Taller de ${seasonInfo.season}: Exploradores en movimiento`,
      'Ofrecer experiencia grupal acotada de la época',
      'Taller grupal (4 sesiones)',
      `Sesiones de 60 minutos centradas en ${seasonInfo.seasonalTheme.toLowerCase()}, cerrando siempre con un cuento tranquilo de respiración.`
      , 'Niños de 3 a 6 años'
    ),
    makePiece(
      'wk-2',
      'Jornada juego en familia: materiales simples y calma',
      'Fortalecer vínculo familia-centro',
      'Encuentro único sábado',
      `Instancia práctica con ${topMaterial} para que madres, padres y cuidadores se lleven 3 juegos listos para usar en casa.`
      , 'Familias con niños de 1 a 5 años'
    )
  ];

  const videoReelIdeas: AutoMonthlyContentPiece[] = [
    makePiece(
      'reel-1',
      `3 ideas con ${topMaterial} en 30 segundos`,
      'Alcance orgánico y guardados',
      'Reel 30s',
      `Muestra paso a paso tres formas de jugar en casa trabajando ${topArea.toLowerCase()}. Termina con un llamado a guardar el video.`
      , 'Familias en Instagram'
    ),
    makePiece(
      'reel-2',
      'Cierre de calma: la respiración de la pluma',
      'Mostrar herramientas reales de relajación',
      'Reel 20s',
      'Un ejercicio muy simple para pasar del juego intenso a la tranquilidad en menos de 2 minutos.'
      , 'Familias y educadoras'
    )
  ];

  const acquisitionMessages: AutoMonthlyContentPiece[] = [
    makePiece(
      'acq-1',
      'Mensaje WhatsApp para familias que consultaron antes',
      'Reactivar consultas pendientes con calidez',
      'WhatsApp directo',
      `Hola, ¿cómo están? Les escribimos desde Kinesfera porque estamos abriendo horas de ${monthLabel} para evaluación y psicomotricidad (${seasonInfo.season}). Si aún desean conversar sobre las necesidades de su hijo/a, cuéntenos y les enviamos disponibilidad.`
      , 'Consultas previas'
    ),
    makePiece(
      'acq-2',
      'Mensaje para jardines infantiles y escuelas',
      'Abrir alianzas y talleres de temporada',
      'Correo breve',
      `Estimado equipo: compartimos nuestras propuestas de ${monthLabel} (${seasonInfo.seasonalTheme.toLowerCase()}) y disponibilidad para orientación psicomotriz o talleres para familias y docentes.`
      , 'Directivas / Educadoras'
    )
  ];

  const anonymousAchievementPosts: AutoMonthlyContentPiece[] = [
    makePiece(
      'ach-1',
      `Avances reales en ${topArea}`,
      'Comunicar impacto con total confidencialidad',
      'Post / Historia',
      `En nuestro registro anónimo de ${totalSessions} sesión(es) analizadas, el ${improvedPct}% de los indicadores registrados muestra mejoras sostenidas. Trabajamos siempre respetando el ritmo de cada niño.`,
      'Comunidad Kinesfera',
      { backingMetric: `${totalSessions} sesiones registradas · ${improvedPct}% indicadores en mejora (anónimo)` }
    ),
    makePiece(
      'ach-2',
      `Meta destacada del periodo: ${topGoal}`,
      'Mostrar foco clínico en lenguaje cercano',
      'Carrusel breve',
      `Una de las metas más acompañadas en sala es ${topGoal.toLowerCase()}, combinando juego, consignas claras y cierre tranquilo.`
      , 'Familias y derivadores',
      { backingMetric: `Cohorte anónima: ${insights.totalUsers} usuarios` }
    ),
    makePiece(
      'ach-3',
      `Acompañamiento grupal en talleres de psicomotricidad`,
      'Visibilizar el valor del aprendizaje con pares',
      'Post foto / texto',
      `Con ${workshopCount} grupo(s) de taller registrado(s) y ${insights.workshopSummary.totalParticipants} participante(s) en total (sin datos personales), el juego compartido fortalece la confianza y el respeto de turnos.`,
      'Familias de 3 a 7 años',
      { backingMetric: `Asistencia promedio anónima: ${insights.workshopSummary.averageAttendancePct}%` }
    )
  ];

  return {
    id: monthKey,
    userId: params.userId,
    monthKey,
    monthLabel,
    generatedDate: todayYmd,
    generationMode: 'automatico',
    generatedWithoutAI: true,
    monthSummary: sanitizeMarketingCopy(
      `Borrador creado sin IA para ${monthLabel} (${seasonInfo.season} en Chile). Fechas clave: ${seasonInfo.keyDates.join(', ')}. Enfocado en ${seasonInfo.seasonalTheme.toLowerCase()}, integrando métricas anónimas (${insights.totalUsers} usuarios, ${totalSessions} sesiones) y listo para editar o regenerar con IA más tarde.`
    ),
    seasonalAndTrendInsights: [
      { insight: `Estación en Chile: ${seasonInfo.season}. Fechas del mes: ${seasonInfo.keyDates.join(' · ')}.`, sourceHint: 'Calendario local' },
      { insight: `Eje educativo sugerido: ${seasonInfo.seasonalTheme}.`, sourceHint: 'Plantilla base Kinesfera' }
    ],
    competitorGapAnalysis: [
      {
        observation: 'Muchas publicaciones infantiles muestran solo ejercicios rígidos sin considerar el juego ni la calma.',
        kinesferaDifferentiator: 'Explicar las 5 fases psicomotoras con ejemplos reales y materiales cotidianos del hogar.'
      }
    ],
    weeklyCalendar,
    educationalFamilyThemes,
    seasonalWorkshopIdeas,
    videoReelIdeas,
    acquisitionMessages,
    anonymousAchievementPosts,
    webSources: [],
    libraryDocsUsed: businessDocsNames,
    priorMonthsAvoided: priorTopics.slice(0, 12),
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

export function buildAutoMonthlyPlanMarkdown(plan: AutoMonthlyContentPlan): string {
  const lines: string[] = [];
  lines.push(`# Planificación Mensual de Contenidos — ${plan.monthLabel}`);
  lines.push(`Generado el: ${plan.generatedDate} (${plan.generationMode})`);
  lines.push('');
  if (plan.monthSummary) {
    lines.push(`## Resumen Estratégico`);
    lines.push(plan.monthSummary);
    lines.push('');
  }

  const renderSection = (title: string, items: AutoMonthlyContentPiece[]) => {
    lines.push(`## ${title}`);
    if (items.length === 0) {
      lines.push('- Sin ítems.');
    }
    items.forEach((item, idx) => {
      lines.push(`### ${idx + 1}. ${item.title}`);
      if (item.weekLabel || item.dayAndChannel || item.channel) {
        lines.push(`- **Programación / Canal:** ${[item.weekLabel, item.dayAndChannel, item.channel].filter(Boolean).join(' · ')}`);
      }
      lines.push(`- **Objetivo:** ${item.objective}`);
      lines.push(`- **Formato:** ${item.format}`);
      lines.push(`- **Público:** ${item.audience}`);
      if (item.backingMetric) {
        lines.push(`- **Respaldo anónimo:** ${item.backingMetric}`);
      }
      lines.push(`- **Texto sugerido:** ${item.suggestedText}`);
      lines.push('');
    });
  };

  renderSection('Calendario Semanal (Redes, Correo, WhatsApp)', plan.weeklyCalendar || []);
  renderSection('Ideas Respaldadas en Logros Anónimos (3 a 5)', plan.anonymousAchievementPosts || []);
  renderSection('Temas Educativos para Familias', plan.educationalFamilyThemes || []);
  renderSection('Ideas para Talleres o Actividades de la Época', plan.seasonalWorkshopIdeas || []);
  renderSection('Ideas para Videos o Reels', plan.videoReelIdeas || []);
  renderSection('Mensajes para Captar Usuarios', plan.acquisitionMessages || []);

  lines.push('## Fuentes Web Consultadas y Citadas');
  if ((plan.webSources || []).length === 0) {
    lines.push('- Sin URLs externas adjuntas en esta generación.');
  } else {
    plan.webSources.forEach(s => lines.push(`- [${s.title}](${s.url})`));
  }
  return sanitizeMarketingCopy(lines.join('\n'));
}

export function downloadAutoMonthlyPlanMarkdown(plan: AutoMonthlyContentPlan): void {
  const md = buildAutoMonthlyPlanMarkdown(plan);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Planificacion_Mensual_Kinesfera_${plan.monthKey}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function downloadAutoMonthlyPlanDocx(plan: AutoMonthlyContentPlan): Promise<void> {
  const branding = getCompanyBranding();
  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: `${branding.companyName} · Planificación Mensual de Contenidos`,
          size: 20,
          bold: true,
          color: '0E7490',
          font: 'Calibri'
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: sanitizeMarketingCopy(plan.monthLabel),
          size: 30,
          bold: true,
          color: '0F172A',
          font: 'Calibri'
        })
      ]
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: sanitizeMarketingCopy(plan.monthSummary || 'Planificación mensual editable.'),
          size: 22,
          color: '334155',
          font: 'Calibri'
        })
      ]
    })
  ];

  const appendPiecesSection = (heading: string, pieces: AutoMonthlyContentPiece[]) => {
    children.push(
      new Paragraph({
        spacing: { before: 220, after: 120 },
        children: [
          new TextRun({
            text: heading,
            size: 25,
            bold: true,
            color: '0E7490',
            font: 'Calibri'
          })
        ]
      })
    );

    pieces.forEach((p, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 60 },
          children: [
            new TextRun({
              text: `${idx + 1}. ${sanitizeMarketingCopy(p.title)}`,
              size: 22,
              bold: true,
              color: '0F172A',
              font: 'Calibri'
            })
          ]
        }),
        new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: `Objetivo: ${sanitizeMarketingCopy(p.objective)} · Formato: ${sanitizeMarketingCopy(p.format)} · Público: ${sanitizeMarketingCopy(p.audience)}`,
              size: 20,
              italics: true,
              color: '475569',
              font: 'Calibri'
            })
          ]
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({
              text: `Texto sugerido: ${sanitizeMarketingCopy(p.suggestedText)}`,
              size: 21,
              color: '1E293B',
              font: 'Calibri'
            })
          ]
        })
      );
    });
  };

  appendPiecesSection('Calendario Semanal (Redes, Correo, WhatsApp)', plan.weeklyCalendar || []);
  appendPiecesSection('Ideas Respaldadas en Logros Anónimos', plan.anonymousAchievementPosts || []);
  appendPiecesSection('Temas Educativos para Familias', plan.educationalFamilyThemes || []);
  appendPiecesSection('Ideas para Talleres de la Época', plan.seasonalWorkshopIdeas || []);
  appendPiecesSection('Ideas para Videos o Reels', plan.videoReelIdeas || []);
  appendPiecesSection('Mensajes para Captar Usuarios', plan.acquisitionMessages || []);

  if ((plan.webSources || []).length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 240, after: 100 },
        children: [
          new TextRun({
            text: 'Fuentes Web Citadas',
            size: 24,
            bold: true,
            color: '0E7490',
            font: 'Calibri'
          })
        ]
      })
    );
    plan.webSources.forEach(src => {
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: `• ${sanitizeMarketingCopy(src.title)} (${src.url})`,
              size: 19,
              color: '334155',
              font: 'Calibri'
            })
          ]
        })
      );
    });
  }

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
                    text: `${branding.companyName} · Marketing Mensual ${plan.monthLabel}`,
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
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'Página ', size: 18, color: '64748B', font: 'Calibri' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '64748B', font: 'Calibri' })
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
  const link = document.createElement('a');
  link.href = url;
  link.download = `Planificacion_Mensual_${plan.monthKey}_${extractIsoDateYMD(plan.generatedDate)}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function printAutoMonthlyPlanPDF(plan: AutoMonthlyContentPlan): void {
  const esc = (s: string) =>
    sanitizeMarketingCopy(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const renderSec = (title: string, items: AutoMonthlyContentPiece[]) => `
    <h2>${esc(title)}</h2>
    ${items
      .map(
        (p, i) => `
      <div class="card">
        <div class="title">${i + 1}. ${esc(p.title)}</div>
        <div class="meta">
          ${p.weekLabel ? `<span><strong>Semana:</strong> ${esc(p.weekLabel)}</span> · ` : ''}
          ${p.dayAndChannel || p.channel ? `<span><strong>Canal:</strong> ${esc(p.dayAndChannel || p.channel || '')}</span> · ` : ''}
          <span><strong>Objetivo:</strong> ${esc(p.objective)}</span> ·
          <span><strong>Formato:</strong> ${esc(p.format)}</span> ·
          <span><strong>Público:</strong> ${esc(p.audience)}</span>
        </div>
        ${p.backingMetric ? `<div class="metric">Respaldo anónimo: ${esc(p.backingMetric)}</div>` : ''}
        <p>${esc(p.suggestedText)}</p>
      </div>`
      )
      .join('')}
  `;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Planificación Mensual ${esc(plan.monthLabel)}</title>
<style>
  @page { size: letter; margin: 1.8cm; }
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; font-size: 10.5pt; line-height: 1.45; }
  h1 { color: #0e7490; font-size: 18pt; margin-bottom: 4px; }
  h2 { color: #0e7490; font-size: 12.5pt; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 18px; page-break-after: avoid; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
  .title { font-weight: 700; font-size: 11pt; margin-bottom: 4px; }
  .meta { font-size: 9.2pt; color: #475569; margin-bottom: 6px; }
  .metric { font-size: 9pt; color: #047857; font-weight: 600; margin-bottom: 4px; }
  p { margin: 0; white-space: pre-line; }
</style>
</head>
<body>
  <h1>Planificación Mensual de Marketing — ${esc(plan.monthLabel)}</h1>
  <div class="meta">Centro Clínico Kinesfera · Generado: ${esc(plan.generatedDate)} · Sin datos personales ni reuniones escolares</div>
  <p>${esc(plan.monthSummary)}</p>
  ${renderSec('Calendario Semanal (Redes, Correo, WhatsApp)', plan.weeklyCalendar || [])}
  ${renderSec('Ideas Respaldadas en Logros Anónimos (3 a 5)', plan.anonymousAchievementPosts || [])}
  ${renderSec('Temas Educativos para Familias', plan.educationalFamilyThemes || [])}
  ${renderSec('Ideas para Talleres de la Época', plan.seasonalWorkshopIdeas || [])}
  ${renderSec('Ideas para Videos o Reels', plan.videoReelIdeas || [])}
  ${renderSec('Mensajes para Captar Usuarios', plan.acquisitionMessages || [])}
  <h2>Fuentes Web Citadas</h2>
  <ul>
    ${(plan.webSources || []).map(w => `<li>${esc(w.title)} — ${esc(w.url)}</li>`).join('')}
  </ul>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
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

import {
  AdaptiveWeeklyPlanRecord,
  ClinicalEvaluations,
  PatientAnamnesis,
  ProgressNote,
  ProgressReportRecord,
  PsychomotorParticipant,
  PsychomotorWorkshopGroup,
  PsychomotorWorkshopSession,
  User
} from '../types';
import { calculatePatientAge } from './ageHelper';
import { GUIDED_CLOSING_AREAS } from './guidedSessionHelper';

export interface AnonymizedGoalMetric {
  goal: string;
  count: number;
}

export interface AnonymizedAreaOutcomeMetric {
  area: string;
  total: number;
  improved: number;
  maintained: number;
  regressed: number;
  improvedPct: number;
}

export interface AnonymizedActivityMetric {
  title: string;
  materials: string;
  count: number;
  adaptationStatus?: string;
}

export interface AnonymizedContentHook {
  id: string;
  format: 'Reel' | 'Carrusel' | 'Post';
  angle: string;
  hookText: string;
  bodySummary: string;
  materialsTip: string;
  sourceMetric: string;
}

export interface AnonymizedClinicalMarketingInsights {
  generatedAt: string;
  totalUsers: number;
  ageCohorts: {
    infants0to2: number;
    preschoolers2to5: number;
    schoolers6plus: number;
  };
  totalSessionsLogged: number;
  totalAreaOutcomesLogged: number;
  outcomeSummary: {
    improvedCount: number;
    maintainedCount: number;
    regressedCount: number;
    improvedPct: number;
    maintainedPct: number;
    regressedPct: number;
  };
  topWorkedGoals: AnonymizedGoalMetric[];
  areaBreakdown: AnonymizedAreaOutcomeMetric[];
  topAdaptiveActivities: AnonymizedActivityMetric[];
  topHomemadeMaterials: { material: string; count: number }[];
  workshopSummary: {
    activeGroups: number;
    totalParticipants: number;
    sessionsConducted: number;
    averageAttendancePct: number;
  };
  progressReportsCount: number;
  adaptivePlansCount: number;
  anonymizedHooks: AnonymizedContentHook[];
}

function sanitizePublicText(text: string): string {
  return (text || '')
    .replace(/óptima integración sensorio-?motriz/gi, 'óptimo desarrollo psicomotor')
    .replace(/integración sensorio-?motriz/gi, 'psicomotricidad')
    .replace(/integración sensorial/gi, 'psicomotricidad y regulación')
    .replace(/\bPacientes\b/g, 'Usuarios')
    .replace(/\bpacientes\b/g, 'usuarios')
    .replace(/\bPaciente\b/g, 'Usuario')
    .replace(/\bpaciente\b/g, 'usuario')
    .trim();
}

export function computeAnonymizedClinicalMarketingInsights(params: {
  patients?: User[];
  anamnesisData?: Record<string, PatientAnamnesis>;
  evaluationsData?: Record<string, ClinicalEvaluations>;
  progressNotes?: ProgressNote[];
  progressReports?: ProgressReportRecord[];
  adaptiveWeeklyPlans?: AdaptiveWeeklyPlanRecord[];
  workshopGroups?: PsychomotorWorkshopGroup[];
  workshopParticipants?: PsychomotorParticipant[];
  workshopSessions?: PsychomotorWorkshopSession[];
}): AnonymizedClinicalMarketingInsights {
  const patients = params.patients || [];
  const progressNotes = params.progressNotes || [];
  const progressReports = params.progressReports || [];
  const adaptiveWeeklyPlans = params.adaptiveWeeklyPlans || [];
  const workshopGroups = params.workshopGroups || [];
  const workshopParticipants = params.workshopParticipants || [];
  const workshopSessions = params.workshopSessions || [];

  let infants0to2 = 0;
  let preschoolers2to5 = 0;
  let schoolers6plus = 0;

  patients.forEach(p => {
    const age = calculatePatientAge(p.birthDate);
    if (age.isUnderTwo) infants0to2 += 1;
    else if (age.years <= 5) preschoolers2to5 += 1;
    else schoolers6plus += 1;
  });

  // Aggregate goals & structured session area outcomes strictly anonymously
  const goalMap = new Map<string, { label: string; count: number }>();
  const areaMap = new Map<string, { improved: number; maintained: number; regressed: number }>();

  let improvedCount = 0;
  let maintainedCount = 0;
  let regressedCount = 0;

  progressNotes.forEach(note => {
    if (Array.isArray(note.workedGoals)) {
      note.workedGoals.forEach(rawGoal => {
        const clean = sanitizePublicText(rawGoal);
        if (!clean) return;
        const key = clean.toLowerCase();
        const prev = goalMap.get(key);
        goalMap.set(key, { label: clean, count: (prev?.count || 0) + 1 });
      });
    }

    if (Array.isArray(note.areaOutcomes)) {
      note.areaOutcomes.forEach(outcome => {
        const cleanArea = sanitizePublicText(outcome.area || '');
        if (!cleanArea) return;
        const entry = areaMap.get(cleanArea) || { improved: 0, maintained: 0, regressed: 0 };
        if (outcome.rating === 'Mejoró') {
          entry.improved += 1;
          improvedCount += 1;
        } else if (outcome.rating === 'Se mantuvo') {
          entry.maintained += 1;
          maintainedCount += 1;
        } else if (outcome.rating === 'Retrocedió') {
          entry.regressed += 1;
          regressedCount += 1;
        }
        areaMap.set(cleanArea, entry);
      });
    }
  });

  // Agregar también métricas agregadas 100% anónimas de sesiones guiadas de talleres grupales (sin nombres ni childObservations)
  workshopSessions.forEach(sess => {
    if (Array.isArray(sess.workedGoals)) {
      sess.workedGoals.forEach(rawGoal => {
        const clean = sanitizePublicText(rawGoal);
        if (!clean) return;
        const key = clean.toLowerCase();
        const prev = goalMap.get(key);
        goalMap.set(key, { label: clean, count: (prev?.count || 0) + 1 });
      });
    }

    const closingPerf = sess.guidedSession?.closing?.areaPerformance;
    if (closingPerf) {
      GUIDED_CLOSING_AREAS.forEach(areaDef => {
        const rating = closingPerf[areaDef.key];
        if (!rating) return;
        const cleanArea = sanitizePublicText(areaDef.label);
        const entry = areaMap.get(cleanArea) || { improved: 0, maintained: 0, regressed: 0 };
        if (rating === 'Mejoró') {
          entry.improved += 1;
          improvedCount += 1;
        } else if (rating === 'Se mantuvo') {
          entry.maintained += 1;
          maintainedCount += 1;
        } else if (rating === 'Retrocedió') {
          entry.regressed += 1;
          regressedCount += 1;
        }
        areaMap.set(cleanArea, entry);
      });
    }
  });

  const totalOutcomes = improvedCount + maintainedCount + regressedCount;
  const improvedPct = totalOutcomes > 0 ? Math.round((improvedCount / totalOutcomes) * 100) : 0;
  const maintainedPct = totalOutcomes > 0 ? Math.round((maintainedCount / totalOutcomes) * 100) : 0;
  const regressedPct = totalOutcomes > 0 ? Math.max(0, 100 - improvedPct - maintainedPct) : 0;

  const topWorkedGoals: AnonymizedGoalMetric[] = Array.from(goalMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map(g => ({ goal: g.label, count: g.count }));

  const areaBreakdown: AnonymizedAreaOutcomeMetric[] = Array.from(areaMap.entries())
    .map(([area, stats]) => {
      const total = stats.improved + stats.maintained + stats.regressed;
      return {
        area,
        total,
        improved: stats.improved,
        maintained: stats.maintained,
        regressed: stats.regressed,
        improvedPct: total > 0 ? Math.round((stats.improved / total) * 100) : 0
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  // Aggregate adaptive weekly activities & homemade materials (strictly anonymized)
  const actMap = new Map<string, AnonymizedActivityMetric>();
  const matMap = new Map<string, number>();

  adaptiveWeeklyPlans.forEach(plan => {
    (plan.activities || []).forEach(act => {
      const cleanTitle = sanitizePublicText(act.title);
      const cleanMat = sanitizePublicText(act.homeMaterialsNeeded || '');
      if (cleanTitle) {
        const key = cleanTitle.toLowerCase();
        const existing = actMap.get(key);
        actMap.set(key, {
          title: cleanTitle,
          materials: cleanMat || existing?.materials || 'Elementos cotidianos del hogar',
          count: (existing?.count || 0) + 1,
          adaptationStatus: act.adaptationStatus || existing?.adaptationStatus
        });
      }
      if (cleanMat) {
        cleanMat
          .split(/[,+y/]/)
          .map(s => s.trim())
          .filter(s => s.length >= 3 && s.length <= 45)
          .forEach(mat => {
            const norm = mat.charAt(0).toUpperCase() + mat.slice(1).toLowerCase();
            matMap.set(norm, (matMap.get(norm) || 0) + 1);
          });
      }
    });
  });

  // Agregar actividades exitosas y materiales desde Fase 2 (Juego) de notas guiadas (100% anónimo, sin nombres ni observaciones individuales)
  const recordGuidedPlayAct = (playAndMaterials?: string, modalities?: string[], metGoals?: string) => {
    const cleanAct = sanitizePublicText(playAndMaterials || '');
    if (!cleanAct || cleanAct.length < 4) return;
    const modLabel = modalities && modalities.length > 0 ? ` (${modalities.join('/')})` : '';
    const title = `Propuesta psicomotriz${modLabel}: ${cleanAct.length > 70 ? `${cleanAct.slice(0, 67)}...` : cleanAct}`;
    const key = title.toLowerCase();
    const existing = actMap.get(key);
    actMap.set(key, {
      title,
      materials: cleanAct,
      count: (existing?.count || 0) + 1,
      adaptationStatus: metGoals || existing?.adaptationStatus
    });
  };

  progressNotes.forEach(note => {
    const p2 = note.guidedSession?.phase2Play;
    if (p2 && !p2.skipped) {
      recordGuidedPlayAct(p2.playAndMaterials, p2.modalities, p2.metSessionGoals);
    }
  });
  workshopSessions.forEach(sess => {
    const p2 = sess.guidedSession?.phase2Play;
    if (p2 && !p2.skipped) {
      recordGuidedPlayAct(p2.playAndMaterials, p2.modalities, p2.metSessionGoals);
    }
  });

  const topAdaptiveActivities = Array.from(actMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const topHomemadeMaterials = Array.from(matMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([material, count]) => ({ material, count }));

  // Aggregate workshops anonymously
  const activeGroups = workshopGroups.filter(g => g.status === 'activo').length;
  let totalAttRecords = 0;
  let presentAttRecords = 0;
  workshopSessions.forEach(s => {
    (s.participants || []).forEach(att => {
      totalAttRecords += 1;
      if (att.attendance === 'presente') presentAttRecords += 1;
    });
  });
  const averageAttendancePct =
    totalAttRecords > 0 ? Math.round((presentAttRecords / totalAttRecords) * 100) : 0;

  // Build ethical, 100% anonymized content hooks backed by live cohort metrics
  const topArea = areaBreakdown[0];
  const topGoal = topWorkedGoals[0];
  const topAct = topAdaptiveActivities[0];
  const dominantCohortLabel =
    infants0to2 >= preschoolers2to5 && infants0to2 >= schoolers6plus
      ? 'lactantes (0 a 24 meses)'
      : preschoolers2to5 >= schoolers6plus
      ? 'preescolares (2 a 5 años)'
      : 'escolares (6+ años)';

  const anonymizedHooks: AnonymizedContentHook[] = [
    {
      id: 'hook-outcomes',
      format: 'Carrusel',
      angle: 'Resultados Reales del Progreso Clínico',
      hookText:
        totalOutcomes > 0
          ? `"En nuestras sesiones de kinesiología pediátrica y psicomotricidad, el ${improvedPct}% de los registros por área muestran avance sostenido cuando la familia replica el juego en casa."`
          : `"¿Por qué medimos el progreso sesión a sesión con objetivos claros y tablas comparativas para las familias?"`,
      bodySummary: topArea
        ? `Destacar cómo áreas como "${topArea.area}" (${topArea.improvedPct}% con avance registrado) responden mejor con juego guiado de 10 a 15 minutos diarios y seguimiento objetivo.`
        : 'Explicar en lenguaje cercano para padres el sistema de seguimiento sesión a sesión y la importancia de comparar avances reales sin improvisar.',
      materialsTip: 'Mostrar lámina con flechas de evolución anonimizada (sin nombres ni rostros).',
      sourceMetric:
        totalOutcomes > 0
          ? `${totalOutcomes} evaluaciones por área · ${improvedPct}% Mejoró / ${maintainedPct}% Se mantuvo`
          : `${progressNotes.length} sesiones registradas en la clínica`
    },
    {
      id: 'hook-home-materials',
      format: 'Reel',
      angle: 'Actividad Práctica con Materiales Caseros',
      hookText: topAct
        ? `"No necesitas juguetes caros para estimular a tu hijo: mira cómo usamos '${topAct.title}' con materiales que ya tienes en casa."`
        : `"3 juegos simples con cojines, cinta de papel y pelotas blandas para potenciar el equilibrio y la coordinación en casa."`,
      bodySummary: topAct
        ? `Demostrar paso a paso la actividad "${topAct.title}" adaptando la dificultad según si el niño necesita reforzar o avanzar.`
        : 'Explicar cómo graduar la complejidad de un circuito casero (más apoyo si cuesta, doble objetivo si ya domina el paso).',
      materialsTip: topAct
        ? `Materiales usados en pautas reales: ${topAct.materials}.`
        : 'Cojines del sillón, cinta masking tape y cuchara con pelota liviana.',
      sourceMetric: `${adaptiveWeeklyPlans.length} pautas semanales adaptativas generadas`
    },
    {
      id: 'hook-cohort-age',
      format: 'Reel',
      angle: `Foco Etario Principal: ${dominantCohortLabel}`,
      hookText:
        patients.length > 0
          ? `"Gran parte de las consultas actuales que acompañamos corresponden a ${dominantCohortLabel}. Esto es lo primero que observamos en evaluación."`
          : `"¿Cuándo consultar por psicomotricidad infantil en Copiapó? Señales clave por etapa de desarrollo."`,
      bodySummary: topGoal
        ? `Abordar la pregunta más frecuente de los apoderados conectándola con el objetivo clínico más trabajado: "${topGoal.goal}".`
        : 'Explicar las ventanas de neuroplasticidad en lactantes (control cefálico, simetría craneal) y preescolares (equilibrio, tono, praxias).',
      materialsTip: 'Grabación frontal del kinesiólogo en colchoneta sin presencia de usuarios.',
      sourceMetric: `Cohorte anónima: ${infants0to2} lactantes · ${preschoolers2to5} preescolares · ${schoolers6plus} escolares`
    },
    {
      id: 'hook-workshops',
      format: 'Post',
      angle: 'Talleres Grupales de Psicomotricidad',
      hookText:
        workshopGroups.length > 0
          ? `"En nuestros Talleres de Psicomotricidad (${activeGroups} grupos activos) el movimiento compartido potencia el tono, el vínculo y el seguimiento de instrucciones."`
          : `"¿Tu hijo se mueve mejor cuando juega con pares? Así funcionan los Talleres de Psicomotricidad en grupos reducidos."`,
      bodySummary:
        'Comunicar cómo el juego en grupo pequeño (postura, espacio, turno y relación con el otro) complementa el trabajo en casa con evaluación inicial y final para los padres.',
      materialsTip: 'Foto de circuitos con módulos de gomaespuma y aros antes de iniciar el taller.',
      sourceMetric:
        workshopGroups.length > 0
          ? `${workshopParticipants.length} inscritos · ${averageAttendancePct || 100}% asistencia promedio`
          : 'Módulo Talleres de Psicomotricidad conectado'
    }
  ];

  return {
    generatedAt: new Date().toISOString().slice(0, 10),
    totalUsers: patients.length,
    ageCohorts: {
      infants0to2,
      preschoolers2to5,
      schoolers6plus
    },
    totalSessionsLogged: progressNotes.length,
    totalAreaOutcomesLogged: totalOutcomes,
    outcomeSummary: {
      improvedCount,
      maintainedCount,
      regressedCount,
      improvedPct,
      maintainedPct,
      regressedPct
    },
    topWorkedGoals,
    areaBreakdown,
    topAdaptiveActivities,
    topHomemadeMaterials,
    workshopSummary: {
      activeGroups,
      totalParticipants: workshopParticipants.length,
      sessionsConducted: workshopSessions.length,
      averageAttendancePct
    },
    progressReportsCount: progressReports.length,
    adaptivePlansCount: adaptiveWeeklyPlans.length,
    anonymizedHooks
  };
}

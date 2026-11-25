import { 
  PsychomotorWorkshopGroup, 
  PsychomotorParticipant, 
  PsychomotorParticipantEvaluation, 
  PsychomotorWorkshopSession,
  PsychomotorBriefAnamnesis,
  PsychomotorFamilyReport,
  WorkshopFamilyAreaItem,
  WorkshopTrafficLightColor,
  PsychomotorAreaKey
} from '../types';
import {
  PSYCHOMOTOR_AREAS,
  INSTRUCTION_FOLLOWING_AUTOMATIC_GOAL
} from '../services/psychomotorWorkshopService';
import { calculatePatientAge, formatDateDMY } from './ageHelper';

export function sanitizeWorkshopText(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/óptima integración sensorio-?motriz/gi, 'óptimo desarrollo psicomotor')
    .replace(/integración sensorio-?motriz/gi, 'psicomotricidad')
    .replace(/integración sensorial/gi, 'psicomotricidad y regulación corporal')
    .trim();
}

export function shouldAddInstructionGoalFromAnamnesis(
  anamnesis?: PsychomotorBriefAnamnesis | null
): boolean {
  if (!anamnesis) return false;
  return (
    anamnesis.followsSimpleInstructions === 'no' ||
    anamnesis.followsTwoStepInstructions === 'no'
  );
}

export function getWorkshopTrafficLight(score: number): {
  trafficLight: WorkshopTrafficLightColor;
  levelLabel: string;
} {
  if (score >= 4) {
    return { trafficLight: 'verde', levelLabel: '4 · Consolidado' };
  }
  if (score === 3) {
    return { trafficLight: 'verde', levelLabel: '3 · Emergente (Acorde)' };
  }
  if (score === 2) {
    return { trafficLight: 'amarillo', levelLabel: '2 · En proceso' };
  }
  return { trafficLight: 'rojo', levelLabel: '1 · Requiere apoyo' };
}

const HOME_PLAY_TIPS_BY_AREA: Record<PsychomotorAreaKey, string> = {
  movimiento:
    'Armen un circuito corto en el living con cojines para saltar, pasar por debajo de una silla y caminar sobre cinta en el suelo (10 min de juego libre).',
  posturaYTono:
    'Jueguen a "estatuas de animales" (caminar como oso, rana o flamenco) para fortalecer la postura y el equilibrio de forma entretenida.',
  relacionConObjetos:
    'Lancen y atrapen una pelota blanda o globos con ambas manos, o apilen cajas y vasos plásticos armando torres altas.',
  espacioYTiempo:
    'Jueguen al "simón dice" espacial: esconder un juguete "arriba", "abajo", "adentro" o "detrás" y marchar lento o rápido al ritmo de palmas.',
  relacionConElOtro:
    'Practiquen juegos de turnos simples (rodar una pelota ida y vuelta o armar un rompecabezas de a dos) celebrando cuando espera su turno.',
  lenguajeYComunicacion:
    'Durante el juego favorito del niño, hagan pausas breves para invitarlo a pedir "más", "ayuda" o elegir entre dos juguetes con gestos o palabras.',
  seguimientoDeInstrucciones:
    'Practiquen juegos de 1 consigna corta a la vez ("busca el cojín azul y ponlo aquí") mirando a los ojos y reforzando con un choque de manos.'
};

const AREA_OBJECTIVES_BY_KEY: Record<PsychomotorAreaKey, string> = {
  movimiento: 'Ampliar la coordinación dinámica general en desplazamientos, saltos y circuitos de juego.',
  posturaYTono: 'Fortalecer el equilibrio y la regulación postural mediante posturas lúdicas y juego en colchoneta.',
  relacionConObjetos: 'Potenciar la manipulación, coordinación ojo-mano y uso creativo de materiales del taller.',
  espacioYTiempo: 'Favorecer la orientación espacial, los límites del cuerpo en movimiento y el ritmo compartido.',
  relacionConElOtro: 'Promover el juego compartido, el respeto de turnos y el vínculo seguro con pares.',
  lenguajeYComunicacion: 'Estimular la comunicación funcional de necesidades, gustos y pedidos durante la actividad motriz.',
  seguimientoDeInstrucciones: INSTRUCTION_FOLLOWING_AUTOMATIC_GOAL
};

export function buildWorkshopFamilyReportDraft(params: {
  participant: PsychomotorParticipant;
  group: PsychomotorWorkshopGroup;
  initialEval: PsychomotorParticipantEvaluation;
  finalEval?: PsychomotorParticipantEvaluation;
  briefAnamnesis?: PsychomotorBriefAnamnesis | null;
  sessions?: PsychomotorWorkshopSession[];
  clinicianName?: string;
  clinicianSpecialty?: string;
  clinicianRegistry?: string;
  existingReport?: PsychomotorFamilyReport | null;
}): PsychomotorFamilyReport {
  if (params.existingReport) {
    return {
      ...params.existingReport,
      loQueObservamos: sanitizeWorkshopText(params.existingReport.loQueObservamos),
      fortalezas: params.existingReport.fortalezas.map(f => sanitizeWorkshopText(f)),
      objetivosTaller: params.existingReport.objetivosTaller.map(o => sanitizeWorkshopText(o)),
      recomendacionesHogar: params.existingReport.recomendacionesHogar.slice(0, 3).map(r => sanitizeWorkshopText(r)),
      chartExplanation: sanitizeWorkshopText(params.existingReport.chartExplanation)
    };
  }

  const { participant, group, initialEval, finalEval, briefAnamnesis, sessions = [] } = params;
  const activeEval = finalEval || initialEval;
  const childName = `${participant.firstName} ${participant.lastName}`.trim();
  const ageInfo = calculatePatientAge(participant.birthDate);
  const reportDate = new Date().toISOString().slice(0, 10);

  // Asistencia registrada si existen sesiones
  const participantSessions = sessions.filter(
    s => s.participants && s.participants.some(p => p.participantId === participant.id)
  );
  const presentCount = participantSessions.filter(
    s => s.participants.find(p => p.participantId === participant.id)?.attendance === 'presente'
  ).length;
  const attendancePercent =
    participantSessions.length > 0 ? Math.round((presentCount / participantSessions.length) * 100) : undefined;

  // Mapear las 7 áreas evaluadas con datos reales registrados
  const areaChartScores: WorkshopFamilyAreaItem[] = PSYCHOMOTOR_AREAS.map(area => {
    const entry = activeEval.scores?.[area.key];
    const score = typeof entry?.score === 'number' ? entry.score : 0;
    const { trafficLight, levelLabel } = getWorkshopTrafficLight(score || 1);
    return {
      key: area.key,
      label: area.label,
      score,
      trafficLight: score > 0 ? trafficLight : 'amarillo',
      levelLabel: score > 0 ? levelLabel : 'Sin datos',
      note: entry?.notes ? sanitizeWorkshopText(entry.notes) : undefined
    };
  });

  const evaluatedItems = areaChartScores.filter(a => a.score > 0);
  const sortedDesc = [...evaluatedItems].sort((a, b) => b.score - a.score);
  const sortedAsc = [...evaluatedItems].sort((a, b) => a.score - b.score);

  // Fortalezas (2 a 3) estrictamente de lo registrado
  const fortalezas: string[] = [];
  sortedDesc
    .filter(a => a.score >= 3)
    .slice(0, 3)
    .forEach(a => {
      const noteSuffix = a.note ? `: ${a.note}` : '';
      fortalezas.push(`${a.label} (${a.levelLabel})${noteSuffix}`);
    });

  if (fortalezas.length < 3 && briefAnamnesis?.favoritePlay?.trim()) {
    fortalezas.push(
      `Disfruta e inicia juego activo con: ${sanitizeWorkshopText(briefAnamnesis.favoritePlay)}.`
    );
  }
  if (fortalezas.length < 2 && briefAnamnesis?.enjoyedActivities?.trim()) {
    fortalezas.push(
      `Buena disposición frente a actividades de su interés (${sanitizeWorkshopText(briefAnamnesis.enjoyedActivities)}).`
    );
  }
  if (fortalezas.length === 0) {
    fortalezas.push('Sin datos suficientes registrados en áreas consolidada/emergente.');
  }

  // Áreas a potenciar (2 a 3) priorizando puntajes menores
  const areasAPotenciar: WorkshopFamilyAreaItem[] = sortedAsc
    .slice(0, 3)
    .map(a => ({
      ...a,
      note: a.note || `Área priorizada en el acompañamiento grupal (${a.levelLabel}).`
    }));

  // Objetivos del taller
  const goalsSet = new Set<string>();
  const anamnesisTriggersInstruction = shouldAddInstructionGoalFromAnamnesis(briefAnamnesis);
  const evalTriggersInstruction =
    (initialEval.scores?.seguimientoDeInstrucciones?.score || 4) <= 2 ||
    (activeEval.scores?.seguimientoDeInstrucciones?.score || 4) <= 2;

  if (anamnesisTriggersInstruction || evalTriggersInstruction) {
    goalsSet.add(INSTRUCTION_FOLLOWING_AUTOMATIC_GOAL);
  }
  (initialEval.recommendedGoals || []).forEach(g => {
    const clean = sanitizeWorkshopText(g);
    if (clean) goalsSet.add(clean);
  });
  areasAPotenciar.forEach(a => {
    if (goalsSet.size < 4) {
      goalsSet.add(AREA_OBJECTIVES_BY_KEY[a.key]);
    }
  });
  if (briefAnamnesis?.expectedGoalFromWorkshop?.trim() && goalsSet.size < 4) {
    goalsSet.add(
      `Acompañar la meta familiar registrada: "${sanitizeWorkshopText(briefAnamnesis.expectedGoalFromWorkshop)}".`
    );
  }
  const objetivosTaller = Array.from(goalsSet).slice(0, 4);

  // Recomendaciones para el hogar (máx. 3, concretas y basadas en juego)
  const homeTipsSet = new Set<string>();
  areasAPotenciar.forEach(a => {
    if (homeTipsSet.size < 3) {
      homeTipsSet.add(HOME_PLAY_TIPS_BY_AREA[a.key]);
    }
  });
  if (homeTipsSet.size < 3 && briefAnamnesis?.favoritePlay?.trim()) {
    homeTipsSet.add(
      `Aprovechar su interés en "${sanitizeWorkshopText(briefAnamnesis.favoritePlay)}" para invitar pequeños desafíos motores de 10 minutos al día.`
    );
  }
  const recomendacionesHogar = Array.from(homeTipsSet).slice(0, 3);

  // "Lo que observamos" (3 a 5 líneas en lenguaje cercano, solo datos reales)
  const topLabels = sortedDesc.slice(0, 2).map(a => a.label.toLowerCase()).join(' y ');
  const focusLabels = areasAPotenciar.slice(0, 2).map(a => a.label.toLowerCase()).join(' y ');
  const obsLine = activeEval.generalObservations?.trim()
    ? sanitizeWorkshopText(activeEval.generalObservations)
    : '';
  const anamnesisLine = briefAnamnesis?.mainConcernOrImprovement?.trim()
    ? ` En sintonía con la familia, consideraremos su interés en ${sanitizeWorkshopText(briefAnamnesis.mainConcernOrImprovement).toLowerCase()}.`
    : '';

  const loQueObservamos = sanitizeWorkshopText(
    `En la observación inicial realizada el ${formatDateDMY(activeEval.evaluationDate)}, ${participant.firstName} (${ageInfo.ageText}) participó en la exploración lúdica del taller "${group.name}". ` +
      (topLabels
        ? `Mostró sus mayores recursos en ${topLabels}, `
        : 'Mostró disposición para explorar los materiales propuestos, ') +
      (focusLabels
        ? `y acompañaremos de cerca ${focusLabels} para fortalecer su confianza y autonomía en grupo.`
        : 'avanzando de forma gradual en las propuestas motrices.') +
      (obsLine ? ` ${obsLine}` : '') +
      anamnesisLine
  );

  const chartExplanation =
    'Cada barra muestra del 1 al 4 cómo se observó al niño hoy en el taller (1 = requiere apoyo, 2 = en proceso, 3 = emergente, 4 = consolidado); nuestro foco es acompañar el paso gradual hacia mayor confianza.';

  return {
    id: `pfamrep_${participant.id}_${reportDate}`,
    userId: participant.userId,
    groupId: group.id,
    participantId: participant.id,
    sourceEvalId: activeEval.id,
    sourceAnamnesisId: briefAnamnesis?.id,
    reportDate,
    childName,
    childBirthDate: participant.birthDate,
    chronologicalAgeText: ageInfo.ageText,
    workshopName: group.name,
    workshopSchedule: group.dayAndTime || 'Sin datos',
    workshopLocation: group.location || 'Sin datos',
    professionalName: params.clinicianName || group.leadProfessional || 'Sin datos',
    professionalSpecialty: params.clinicianSpecialty || 'Kinesiología Pediátrica y Psicomotricidad',
    professionalRegistry: params.clinicianRegistry || 'Registro SIS 515956',
    loQueObservamos,
    fortalezas,
    areasAPotenciar,
    objetivosTaller,
    recomendacionesHogar,
    areaChartScores,
    chartExplanation,
    preferredChartType: 'bar',
    attendancePercent,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export function formatWorkshopFamilyReportWhatsApp(report: PsychomotorFamilyReport): string {
  const lines: string[] = [
    `*Kinesfera Copiapó · Informe Breve para Familias*`,
    `*Taller:* ${sanitizeWorkshopText(report.workshopName)}`,
    `*Participante:* ${sanitizeWorkshopText(report.childName)} (${report.chronologicalAgeText})`,
    `*Fecha:* ${formatDateDMY(report.reportDate)}`,
    '',
    `*Lo que observamos:*`,
    sanitizeWorkshopText(report.loQueObservamos),
    '',
    `*Fortalezas observadas:*`,
    ...report.fortalezas.slice(0, 3).map(f => `• ${sanitizeWorkshopText(f)}`),
    '',
    `*Áreas a potenciar en el taller:*`,
    ...report.areasAPotenciar.slice(0, 3).map(a => `• ${a.label} (${a.levelLabel})`),
    '',
    `*Objetivos del taller:*`,
    ...report.objetivosTaller.map(o => `• ${sanitizeWorkshopText(o)}`),
    '',
    `*Ideas de juego en casa (máx. 3):*`,
    ...report.recomendacionesHogar.slice(0, 3).map((r, i) => `${i + 1}. ${sanitizeWorkshopText(r)}`),
    '',
    `*Datos del taller:* ${sanitizeWorkshopText(report.workshopSchedule)} · ${sanitizeWorkshopText(report.workshopLocation)} · ${sanitizeWorkshopText(report.professionalName)}`
  ];
  return lines.join('\n');
}

function build1PageSvgChart(report: PsychomotorFamilyReport): string {
  const items = report.areaChartScores || [];
  if (report.preferredChartType === 'radar' && items.length >= 3) {
    const cx = 145;
    const cy = 110;
    const maxR = 72;
    const n = items.length;
    const rings = [1, 2, 3, 4].map(lv => {
      const r = (lv / 4) * maxR;
      const pts = items
        .map((_, i) => {
          const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
          return `${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`;
        })
        .join(' ');
      return `<polygon points="${pts}" fill="none" stroke="#e2e8f0" stroke-width="1" />`;
    });
    const dataPts = items
      .map((item, i) => {
        const val = Math.max(0.5, item.score || 0);
        const r = (val / 4) * maxR;
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
        return `${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`;
      })
      .join(' ');
    const labels = items
      .map((item, i) => {
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
        const lx = cx + (maxR + 18) * Math.cos(ang);
        const ly = cy + (maxR + 14) * Math.sin(ang);
        const shortName = item.label.length > 14 ? `${item.label.slice(0, 13)}…` : item.label;
        return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" font-size="8" font-weight="700" fill="#334155" text-anchor="middle">${shortName} (${item.score || '-'})</text>`;
      })
      .join('');
    return `
      <svg viewBox="0 0 290 220" style="width:100%; max-width:300px; height:auto; display:block; margin:0 auto;">
        ${rings.join('')}
        <polygon points="${dataPts}" fill="rgba(8, 145, 178, 0.22)" stroke="#0891b2" stroke-width="2" />
        ${labels}
      </svg>
    `;
  }

  // Barras horizontales simples (1 a 4)
  const rows = items
    .map((item, idx) => {
      const y = idx * 24 + 8;
      const barMaxW = 150;
      const w = Math.max(8, ((item.score || 0) / 4) * barMaxW);
      const fill =
        item.trafficLight === 'verde' ? '#10b981' : item.trafficLight === 'amarillo' ? '#f59e0b' : '#ef4444';
      const shortLabel = item.label.length > 24 ? `${item.label.slice(0, 22)}…` : item.label;
      return `
        <text x="0" y="${y + 12}" font-size="9.5" font-weight="700" fill="#1e293b">${shortLabel}</text>
        <rect x="148" y="${y + 2}" width="${barMaxW}" height="12" rx="4" fill="#f1f5f9" />
        <rect x="148" y="${y + 2}" width="${w}" height="12" rx="4" fill="${fill}" />
        <text x="306" y="${y + 12}" font-size="9.5" font-weight="800" fill="#0f172a">${item.score || '-'}/4</text>
      `;
    })
    .join('');

  return `<svg viewBox="0 0 335 ${items.length * 24 + 10}" style="width:100%; height:auto; display:block;">${rows}</svg>`;
}

export function generateWorkshopFamilyReport1PageHtml(report: PsychomotorFamilyReport): string {
  const badgeColor = (tl: WorkshopTrafficLightColor) =>
    tl === 'verde'
      ? 'background:#dcfce7; color:#166534; border:1px solid #86efac;'
      : tl === 'amarillo'
      ? 'background:#fef3c7; color:#92400e; border:1px solid #fcd34d;'
      : 'background:#fee2e2; color:#991b1b; border:1px solid #fca5a5;';

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Informe Familia Taller - ${sanitizeWorkshopText(report.childName)}</title>
  <style>
    @page { size: letter; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 10px 14px;
      font-size: 11px;
      line-height: 1.38;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #0891b2;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .brand { font-size: 15px; font-weight: 900; color: #0e7490; text-transform: uppercase; letter-spacing: 0.3px; }
    .sub { font-size: 10px; color: #475569; }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 8px 10px;
      margin-bottom: 10px;
    }
    .meta-lbl { font-size: 8.5px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .meta-val { font-size: 10.5px; font-weight: 700; color: #0f172a; }
    h3 { font-size: 11px; font-weight: 800; color: #0e7490; text-transform: uppercase; margin: 8px 0 4px 0; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; }
    .cols-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 8px; }
    ul { margin: 0; padding-left: 16px; }
    li { margin-bottom: 3px; }
    .pill { display: inline-block; font-size: 9px; font-weight: 700; padding: 1px 6px; border-radius: 4px; margin-left: 4px; }
    .footer {
      margin-top: 10px;
      padding-top: 6px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #475569;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">Kinesfera Copiapó · Informe Breve para Familias</div>
      <div class="sub">Talleres de Psicomotricidad · Creando sentido al juego</div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:9px; color:#64748b; text-transform:uppercase;">Fecha del informe</div>
      <div style="font-size:11px; font-weight:800;">${formatDateDMY(report.reportDate)}</div>
    </div>
  </div>

  <div class="meta-grid">
    <div><div class="meta-lbl">Niño / Participante</div><div class="meta-val">${sanitizeWorkshopText(report.childName)}</div></div>
    <div><div class="meta-lbl">Edad</div><div class="meta-val">${sanitizeWorkshopText(report.chronologicalAgeText)}</div></div>
    <div><div class="meta-lbl">Taller</div><div class="meta-val">${sanitizeWorkshopText(report.workshopName)}</div></div>
    <div><div class="meta-lbl">Horario y Lugar</div><div class="meta-val">${sanitizeWorkshopText(report.workshopSchedule)}</div></div>
  </div>

  <h3>Lo que observamos</h3>
  <div class="box" style="background:#f0fdfa; border-color:#99f6e4;">
    ${sanitizeWorkshopText(report.loQueObservamos)}
  </div>

  <div class="cols-2">
    <div class="box" style="margin-bottom:0;">
      <h3 style="margin-top:0;">Fortalezas del niño</h3>
      <ul>
        ${report.fortalezas.slice(0, 3).map(f => `<li>${sanitizeWorkshopText(f)}</li>`).join('')}
      </ul>
    </div>
    <div class="box" style="margin-bottom:0;">
      <h3 style="margin-top:0;">Áreas a potenciar en el taller</h3>
      <ul>
        ${report.areasAPotenciar
          .slice(0, 3)
          .map(
            a =>
              `<li><strong>${a.label}</strong><span class="pill" style="${badgeColor(a.trafficLight)}">${a.levelLabel}</span>${
                a.note ? `<div style="font-size:9.5px; color:#475569;">${sanitizeWorkshopText(a.note)}</div>` : ''
              }</li>`
          )
          .join('')}
      </ul>
    </div>
  </div>

  <div class="cols-2">
    <div class="box" style="margin-bottom:0;">
      <h3 style="margin-top:0;">Perfil de las 7 áreas (1 a 4)</h3>
      ${build1PageSvgChart(report)}
      <div style="font-size:9.5px; color:#475569; margin-top:4px;">${sanitizeWorkshopText(report.chartExplanation)}</div>
    </div>
    <div>
      <div class="box">
        <h3 style="margin-top:0;">Objetivos del taller</h3>
        <ul>
          ${report.objetivosTaller.map(o => `<li>${sanitizeWorkshopText(o)}</li>`).join('')}
        </ul>
      </div>
      <div class="box" style="margin-bottom:0; background:#ecfdf5; border-color:#a7f3d0;">
        <h3 style="margin-top:0; color:#065f46;">Recomendaciones para el hogar (máx. 3)</h3>
        <ul>
          ${report.recomendacionesHogar
            .slice(0, 3)
            .map(r => `<li>${sanitizeWorkshopText(r)}</li>`)
            .join('')}
        </ul>
      </div>
    </div>
  </div>

  <div class="footer">
    <div><strong>Lugar:</strong> ${sanitizeWorkshopText(report.workshopLocation)} · <strong>Horario:</strong> ${sanitizeWorkshopText(report.workshopSchedule)}</div>
    <div style="text-align:right;"><strong>${sanitizeWorkshopText(report.professionalName)}</strong> · ${sanitizeWorkshopText(report.professionalRegistry || '')}</div>
  </div>
</body>
</html>`;
}

export function openPrintableWorkshopFamilyReport(report: PsychomotorFamilyReport): void {
  const html = generateWorkshopFamilyReport1PageHtml(report);
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 500);
  }
}

export function generateParticipantReportHtml(
  participant: PsychomotorParticipant,
  group: PsychomotorWorkshopGroup,
  initialEval?: PsychomotorParticipantEvaluation,
  finalEval?: PsychomotorParticipantEvaluation,
  sessions: PsychomotorWorkshopSession[] = []
): string {
  // Calcular asistencia
  const participantSessions = sessions.filter(s => 
    s.participants && s.participants.some(p => p.participantId === participant.id)
  );
  const presentCount = participantSessions.filter(s => 
    s.participants.find(p => p.participantId === participant.id)?.attendance === 'presente'
  ).length;
  const attendanceRate = participantSessions.length > 0 
    ? Math.round((presentCount / participantSessions.length) * 100) 
    : 100;

  // Filas de áreas
  const areaRows = PSYCHOMOTOR_AREAS.map(area => {
    const initScore = initialEval?.scores?.[area.key]?.score;
    const finScore = finalEval?.scores?.[area.key]?.score;

    const getScoreBadge = (sc?: number) => {
      if (!sc) return '<span style="color:#94a3b8; font-weight:bold;">Sin registrar</span>';
      if (sc === 4) return '<span style="color:#16a34a; font-weight:bold; background:#dcfce7; padding:2px 8px; border-radius:6px;">4 · Consolidado</span>';
      if (sc === 3) return '<span style="color:#2563eb; font-weight:bold; background:#dbeafe; padding:2px 8px; border-radius:6px;">3 · Emergente</span>';
      if (sc === 2) return '<span style="color:#ca8a04; font-weight:bold; background:#fef9c3; padding:2px 8px; border-radius:6px;">2 · En Proceso</span>';
      return '<span style="color:#dc2626; font-weight:bold; background:#fee2e2; padding:2px 8px; border-radius:6px;">1 · Con Apoyo</span>';
    };

    return `
      <tr>
        <td style="padding:10px 12px; border-bottom:1px solid #e2e8f0; font-weight:600; color:#1e293b;">
          ${area.label}
          <div style="font-size:11px; font-weight:normal; color:#64748b;">${area.description}</div>
        </td>
        <td style="padding:10px 12px; border-bottom:1px solid #e2e8f0; text-align:center;">
          ${getScoreBadge(initScore)}
        </td>
        <td style="padding:10px 12px; border-bottom:1px solid #e2e8f0; text-align:center;">
          ${getScoreBadge(finScore)}
        </td>
      </tr>
    `;
  }).join('');

  const goalsList = [
    ...(initialEval?.recommendedGoals || []),
    ...(finalEval?.recommendedGoals || [])
  ];
  const uniqueGoals = Array.from(new Set(goalsList));

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Informe de Taller de Psicomotricidad - ${participant.firstName} ${participant.lastName}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 32px;
      line-height: 1.5;
    }
    .header {
      border-bottom: 3px solid #0284c7;
      padding-bottom: 16px;
      margin-bottom: 24px;
    }
    .brand-title {
      font-size: 22px;
      font-weight: 900;
      color: #0369a1;
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .brand-sub {
      font-size: 13px;
      color: #64748b;
      margin-top: 4px;
    }
    .badge-report {
      display: inline-block;
      background: #e0f2fe;
      color: #0369a1;
      padding: 4px 12px;
      border-radius: 9999px;
      font-weight: 700;
      font-size: 11px;
      text-transform: uppercase;
      margin-top: 8px;
    }
    .grid-info {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 24px;
    }
    .info-item {
      font-size: 13px;
    }
    .info-label {
      font-weight: 700;
      color: #475569;
      font-size: 11px;
      text-transform: uppercase;
    }
    .info-val {
      color: #0f172a;
      font-weight: 600;
      margin-top: 2px;
    }
    h2 {
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
      border-left: 4px solid #0284c7;
      padding-left: 10px;
      margin-top: 24px;
      margin-bottom: 12px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 20px;
      font-size: 13px;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      padding: 10px 12px;
      font-weight: 700;
      text-align: left;
      border-bottom: 2px solid #cbd5e1;
    }
    .card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 16px;
    }
    .footer {
      margin-top: 40px;
      border-top: 1px solid #e2e8f0;
      padding-top: 16px;
      text-align: center;
      font-size: 11px;
      color: #64748b;
    }
    @media print {
      body { padding: 16px; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>

  <div class="header">
    <div style="display:flex; justify-content:space-between; align-items:flex-start;">
      <div>
        <h1 class="brand-title">Kinesfera Copiapó · Centro Kinésico Infantil</h1>
        <div class="brand-sub">Desarrollo Psicomotor · Juego con Sentido · Atención Pediátrica</div>
        <div class="badge-report">Informe del Taller de Psicomotricidad</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:12px; color:#64748b;">Fecha de emisión</div>
        <div style="font-size:13px; font-weight:700; color:#0f172a;">${formatDateDMY(new Date().toISOString())}</div>
      </div>
    </div>
  </div>

  <div class="grid-info">
    <div class="info-item">
      <div class="info-label">Participante</div>
      <div class="info-val" style="font-size:15px; color:#0369a1;">${participant.firstName} ${participant.lastName}</div>
    </div>
    <div class="info-item">
      <div class="info-label">Grupo / Taller</div>
      <div class="info-val">${group.name} (${group.ageRangeLabel})</div>
    </div>
    <div class="info-item">
      <div class="info-label">Fecha de Nacimiento</div>
      <div class="info-val">${formatDateDMY(participant.birthDate)}</div>
    </div>
    <div class="info-item">
      <div class="info-label">Apoderado / Contacto</div>
      <div class="info-val">${participant.caregiverName} · ${participant.caregiverPhone}</div>
    </div>
    <div class="info-item">
      <div class="info-label">Profesional a Cargo</div>
      <div class="info-val">${group.leadProfessional || 'Klgo. Profesional Tratante'}</div>
    </div>
    <div class="info-item">
      <div class="info-label">Asistencia al Taller</div>
      <div class="info-val" style="color:#0284c7;">${attendanceRate}% (${presentCount} de ${participantSessions.length} sesiones)</div>
    </div>
  </div>

  <h2>1. Resumen y Evolución por Áreas Psicomotrices</h2>
  <p style="font-size:12px; color:#475569; margin-top:-4px; margin-bottom:12px;">
    Escala de evaluación pedagógica y psicomotriz simple (1 a 4) orientada a valorar la autonomía, la iniciativa motriz y la interacción con pares y objetos.
  </p>

  <table>
    <thead>
      <tr>
        <th style="width:50%;">Área del Desarrollo Psicomotor</th>
        <th style="width:25%; text-align:center;">Evaluación Inicial</th>
        <th style="width:25%; text-align:center;">Evaluación Final</th>
      </tr>
    </thead>
    <tbody>
      ${areaRows}
    </tbody>
  </table>

  <h2>2. Objetivos y Logros Principales</h2>
  <div class="card" style="background:#f8fafc;">
    ${uniqueGoals.length > 0 ? `
      <ul style="margin:0; padding-left:20px; font-size:13px; color:#334155;">
        ${uniqueGoals.map(g => `<li style="margin-bottom:6px;"><strong>${g}</strong></li>`).join('')}
      </ul>
    ` : `
      <p style="font-size:13px; color:#64748b; margin:0;">
        Promover el despliegue motor espontáneo, el juego compartido y la regulación corporal en un espacio cuidado y estructurado.
      </p>
    `}
  </div>

  ${(initialEval?.generalObservations || finalEval?.generalObservations) ? `
    <h2>3. Observaciones del Profesional</h2>
    <div class="card">
      ${initialEval?.generalObservations ? `
        <div style="margin-bottom:12px;">
          <strong style="font-size:12px; color:#0369a1; text-transform:uppercase;">Ingreso al Taller (${formatDateDMY(initialEval.evaluationDate)}):</strong>
          <p style="margin:4px 0 0 0; font-size:13px; color:#334155;">${initialEval.generalObservations}</p>
        </div>
      ` : ''}
      ${finalEval?.generalObservations ? `
        <div>
          <strong style="font-size:12px; color:#16a34a; text-transform:uppercase;">Cierre del Ciclo (${formatDateDMY(finalEval.evaluationDate)}):</strong>
          <p style="margin:4px 0 0 0; font-size:13px; color:#334155;">${finalEval.generalObservations}</p>
        </div>
      ` : ''}
    </div>
  ` : ''}

  <h2>4. Recomendaciones para el Hogar</h2>
  <div class="card" style="border-left:4px solid #10b981;">
    <ul style="margin:0; padding-left:20px; font-size:13px; color:#334155;">
      <li style="margin-bottom:6px;">Continuar promoviendo espacios de juego motriz libre en parques, plazas o alfombra (trepar, saltar, reptar).</li>
      <li style="margin-bottom:6px;">Validar y acompañar la expresión de emociones a través del cuerpo y del juego simbólico.</li>
      <li style="margin-bottom:6px;">Fomentar la autonomía en rutinas cotidianas manteniendo consignas claras, cálidas y concisas.</li>
    </ul>
  </div>

  <div class="footer">
    Centro Kinésico Infantil Kinesfera Copiapó · Atención y Terapia Psicomotriz en Infancia y Adolescencia<br>
    Documento informativo confidencial para la familia y cuidadores.
  </div>

</body>
</html>
  `;
}

export function openPrintableParticipantReport(
  participant: PsychomotorParticipant,
  group: PsychomotorWorkshopGroup,
  initialEval?: PsychomotorParticipantEvaluation,
  finalEval?: PsychomotorParticipantEvaluation,
  sessions: PsychomotorWorkshopSession[] = []
): void {
  const html = generateParticipantReportHtml(participant, group, initialEval, finalEval, sessions);
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 600);
  }
}

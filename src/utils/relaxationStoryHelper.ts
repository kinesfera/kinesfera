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
  ProgressNote,
  PsychomotorWorkshopGroup,
  PsychomotorWorkshopSession,
  RelaxationStoryDuration,
  RelaxationStoryLanguageLevel,
  RelaxationStoryRecord,
  RelaxationStoryScope,
  User
} from '../types';
import { calculatePatientAge, formatDateDMY } from './ageHelper';
import { getCompanyBranding } from './brandingConfig';
import { extractIsoDateYMD, sanitizeFilenameSegment } from './docxExportHelper';
import { callAiEndpointWithResilience } from './aiRequestHelper';

export function sanitizeStoryText(text: string): string {
  return String(text || '')
    .replace(/óptima integración sensorio-?motriz/gi, 'óptimo desarrollo psicomotor')
    .replace(/integración sensorio-?motriz/gi, 'psicomotricidad')
    .replace(/integración sensorial/gi, 'psicomotricidad y regulación');
}

export function stripIdentifiersBeforeAI(
  rawText: string,
  sensitiveTokens: (string | undefined | null)[] = []
): string {
  let clean = sanitizeStoryText(rawText || '');
  clean = clean
    .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/g, '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '')
    .replace(/(\+?56\s?)?9\s?\d{4}\s?\d{4}\b/g, '')
    .replace(/\b(?:av\.?|avenida|calle|pasaje|pje\.?)\s+[A-Za-zÁÉÍÓÚáéíóúÑñ0-9#°.,\s]{2,45}\b/gi, '');

  sensitiveTokens
    .map(t => (t || '').trim())
    .filter(t => t.length >= 2)
    .forEach(token => {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      clean = clean.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '');
    });

  return clean.replace(/\s{2,}/g, ' ').trim();
}

export interface AnonymizedStoryPromptPayload {
  mode: RelaxationStoryScope;
  ageText: string;
  characterMode: 'ficticio' | 'primer_nombre';
  characterFirstName?: string;
  fictionalName: string;
  sessionActivity: string;
  representationEmotion: string;
  workedGoals: string[];
  performanceSummary: string;
  customTopic: string;
  duration: RelaxationStoryDuration;
  languageLevel: RelaxationStoryLanguageLevel;
  readAloudMode: boolean;
}

export function extractIndividualSessionContext(
  note: ProgressNote,
  patient?: User,
  options?: { stripFirstName?: boolean; extraSensitiveTokens?: (string | undefined | null)[] }
): {
  sessionActivity: string;
  representationEmotion: string;
  workedGoals: string[];
  performanceSummary: string;
} {
  const sensitive: (string | undefined | null)[] = [
    ...(options?.stripFirstName ? [patient?.firstName] : []),
    patient?.lastName,
    patient?.rut,
    patient?.diagnosis,
    patient?.medicalRecordNumber,
    patient?.emergencyContact?.name,
    patient?.emergencyContact?.phone,
    patient?.email,
    ...(options?.extraSensitiveTokens || [])
  ];

  const guided = note.guidedSession;
  if (note.mode === 'guiada_fases' && guided) {
    const playParts = [
      !guided.phase2Play.skipped ? guided.phase2Play.playAndMaterials : '',
      !guided.phase2Play.skipped && guided.phase2Play.modalities?.length
        ? `Modalidad: ${guided.phase2Play.modalities.join(', ')}`
        : '',
      !guided.phase2Play.skipped ? guided.phase2Play.observation : ''
    ].filter(Boolean);

    const repParts = [
      !guided.phase3Representation.skipped && guided.phase3Representation.representationTypes?.length
        ? `Representación: ${guided.phase3Representation.representationTypes.join(', ')}`
        : '',
      !guided.phase3Representation.skipped ? guided.phase3Representation.observation : '',
      !guided.phase2Play.skipped ? guided.phase2Play.emotionalRegulation : '',
      !guided.phase4Relaxation.skipped ? guided.phase4Relaxation.corporalEmotionalResponse : ''
    ].filter(Boolean);

    const perfParts = [
      !guided.phase2Play.skipped && guided.phase2Play.movementStatus
        ? `Movimiento: ${guided.phase2Play.movementStatus}`
        : '',
      !guided.phase2Play.skipped ? guided.phase2Play.movementDetails : '',
      !guided.phase2Play.skipped && guided.phase2Play.metSessionGoals
        ? `Respuesta a objetivos: ${guided.phase2Play.metSessionGoals}`
        : '',
      !guided.phase2Play.skipped ? guided.phase2Play.workedAndResponse : '',
      ...(note.areaOutcomes || []).map(a => `${a.area}: ${a.rating}`)
    ].filter(Boolean);

    return {
      sessionActivity: stripIdentifiersBeforeAI(playParts.join(' · ') || note.notes, sensitive),
      representationEmotion: stripIdentifiersBeforeAI(repParts.join(' · '), sensitive),
      workedGoals: (note.workedGoals || [])
        .map(g => stripIdentifiersBeforeAI(g, sensitive))
        .filter(Boolean),
      performanceSummary: stripIdentifiersBeforeAI(perfParts.join(' · '), sensitive)
    };
  }

  return {
    sessionActivity: stripIdentifiersBeforeAI(note.notes || '', sensitive),
    representationEmotion: stripIdentifiersBeforeAI(note.sessionObservations || '', sensitive),
    workedGoals: (note.workedGoals || [])
      .map(g => stripIdentifiersBeforeAI(g, sensitive))
      .filter(Boolean),
    performanceSummary: stripIdentifiersBeforeAI(
      (note.areaOutcomes || []).map(a => `${a.area}: ${a.rating}`).join(' · '),
      sensitive
    )
  };
}

export function extractGroupSessionContext(
  session: PsychomotorWorkshopSession,
  participantSensitiveNames: string[] = []
): {
  sessionActivity: string;
  representationEmotion: string;
  workedGoals: string[];
  performanceSummary: string;
} {
  // Never include individual child observations or names in group story generation
  const guided = session.guidedSession;
  if (session.mode === 'guiada_fases' && guided) {
    const playParts = [
      session.topicOrActivity,
      !guided.phase2Play.skipped ? guided.phase2Play.playAndMaterials : '',
      !guided.phase2Play.skipped ? guided.phase2Play.observation : ''
    ].filter(Boolean);

    const repParts = [
      !guided.phase3Representation.skipped && guided.phase3Representation.representationTypes?.length
        ? `Representación grupal: ${guided.phase3Representation.representationTypes.join(', ')}`
        : '',
      !guided.phase3Representation.skipped ? guided.phase3Representation.observation : '',
      !guided.phase2Play.skipped ? guided.phase2Play.emotionalRegulation : ''
    ].filter(Boolean);

    const perfParts = [
      !guided.phase2Play.skipped && guided.phase2Play.socialRelation
        ? `Juego compartido: ${guided.phase2Play.socialRelation}`
        : '',
      !guided.phase4Relaxation.skipped ? guided.phase4Relaxation.corporalEmotionalResponse : ''
    ].filter(Boolean);

    return {
      sessionActivity: stripIdentifiersBeforeAI(playParts.join(' · '), participantSensitiveNames),
      representationEmotion: stripIdentifiersBeforeAI(repParts.join(' · '), participantSensitiveNames),
      workedGoals: (session.workedGoals || [])
        .map(g => stripIdentifiersBeforeAI(g, participantSensitiveNames))
        .filter(Boolean),
      performanceSummary: stripIdentifiersBeforeAI(perfParts.join(' · '), participantSensitiveNames)
    };
  }

  return {
    sessionActivity: stripIdentifiersBeforeAI(
      [session.topicOrActivity, session.generalNotes].filter(Boolean).join(' · '),
      participantSensitiveNames
    ),
    representationEmotion: '',
    workedGoals: (session.workedGoals || [])
      .map(g => stripIdentifiersBeforeAI(g, participantSensitiveNames))
      .filter(Boolean),
    performanceSummary: 'Experiencia grupal cooperativa'
  };
}

export function prepareAnonymizedStoryPayload(params: {
  mode: RelaxationStoryScope;
  patient?: User;
  group?: PsychomotorWorkshopGroup;
  selectedNote?: ProgressNote;
  selectedWorkshopSession?: PsychomotorWorkshopSession;
  participantSensitiveNames?: string[];
  characterMode: 'ficticio' | 'primer_nombre';
  fictionalName: string;
  customTopic: string;
  duration: RelaxationStoryDuration;
  languageLevel: RelaxationStoryLanguageLevel;
  readAloudMode: boolean;
}): AnonymizedStoryPromptPayload {
  const ageText =
    params.mode === 'individual'
      ? params.patient?.birthDate
        ? calculatePatientAge(params.patient.birthDate).ageText
        : '4 a 6 años'
      : params.group?.ageRangeLabel || '3 a 6 años';

  const context =
    params.mode === 'individual' && params.selectedNote
      ? extractIndividualSessionContext(params.selectedNote, params.patient, {
          stripFirstName: params.characterMode === 'ficticio'
        })
      : params.mode === 'grupal' && params.selectedWorkshopSession
      ? extractGroupSessionContext(params.selectedWorkshopSession, params.participantSensitiveNames || [])
      : {
          sessionActivity: '',
          representationEmotion: '',
          workedGoals: [],
          performanceSummary: ''
        };

  const firstNameToken =
    params.mode === 'individual' && params.characterMode === 'primer_nombre' && params.patient?.firstName
      ? params.patient.firstName.trim().split(/\s+/)[0]
      : undefined;

  return {
    mode: params.mode,
    ageText,
    characterMode: params.mode === 'grupal' ? 'ficticio' : params.characterMode,
    characterFirstName: firstNameToken,
    fictionalName: (params.fictionalName || 'Lumi').trim(),
    sessionActivity: context.sessionActivity,
    representationEmotion: context.representationEmotion,
    workedGoals: context.workedGoals,
    performanceSummary: context.performanceSummary,
    customTopic: stripIdentifiersBeforeAI(params.customTopic, [
      ...(params.characterMode === 'ficticio' ? [params.patient?.firstName] : []),
      params.patient?.lastName,
      params.patient?.rut,
      params.patient?.diagnosis,
      params.patient?.emergencyContact?.name,
      params.patient?.emergencyContact?.phone,
      params.patient?.email
    ]),
    duration: params.duration,
    languageLevel: params.languageLevel,
    readAloudMode: params.readAloudMode
  };
}

/**
 * Plantilla de cuento calmado SIN IA (300 a 500 palabras).
 * Construida a partir de la nota de la sesión anterior (juego, materiales, emociones y objetivo).
 * Siempre editable por el profesional y libre de términos restringidos.
 */
export function buildFallbackRelaxationStory(
  payload: AnonymizedStoryPromptPayload
): {
  title: string;
  storyText: string;
  wordCount: number;
  readingMinutes: number;
  breathingClosingCue: string;
} {
  const pause = payload.readAloudMode ? ' ...' : '';
  const isGroup = payload.mode === 'grupal';
  const protagonist = isGroup
    ? 'un grupo de pequeños exploradores'
    : payload.characterMode === 'primer_nombre' && payload.characterFirstName
    ? payload.characterFirstName.trim()
    : (payload.fictionalName || 'Lumi').trim();

  const rawActivity = sanitizeStoryText(
    payload.sessionActivity || payload.customTopic || 'un recorrido suave entre cojines blandos, telas suaves y pelotas tibias'
  )
    .replace(/Modalidad:\s*/gi, '')
    .trim();
  const shortActivity = rawActivity.length > 120 ? `${rawActivity.slice(0, 117).trim()}...` : rawActivity;

  const rawEmotion = sanitizeStoryText(payload.representationEmotion || 'calma, curiosidad y ganas de descansar').trim();
  const shortEmotion = rawEmotion.length > 90 ? `${rawEmotion.slice(0, 87).trim()}...` : rawEmotion;

  const goalHint = payload.workedGoals?.[0]
    ? sanitizeStoryText(payload.workedGoals[0]).toLowerCase()
    : 'escuchar cada paso con tranquilidad y confianza';
  const shortGoal = goalHint.length > 95 ? `${goalHint.slice(0, 92).trim()}...` : goalHint;

  const title = isGroup
    ? 'El jardín tranquilo donde todos respiran juntos'
    : `La tarde serena de ${protagonist}`;

  const intro = isGroup
    ? `En una sala tibia, tranquila y silenciosa, ${protagonist} se fueron acomodando poco a poco en un círculo muy sereno.${pause} Afuera, la luz de la tarde bajaba despacito, pintando las nubes del cielo con colores suaves, claros y dorados.${pause} Cada niño y cada niña eligió un lugar cómodo sobre su cojín favorito, sintiendo desde el primer momento cómo el suelo firme sostenía su espalda, sus piernas y sus pies con mucho cuidado y abrigo.`
    : `En una tarde muy tranquila, serena y llena de paz, ${protagonist} encontró un rincón tibio iluminado por una luz suave y dorada.${pause} El suelo firme estaba preparado para sostener con cariño cada parte de su cuerpo cansado después de jugar.${pause} No había ninguna prisa en el lugar, ni ruidos fuertes que apuraran el reloj, solamente un espacio amplio, seguro y amable para sentir el propio cuerpo y descansar.`;

  const body1 = isGroup
    ? `Durante el viaje imaginario de hoy recordaron cómo disfrutaron juntos de ${shortActivity}.${pause} Paso a paso, todos escucharon la señal suave del viento entre los árboles y compartieron el camino con calma, cuidado y respeto.${pause} A veces caminaban lento sobre el pasto blando, a veces se detenían un instante a observar el cielo, y siempre se acompañaban con miradas tranquilas y sonrisas suaves que llenaban la sala de confianza.`
    : `En su paseo imaginario, ${protagonist} recordó con alegría lo bien que jugó con ${shortActivity}.${pause} Con mucha calma y sin apuro, fue descubriendo cada textura, cada movimiento suave y cada pausa agradable del camino.${pause} Cuando el viento tibio soplaba una señal tranquila, ${protagonist} se detenía a escuchar, observaba lo que tenía alrededor y volvía a avanzar con pasos firmes, seguros y serenos.`;

  const body2 = isGroup
    ? `En ese bosque tibio y silencioso florecieron sensaciones lindas de ${shortEmotion}.${pause} Las hojas verdes de los árboles se mecían lento, lento, lento, acompañando el ritmo de cada pequeño explorador.${pause} Juntos descubrieron lo hermoso que es ${shortGoal}, sin correr, cuidando con ternura el turno de cada amigo y notando cómo el cuerpo se siente más tranquilo cuando todos respiran al mismo ritmo pausado.`
    : `Poco a poco, su corazón fue sintiendo ${shortEmotion}.${pause} Una brisa tibia y amable pasaba como una manta liviana sobre sus hombros, su pecho y sus manos abiertas.${pause} Así, paso a paso y con mucha dulzura, recordó que también puede ${shortGoal}, siempre a su propio ritmo, sin apuro, escuchando las señales suaves de su cuerpo y confiando en todo lo que logra día a día.`;

  const sensoryCalm = isGroup
    ? `Ahora el bosque entero se prepara lentamente para descansar.${pause} La luz baja un poquito más, como una nube suave que cubre el sol con ternura.${pause} Cada pequeño explorador suelta sus dedos y sus manos, deja caer los hombros pesados y permite que sus piernas descansen como nubes tibias sobre la colchoneta.${pause} Nadie necesita hacer ruido ni moverse rápido; todos escuchan solamente el sonido tranquilo y parejo de la respiración compartida en la sala.${pause} Suave, muy suave, el cuerpo entero se vuelve tibio, quieto y liviano.`
    : `Ahora el rincón entero se prepara lentamente para descansar.${pause} La luz baja un poquito más, como una nube suave que cubre la tarde con ternura.${pause} ${protagonist} suelta sus dedos y sus manos, deja caer los hombros hacia la tierra y siente sus piernas tibias, quietas y pesadas sobre la colchoneta.${pause} Su pecho sube y baja como una ola tranquila en la orilla del mar.${pause} Sube despacio, baja despacio, una y otra vez, llenando todo su cuerpo de silencio, calor y descanso.`;

  const closing = isGroup
    ? `Inspiramos suave por la nariz, como oliendo una flor tibia del jardín...${pause} y soltamos el aire muy despacito por la boca, como soplando una pluma blanca que flota en el aire.${pause} Lo repetimos una vez más: entra aire limpio y tranquilo... sale lento todo el cansancio del día.${pause} En este círculo tibio y sereno, todos descansan en calma, seguros, acompañados y contentos.`
    : `Inhala suave por la nariz, como oliendo una flor tibia del jardín...${pause} y exhala muy despacito por la boca, como soplando una pluma blanca que flota en el aire.${pause} Lo repetimos una vez más: entra aire limpio y tranquilo... sale lento todo el cansancio del día.${pause} ${protagonist} descansa en calma, seguro, abrigado y feliz.`;

  const extraMedium =
    payload.duration === 'medio'
      ? `\n\nEscucha por un momento el silencio amable de la sala.${pause} Siente cómo los pies descansan sin fuerza, cómo las rodillas se sueltan, cómo la espalda se apoya completa sobre el suelo tibio y cómo la frente y los párpados se suavizan por completo.${pause} Una última ola de aire fresco recorre despacito la nariz, el pecho y la pancita, trayendo calma a cada pensamiento.${pause} Entra aire suave... sale aire lento... todo el cuerpo está tranquilo, descansado y en paz.`
      : '';

  const storyText = sanitizeStoryText([intro, body1, body2, sensoryCalm, closing].join('\n\n') + extraMedium);
  const wordCount = countStoryWords(storyText);
  const breathingClosingCue = isGroup
    ? 'Inhalamos suave en grupo como una flor tibia... exhalamos lento como una pluma blanca.'
    : 'Inhala suave por la nariz como una flor tibia... exhala lento sintiendo tu cuerpo en la colchoneta.';

  return {
    title,
    storyText,
    wordCount,
    readingMinutes: Math.max(3, Math.round(wordCount / 100)),
    breathingClosingCue
  };
}

export async function generateRelaxationStoryWithAI(
  payload: AnonymizedStoryPromptPayload,
  options?: { onStatusChange?: (statusMessage: string) => void }
): Promise<{
  title: string;
  storyText: string;
  wordCount: number;
  readingMinutes: number;
  breathingClosingCue: string;
}> {
  const data = await callAiEndpointWithResilience<{
    title?: string;
    storyText?: string;
    wordCount?: number;
    readingMinutes?: number;
    breathingClosingCue?: string;
  }>({
    url: '/api/stories/generate',
    body: payload,
    onStatusChange: options?.onStatusChange
  });

  return {
    title: sanitizeStoryText(data.title || 'Cuento de calma'),
    storyText: sanitizeStoryText(data.storyText || ''),
    wordCount: Number(data.wordCount || 0),
    readingMinutes: Number(data.readingMinutes || 3),
    breathingClosingCue: sanitizeStoryText(data.breathingClosingCue || '')
  };
}

export function countStoryWords(text: string): number {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export async function downloadRelaxationStoryDocx(
  story: RelaxationStoryRecord,
  options?: { largeFont?: boolean }
): Promise<void> {
  const largeFont = Boolean(options?.largeFont);
  const branding = getCompanyBranding();
  const bodySizeHalfPt = largeFont ? 36 : 24; // 18 pt vs 12 pt
  const titleSizeHalfPt = largeFont ? 44 : 32; // 22 pt vs 16 pt
  const lineSpacing = largeFont ? 380 : 300;

  const paragraphs = sanitizeStoryText(story.storyText)
    .split(/\n{2,}|\r?\n/)
    .map(p => p.trim())
    .filter(Boolean);

  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: `${branding.companyName} · Cuento para Fase 4 (Relajación)`,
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
          text: sanitizeStoryText(story.title),
          size: titleSizeHalfPt,
          bold: true,
          color: '0F172A',
          font: 'Calibri'
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 280 },
      children: [
        new TextRun({
          text: `Fecha: ${formatDateDMY(story.createdDate)} · Destinatario: ${story.targetLabel} · Edad ref.: ${story.ageReferenceText} · ${story.wordCount} palabras`,
          size: 19,
          color: '64748B',
          font: 'Calibri'
        })
      ]
    }),
    ...paragraphs.map(
      para =>
        new Paragraph({
          spacing: { after: largeFont ? 240 : 180, line: lineSpacing },
          children: [
            new TextRun({
              text: para,
              size: bodySizeHalfPt,
              color: '1E293B',
              font: 'Calibri'
            })
          ]
        })
    )
  ];

  if (story.breathingClosingCue) {
    children.push(
      new Paragraph({
        spacing: { before: 240, after: 160, line: lineSpacing },
        children: [
          new TextRun({
            text: `Cierre de respiración: ${sanitizeStoryText(story.breathingClosingCue)}`,
            size: bodySizeHalfPt,
            italics: true,
            bold: true,
            color: '0E7490',
            font: 'Calibri'
          })
        ]
      })
    );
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
                    text: `${branding.companyName} · Fase de Relajación`,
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
  const suffix = largeFont ? '_LetraGrande' : '';
  const datePart = extractIsoDateYMD(story.createdDate);
  link.href = url;
  link.download = `Cuento_Relajacion_${sanitizeFilenameSegment(story.targetLabel)}_${datePart}${suffix}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function printRelaxationStory(
  story: RelaxationStoryRecord,
  options?: { largeFont?: boolean }
): void {
  const largeFont = Boolean(options?.largeFont);
  const branding = getCompanyBranding();
  const paragraphs = sanitizeStoryText(story.storyText)
    .split(/\n{2,}|\r?\n/)
    .map(p => p.trim())
    .filter(Boolean);

  const escapeHtml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(story.title)}</title>
<style>
  @page { size: letter; margin: 2.2cm; }
  body {
    font-family: Georgia, 'Times New Roman', serif;
    color: #0f172a;
    line-height: ${largeFont ? '1.85' : '1.6'};
    font-size: ${largeFont ? '20pt' : '12.5pt'};
    max-width: 720px;
    margin: 0 auto;
    padding: 16px;
  }
  .meta {
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 10pt;
    color: #475569;
    border-bottom: 1px solid #cbd5e1;
    padding-bottom: 10px;
    margin-bottom: 22px;
  }
  h1 {
    font-family: system-ui, -apple-system, sans-serif;
    font-size: ${largeFont ? '26pt' : '18pt'};
    color: #0e7490;
    margin: 0 0 8px 0;
  }
  p { margin: 0 0 ${largeFont ? '20px' : '14px'} 0; }
  .cue {
    margin-top: 24px;
    padding: 14px 18px;
    background: #ecfeff;
    border-left: 4px solid #0891b2;
    font-style: italic;
    font-size: ${largeFont ? '18pt' : '12pt'};
  }
  .pause {
    font-family: system-ui, sans-serif;
    font-size: 0.78em;
    color: #0e7490;
    font-weight: bold;
    background: #cffafe;
    padding: 1px 6px;
    border-radius: 4px;
  }
</style>
</head>
<body>
  <div class="meta">
    <strong>${escapeHtml(branding.companyName)}</strong> · Cuento para Fase 4 (Relajación) ·
    Fecha: ${escapeHtml(formatDateDMY(story.createdDate))} ·
    ${escapeHtml(story.targetLabel)} (${escapeHtml(story.ageReferenceText)}) · ${story.wordCount} palabras
    ${largeFont ? ' · <strong>Modo Letra Grande</strong>' : ''}
  </div>
  <h1>${escapeHtml(story.title)}</h1>
  ${paragraphs
    .map(p => {
      const highlighted = escapeHtml(p).replace(
        /\[(pausa suave|bajar el ritmo|respiración profunda)\]/gi,
        '<span class="pause">[$1]</span>'
      );
      return `<p>${highlighted}</p>`;
    })
    .join('\n')}
  ${
    story.breathingClosingCue
      ? `<div class="cue"><strong>Cierre de respiración:</strong> ${escapeHtml(story.breathingClosingCue)}</div>`
      : ''
  }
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

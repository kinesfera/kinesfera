import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import {
  AI_GENERIC_ERROR_USER_MESSAGE,
  AI_MISSING_KEY_USER_MESSAGE,
  classifyAiError,
  generateContentWithRetryAndFallback,
  ResilientAiError,
  sanitizeTechnicalMessage
} from './aiHelper.js';

export type NodeApiRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
};

export type NodeApiResponse = ServerResponse & {
  status?: (code: number) => NodeApiResponse;
  json?: (data: unknown) => void;
  flushHeaders?: () => void;
};

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

function sendJson(res: NodeApiResponse, statusCode: number, data: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(data));
}

function getHeaderValue(req: NodeApiRequest, name: string): string {
  const raw = req.headers?.[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] || '';
  return typeof raw === 'string' ? raw : '';
}

function isSameOriginAllowed(req: NodeApiRequest): boolean {
  const origin = getHeaderValue(req, 'origin').trim();
  if (!origin) return true;
  const forwardedHost = getHeaderValue(req, 'x-forwarded-host').split(',')[0]?.trim();
  const host = (forwardedHost || getHeaderValue(req, 'host')).trim();
  if (!host) return true;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

async function readJsonBody(
  req: NodeApiRequest
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; statusCode: number; error: string }> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return { ok: true, data: req.body as Record<string, unknown> };
    }
    const rawStr = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : typeof req.body === 'string'
      ? req.body
      : null;
    if (rawStr !== null) {
      if (!rawStr.trim()) return { ok: true, data: {} };
      try {
        const parsed = JSON.parse(rawStr);
        return {
          ok: true,
          data: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
        };
      } catch {
        return { ok: false, statusCode: 400, error: 'El cuerpo JSON enviado no es válido.' };
      }
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (
      result:
        | { ok: true; data: Record<string, unknown> }
        | { ok: false; statusCode: number; error: string }
    ) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    req.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        req.destroy();
        finish({ ok: false, statusCode: 413, error: 'La solicitud excede el tamaño máximo permitido (2 MB).' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        finish({ ok: true, data: {} });
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        finish({
          ok: true,
          data: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
        });
      } catch {
        finish({ ok: false, statusCode: 400, error: 'El cuerpo JSON enviado no es válido.' });
      }
    });

    req.on('error', () => {
      finish({ ok: false, statusCode: 400, error: 'No se pudo leer el cuerpo de la solicitud.' });
    });
  });
}

function initSseOrJsonResponder(req: NodeApiRequest, res: NodeApiResponse) {
  const wantsSse = getHeaderValue(req, 'accept').includes('text/event-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (wantsSse) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
  }

  return {
    sendStatus(message: string) {
      if (wantsSse && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'status', message })}\n\n`);
      }
    },
    sendResult(data: unknown) {
      if (wantsSse) {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: 'result', data })}\n\n`);
          res.end();
        }
      } else {
        sendJson(res, 200, data);
      }
    },
    sendError(statusCode: number, payload: { error: string; userMessage: string; code: string }) {
      const safePayload = {
        ...payload,
        error: sanitizeTechnicalMessage(payload.error)
      };
      if (wantsSse) {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: 'error', statusCode, ...safePayload })}\n\n`);
          res.end();
        }
      } else {
        sendJson(res, statusCode, safePayload);
      }
    }
  };
}

export function sanitizeBannedSensoryTerms(text: string): string {
  return String(text || '')
    .replace(/óptima integración sensorio-?motriz/gi, 'óptimo desarrollo psicomotor')
    .replace(/integración sensorio-?motriz/gi, 'psicomotricidad')
    .replace(/integración sensorial/gi, 'psicomotricidad y regulación');
}

export function stripPiiFromString(input: string): string {
  return sanitizeBannedSensoryTerms(
    String(input || '')
      .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/g, '[ID]')
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[correo]')
      .replace(/(\+?56\s?)?9\s?\d{4}\s?\d{4}\b/g, '[teléfono]')
  ).trim();
}

function extractJsonPayload(rawText: string): unknown {
  const trimmed = (rawText || '').trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('La respuesta de IA no tuvo formato JSON válido.');
  }
}

function sanitizeJsonStringsDeep<T>(val: T): T {
  if (typeof val === 'string') {
    return sanitizeBannedSensoryTerms(val) as unknown as T;
  }
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeJsonStringsDeep(item)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = sanitizeJsonStringsDeep(v);
    }
    return out as T;
  }
  return val;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(AI_MISSING_KEY_USER_MESSAGE) as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 500;
    err.code = 'MISSING_API_KEY';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 35000
    }
  });
}

// ===========================================================================
// GET /api/health
// ===========================================================================
export async function handleHealth(req: NodeApiRequest, res: NodeApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendJson(res, 405, {
      error: `Método ${method} no permitido. Usa GET.`,
      code: 'METHOD_NOT_ALLOWED'
    });
    return;
  }

  if (method === 'HEAD') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end();
    return;
  }

  sendJson(res, 200, {
    ok: true,
    hasGeminiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server'
  });
}

// ===========================================================================
// POST /api/stories/generate — Generador de Cuentos de Relajación (Fase 4)
// Recibe solo parámetros anonimizados (sin RUT, apellidos, diagnósticos ni dirección)
// ===========================================================================
export async function handleGenerateStory(req: NodeApiRequest, res: NodeApiResponse): Promise<void> {
  const method = (req.method || '').toUpperCase();
  if (method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, {
      error: `Método ${method || 'desconocido'} no permitido. Usa POST.`,
      code: 'METHOD_NOT_ALLOWED'
    });
    return;
  }

  if (!isSameOriginAllowed(req)) {
    sendJson(res, 403, {
      error: 'Origen no permitido para esta función de IA.',
      code: 'FORBIDDEN_ORIGIN'
    });
    return;
  }

  const parsedBody = await readJsonBody(req);
  if (parsedBody.ok === false) {
    sendJson(res, parsedBody.statusCode, { error: parsedBody.error, code: 'INVALID_BODY' });
    return;
  }

  const body = parsedBody.data;
  const mode = body.mode === 'grupal' ? 'grupal' : 'individual';
  const duration = body.duration === 'corto' ? 'corto' : 'medio';
  const languageLevel = ['inicial', 'simple', 'expresivo'].includes(String(body.languageLevel || ''))
    ? String(body.languageLevel)
    : 'simple';
  const readAloudMode = Boolean(body.readAloudMode);
  const characterMode = body.characterMode === 'primer_nombre' ? 'primer_nombre' : 'ficticio';

  const safeFirstName =
    mode === 'individual' && characterMode === 'primer_nombre'
      ? stripPiiFromString(String(body.characterFirstName || ''))
          .split(/\s+/)[0]
          .replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ-]/g, '')
          .slice(0, 24)
      : '';

  const safeFictionalName =
    stripPiiFromString(String(body.fictionalName || 'Lumi')).slice(0, 32) || 'Lumi';
  const protagonistDesc =
    mode === 'grupal'
      ? 'Un grupo de amiguitos tranquilos (ej. pequeños exploradores del bosque o animalitos amigos) sin señalar ni individualizar dificultades de nadie'
      : characterMode === 'primer_nombre' && safeFirstName
      ? `Protagonista llamado "${safeFirstName}" (solo primer nombre, sin apellido ni datos personales)`
      : `Personaje ficticio llamado "${safeFictionalName}"`;

  const ageText = stripPiiFromString(String(body.ageText || '4 años')).slice(0, 60);
  const sessionActivity = stripPiiFromString(String(body.sessionActivity || '')).slice(0, 500);
  const representationEmotion = stripPiiFromString(String(body.representationEmotion || '')).slice(0, 400);
  const performanceSummary = stripPiiFromString(String(body.performanceSummary || '')).slice(0, 400);
  const customTopic = stripPiiFromString(String(body.customTopic || '')).slice(0, 300);
  const workedGoals = Array.isArray(body.workedGoals)
    ? body.workedGoals
        .map((g: unknown) => stripPiiFromString(String(g || '')).slice(0, 140))
        .filter(Boolean)
        .slice(0, 4)
    : [];

  if (!sessionActivity && !customTopic && workedGoals.length === 0) {
    sendJson(res, 400, {
      error: 'Debes indicar una nota de sesión anterior o escribir un tema para generar el cuento.',
      code: 'VALIDATION_ERROR'
    });
    return;
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err: unknown) {
    const errObj = err as Error & { statusCode?: number; code?: string };
    sendJson(res, errObj.statusCode || 500, {
      error: errObj.message || AI_MISSING_KEY_USER_MESSAGE,
      userMessage: AI_MISSING_KEY_USER_MESSAGE,
      code: errObj.code || 'MISSING_API_KEY'
    });
    return;
  }

  const responder = initSseOrJsonResponder(req, res);
  try {
    const targetWords = duration === 'corto' ? 'entre 300 y 360 palabras' : 'entre 410 y 490 palabras';
    const languageDesc =
      languageLevel === 'inicial'
        ? 'frases muy cortas, concretas, musicales y fáciles para niños pequeños'
        : languageLevel === 'expresivo'
        ? 'vocabulario cálido y rico en imágenes tranquilas manteniendo total claridad'
        : 'lenguaje simple, cercano y cotidiano para niños';

    const readAloudRules = readAloudMode
      ? 'Incluye marcas suaves para lectura en voz alta entre corchetes como [pausa suave], [bajar el ritmo] y [respiración profunda] en momentos clave para guiar al kinesiólogo.'
      : 'Redacción fluida en párrafos tranquilos sin etiquetas entre corchetes.';

    const prompt = `Eres un kinesiólogo pediátrico especialista en psicomotricidad infantil redactando un cuento breve para la FASE 4 (RELAJACIÓN) al cierre de la sesión.

REGLAS ESTRICTAS:
1. Idioma: español neutro/cercano.
2. Extensión obligatoria: ${targetWords} (NUNCA menos de 300 ni más de 500 palabras en storyText).
3. Edad destinataria: ${ageText}. Nivel de lenguaje: ${languageDesc}.
4. Modalidad: ${mode === 'grupal' ? 'SESIÓN GRUPAL (aventura compartida cooperativa, NUNCA destacar a ningún niño por dificultades ni mencionar diferencias negativas)' : 'SESIÓN INDIVIDUAL'}.
5. Protagonista: ${protagonistDesc}.
6. Tono y estructura: ritmo lento, frases apacibles, repeticiones suaves y reconfortantes, imágenes sensoriales tranquilas (brisa tibia, hojas suaves, nubes lentas, luz dorada), sin miedo, sin peligro, sin violencia, sin regaños ni mensajes negativos.
7. Prohibición clínica absoluta: NO menciones diagnósticos médicos, dificultades motoras ni trastornos. NUNCA uses los términos "integración sensorial" ni "integración sensorio-motriz".
8. Contenido real de la sesión anterior (usa solo esto como inspiración sutil, no inventes hechos clínicos):
   - Juego/materiales realizados: ${sessionActivity || 'No especificado'}
   - Representación/emoción observada: ${representationEmotion || 'No especificado'}
   - Objetivos trabajados: ${workedGoals.length > 0 ? workedGoals.join('; ') : 'Calma corporal y atención'}
   - Desempeño general (anonimizado): ${performanceSummary || 'Participación en juego psicomotor'}
   - Tema manual seleccionado: ${customTopic || 'Ninguno'}
9. Cierre obligatorio: los últimos dos párrafos deben invitar suavemente a soltar el cuerpo sobre la colchoneta, sentir la respiración lenta y quedarse en calma.
10. ${readAloudRules}

Devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta:
{
  "title": "Título breve y tierno del cuento",
  "storyText": "Texto completo del cuento entre 300 y 500 palabras separado por párrafos con \\n\\n",
  "breathingClosingCue": "Frase corta de respiración final de 1 o 2 líneas para guiar los últimos 30 segundos"
}`;

    const { result: interaction, modelUsed } = await generateContentWithRetryAndFallback({
      operationLabel: 'stories',
      invokeModel: (model) =>
        ai.interactions.create({
          model,
          input: prompt,
          store: false,
          generation_config: {
            thinking_level: model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low'
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json'
          }
        }),
      onRetry: (info) => responder.sendStatus(info.message),
      onFallback: (info) => responder.sendStatus(info.message)
    });

    const rawText = interaction.output_text || '';
    const parsed = sanitizeJsonStringsDeep(extractJsonPayload(rawText)) as {
      title?: string;
      storyText?: string;
      breathingClosingCue?: string;
    };

    const storyText = (parsed.storyText || '').trim();
    if (!storyText) {
      console.error('[IA:stories] Respuesta vacía tras modelo:', modelUsed);
      responder.sendError(502, {
        error: 'La IA devolvió un cuento vacío.',
        userMessage: 'El servicio de IA devolvió una respuesta vacía.',
        code: 'STORY_EMPTY'
      });
      return;
    }

    const words = storyText.split(/\s+/).filter(Boolean).length;

    responder.sendResult({
      title: (parsed.title || 'El descanso tranquilo').trim(),
      storyText,
      wordCount: words,
      readingMinutes: Math.max(3, Math.min(5, Math.round(words / 100))),
      breathingClosingCue: (
        parsed.breathingClosingCue || 'Inhala lento como una nube tibia... y suelta el aire despacito.'
      ).trim(),
      modelUsed
    });
  } catch (error: unknown) {
    if (error instanceof ResilientAiError) {
      console.error('Error final /api/stories/generate:', error.message);
      responder.sendError(error.statusCode, {
        error: error.message,
        userMessage: error.userMessage,
        code: error.code
      });
      return;
    }
    const classified = classifyAiError(error);
    console.error('Error /api/stories/generate:', error);
    responder.sendError(classified.statusCode || 500, {
      error: classified.rawMessage || 'Error generando cuento con IA.',
      userMessage: classified.userMessage || AI_GENERIC_ERROR_USER_MESSAGE,
      code: classified.code || 'STORY_GEN_ERROR'
    });
  }
}

// ===========================================================================
// POST /api/marketing/monthly-plan — Planificación Mensual Automática (con Google Search)
// Combina datos propios anonimizados + búsqueda web en vivo + documentos Biblioteca (negocio)
// ===========================================================================
export async function handleGenerateMonthlyPlan(
  req: NodeApiRequest,
  res: NodeApiResponse
): Promise<void> {
  const method = (req.method || '').toUpperCase();
  if (method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, {
      error: `Método ${method || 'desconocido'} no permitido. Usa POST.`,
      code: 'METHOD_NOT_ALLOWED'
    });
    return;
  }

  if (!isSameOriginAllowed(req)) {
    sendJson(res, 403, {
      error: 'Origen no permitido para esta función de IA.',
      code: 'FORBIDDEN_ORIGIN'
    });
    return;
  }

  const parsedBody = await readJsonBody(req);
  if (parsedBody.ok === false) {
    sendJson(res, parsedBody.statusCode, { error: parsedBody.error, code: 'INVALID_BODY' });
    return;
  }

  const body = parsedBody.data;
  const targetMonth = String(body.targetMonth || '').trim();
  if (!/^\d{4}-\d{2}$/.test(targetMonth)) {
    sendJson(res, 400, {
      error: 'targetMonth inválido. Debe tener formato YYYY-MM.',
      code: 'VALIDATION_ERROR'
    });
    return;
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err: unknown) {
    const errObj = err as Error & { statusCode?: number; code?: string };
    sendJson(res, errObj.statusCode || 500, {
      error: errObj.message || AI_MISSING_KEY_USER_MESSAGE,
      userMessage: AI_MISSING_KEY_USER_MESSAGE,
      code: errObj.code || 'MISSING_API_KEY'
    });
    return;
  }

  const responder = initSseOrJsonResponder(req, res);
  try {
    const targetMonthLabel = stripPiiFromString(String(body.targetMonthLabel || targetMonth)).slice(0, 60);
    const locationContext = stripPiiFromString(
      String(body.locationContext || 'Copiapó, Región de Atacama, Chile')
    ).slice(0, 120);

    const insightsJson = sanitizeJsonStringsDeep(body.anonymizedClinicalInsights || {});
    const libraryDocs = Array.isArray(body.libraryBusinessDocs)
      ? body.libraryBusinessDocs.slice(0, 15).map((d: Record<string, unknown>) => ({
          name: stripPiiFromString(String(d?.name || '')).slice(0, 120),
          category: stripPiiFromString(String(d?.category || '')).slice(0, 60),
          summary: stripPiiFromString(String(d?.summary || '')).slice(0, 350),
          keyPoints: Array.isArray(d?.keyPoints)
            ? d.keyPoints.slice(0, 6).map((kp: unknown) => stripPiiFromString(String(kp || '')).slice(0, 180))
            : []
        }))
      : [];

    const previousMonthTopics = Array.isArray(body.previousMonthTopics)
      ? body.previousMonthTopics
          .map((t: unknown) => stripPiiFromString(String(t || '')).slice(0, 140))
          .filter(Boolean)
          .slice(0, 40)
      : [];

    const prompt = `Eres estratega ético de marketing clínico para "Centro Clínico Kinesfera" (kinesiología pediátrica y psicomotricidad infantil en ${locationContext}).
Debes generar la planificación mensual completa para ${targetMonthLabel} (${targetMonth}) combinando 3 fuentes reales:

FUENTE 1 — DATOS PROPIOS ANONIMIZADOS DE LA CLÍNICA (100% sin nombres ni datos personales):
${JSON.stringify(insightsJson, null, 2)}

FUENTE 2 — DOCUMENTOS DE NEGOCIO EN BIBLIOTECA DEL CENTRO:
${libraryDocs.length > 0 ? JSON.stringify(libraryDocs, null, 2) : 'Sin documentos adicionales cargados.'}

FUENTE 3 — BÚSQUEDA WEB EN VIVO (USA LA HERRAMIENTA Google Search):
Investiga hoy para ${targetMonthLabel} en Chile / ${locationContext}:
a) Época del año y fechas clave del calendario infantil/escolar (ej. vacaciones, vuelta a clases, Día del Niño, invierno/primavera, cierre escolar PIE, etc.).
b) Tendencias actuales en desarrollo infantil, psicomotricidad y crianza activa.
c) Qué publican centros y profesionales competidores locales o chilenos de kinesiología infantil / psicomotricidad (temas, formatos, frecuencia) SOLO como inspiración de vacíos de contenido y diferenciación ética.
REGLAS ESTRICTAS DE CONTENIDO Y ORIGINALIDAD:
- NUNCA copies textos, imágenes ni ideas protegidas de competidores; todo el contenido debe ser 100% original con la voz cercana y basada en evidencia de Kinesfera.
- NO repitas temas de meses anteriores sin darles un enfoque nuevo significativo. Temas de meses previos a evitar repetir literalmente: ${previousMonthTopics.length > 0 ? previousMonthTopics.join(' | ') : 'Ninguno registrado aún'}.
- NUNCA uses los términos "integración sensorial" ni "integración sensorio-motriz".
- NUNCA inventes cifras clínicas propias que no estén en la Fuente 1; si un dato propio es 0, enfócate en preguntas educativas reales de familias y explica el enfoque del centro.
- Crea entre 3 y 5 ideas específicamente en "anonymousAchievementPosts" respaldadas explícitamente en métricas anónimas de la Fuente 1 (o actividades grupales/objetivos frecuentes sin exponer jamás datos personales ni reuniones escolares).
- Cada pieza de contenido en todas las secciones DEBE incluir exactamente estos 4 campos clave: "objective", "format", "suggestedText", "audience" (más "title" y "weekLabel"/"dayAndChannel" según corresponda).

Devuelve EXCLUSIVAMENTE un JSON válido dentro de \`\`\`json ... \`\`\` con esta estructura exacta:
{
  "monthSummary": "Resumen estratégico ejecutivo del mes (2 a 3 líneas)",
  "seasonalAndTrendInsights": [
    { "insight": "Hallazgo estacional o tendencia pediátrica detectada en la búsqueda web", "sourceHint": "Nombre de tendencia/calendario encontrado" }
  ],
  "competitorGapAnalysis": [
    { "observation": "Patrón temático/formato observado en referentes del rubro en web", "kinesferaDifferentiator": "Enfoque original y distinto de Kinesfera para cubrir ese vacío" }
  ],
  "weeklyCalendar": [
    {
      "id": "cal-s1-1",
      "weekLabel": "Semana 1",
      "dayAndChannel": "Lunes · Instagram Reel",
      "title": "Título original",
      "objective": "Educar / Generar confianza / Captar evaluación",
      "format": "Reel / Carrusel / Email / WhatsApp",
      "suggestedText": "Borrador listo para usar o grabar con gancho, desarrollo breve y CTA",
      "audience": "Ej. Padres de lactantes 0-12m en Copiapó",
      "basedOnSource": "Fuente combinada (Estacionalidad / Datos propios / Biblioteca)"
    }
  ],
  "educationalFamilyThemes": [
    {
      "id": "edu-1",
      "title": "Tema educativo",
      "objective": "Objetivo de la pieza",
      "format": "Carrusel / Guía breve / Newsletter",
      "suggestedText": "Contenido educativo claro para padres",
      "audience": "Familias"
    }
  ],
  "seasonalWorkshopIdeas": [
    {
      "id": "wk-1",
      "title": "Idea de taller o actividad estacional",
      "objective": "Validar e inscribir en taller grupal",
      "format": "Story + WhatsApp + Post",
      "suggestedText": "Propuesta de actividad estacional y mensaje de invitación",
      "audience": "Padres según rango de edad"
    }
  ],
  "videoReelIdeas": [
    {
      "id": "reel-1",
      "title": "Título del Reel",
      "objective": "Alcance orgánico y autoridad",
      "format": "Video vertical 45-60 seg",
      "suggestedText": "Gancho primeros 3 seg + demostración práctica en colchoneta + cierre",
      "audience": "Público objetivo"
    }
  ],
  "acquisitionMessages": [
    {
      "id": "acq-1",
      "channel": "WhatsApp / Instagram DM / Derivadores",
      "title": "Mensaje de captación",
      "objective": "Convertir consulta en evaluación inicial",
      "format": "Mensaje directo / Difusión ética",
      "suggestedText": "Texto respetuoso y empático listo para enviar",
      "audience": "Consultantes nuevos o ex-usuarios"
    }
  ],
  "anonymousAchievementPosts": [
    {
      "id": "ach-1",
      "title": "Idea basada en logro clínico anónimo",
      "objective": "Mostrar eficacia real cuidando la privacidad total",
      "format": "Carrusel / Post / Reel",
      "suggestedText": "Guión completo sin nombres ni identidades",
      "audience": "Familias buscando resultados reales",
      "backingMetric": "Métrica anónima exacta de Fuente 1 usada"
    }
  ]
}`;

    const { result: interaction, modelUsed } = await generateContentWithRetryAndFallback({
      operationLabel: 'marketing-monthly-plan',
      invokeModel: (model) =>
        ai.interactions.create({
          model,
          input: prompt,
          store: false,
          tools: [{ type: 'google_search' }],
          generation_config: {
            thinking_level: model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low'
          }
        }),
      onRetry: (info) => responder.sendStatus(info.message),
      onFallback: (info) => responder.sendStatus(info.message)
    });

    const rawText = interaction.output_text || '';
    const parsed = sanitizeJsonStringsDeep(extractJsonPayload(rawText)) as Record<string, unknown>;

    const seenUrls = new Set<string>();
    const webSources: { title: string; url: string }[] = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && isSafeHttpUrl(ann.url) && !seenUrls.has(ann.url)) {
                seenUrls.add(ann.url);
                webSources.push({
                  title: sanitizeBannedSensoryTerms(ann.title || ann.url),
                  url: ann.url
                });
              }
            }
          }
        }
      }
    }

    responder.sendResult({
      plan: parsed,
      webSources,
      modelUsed
    });
  } catch (error: unknown) {
    if (error instanceof ResilientAiError) {
      console.error('Error final /api/marketing/monthly-plan:', error.message);
      responder.sendError(error.statusCode, {
        error: error.message,
        userMessage: error.userMessage,
        code: error.code
      });
      return;
    }
    const classified = classifyAiError(error);
    console.error('Error /api/marketing/monthly-plan:', error);
    responder.sendError(classified.statusCode || 500, {
      error: classified.rawMessage || 'Error generando planificación mensual automática con IA.',
      userMessage: classified.userMessage || AI_GENERIC_ERROR_USER_MESSAGE,
      code: classified.code || 'MARKETING_PLAN_ERROR'
    });
  }
}

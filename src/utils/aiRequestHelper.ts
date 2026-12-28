export const CLIENT_RETRY_DELAYS_MS: readonly number[] = [2000, 5000, 10000];
export const CLIENT_RETRYING_MESSAGE = 'Servicio ocupado, reintentando…';

export const CLIENT_NOT_FOUND_MESSAGE = 'Función de IA no encontrada (revisar despliegue)';
export const CLIENT_AUTH_ERROR_MESSAGE = 'Clave inválida o sin permiso';
export const CLIENT_RATE_LIMIT_MESSAGE = 'Límite de uso alcanzado';
export const CLIENT_QUOTA_EXHAUSTED_MESSAGE =
  'Límite de uso alcanzado: la cuota de la clave de API de Gemini está agotada. Revisa tu plan o facturación en Settings > Secrets o espera a que se restablezca la cuota.';
export const CLIENT_HIGH_DEMAND_MESSAGE = 'Servicio con alta demanda';
export const CLIENT_MISSING_KEY_MESSAGE =
  'Falta configurar GEMINI_API_KEY en el servidor (Vercel > Settings > Environment Variables o AI Studio > Settings > Secrets).';
export const CLIENT_NETWORK_ERROR_MESSAGE =
  'No se pudo conectar con el servidor de IA (error de red).';
export const CLIENT_TIMEOUT_MESSAGE = 'Tiempo de espera agotado al contactar el servicio de IA.';
export const CLIENT_GENERIC_ERROR_MESSAGE = 'Error al procesar la solicitud de IA.';

export interface AiErrorDetails {
  message: string;
  statusCode?: number;
  code?: string;
  technicalMessage?: string;
  canRetry?: boolean;
}

export class AiClientError extends Error {
  userMessage: string;
  technicalMessage: string;
  statusCode: number;
  code: string;

  constructor(params: {
    userMessage: string;
    technicalMessage: string;
    statusCode: number;
    code: string;
  }) {
    super(params.userMessage);
    this.name = 'AiClientError';
    this.userMessage = params.userMessage;
    this.technicalMessage = params.technicalMessage;
    this.statusCode = params.statusCode;
    this.code = params.code;
  }
}

interface SseStatusEvent {
  type: 'status';
  message: string;
}

interface SseResultEvent<T> {
  type: 'result';
  data: T;
}

interface SseErrorEvent {
  type: 'error';
  statusCode?: number;
  error?: string;
  userMessage?: string;
  code?: string;
}

type SseEventPayload<T> = SseStatusEvent | SseResultEvent<T> | SseErrorEvent;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryableHttpStatus(status: number): boolean {
  return status === 503 || status === 429;
}

function stripHtmlAndTrim(raw: string, maxLen = 400): string {
  return String(raw || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[CLAVE_OCULTA]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Mapea el código HTTP y código interno a un mensaje claro en español.
 * REGLA ESTRICTA: "Servicio con alta demanda" se usa únicamente para HTTP 503.
 */
export function mapAiHttpErrorToUserMessage(
  statusCode: number,
  code?: string,
  fallbackMessage?: string
): string {
  if (code === 'MISSING_API_KEY') return CLIENT_MISSING_KEY_MESSAGE;
  if (statusCode === 404) return CLIENT_NOT_FOUND_MESSAGE;
  if (statusCode === 401 || statusCode === 403) return CLIENT_AUTH_ERROR_MESSAGE;
  if (code === 'AI_QUOTA_EXHAUSTED') {
    return fallbackMessage && !/alta demanda/i.test(fallbackMessage)
      ? fallbackMessage
      : CLIENT_QUOTA_EXHAUSTED_MESSAGE;
  }
  if (statusCode === 429) return CLIENT_RATE_LIMIT_MESSAGE;
  if (statusCode === 503) return CLIENT_HIGH_DEMAND_MESSAGE;
  if (statusCode === 504) return CLIENT_TIMEOUT_MESSAGE;
  if (statusCode === 0) return CLIENT_NETWORK_ERROR_MESSAGE;
  if (code === 'AI_MODEL_NOT_FOUND') return 'Modelo de IA no disponible en la API de Gemini.';
  if (code === 'AI_STREAM_INCOMPLETE') {
    return 'La respuesta del servidor de IA se interrumpió antes de terminar.';
  }
  if (statusCode === 400 || statusCode === 405 || statusCode === 413) {
    return fallbackMessage && !/alta demanda/i.test(fallbackMessage)
      ? fallbackMessage
      : 'Solicitud inválida enviada al servicio de IA.';
  }
  if (fallbackMessage && !/alta demanda/i.test(fallbackMessage)) {
    return fallbackMessage;
  }
  return CLIENT_GENERIC_ERROR_MESSAGE;
}

export function extractAiErrorDisplay(
  err: unknown,
  defaultMessage = CLIENT_GENERIC_ERROR_MESSAGE
): AiErrorDetails {
  if (err instanceof AiClientError) {
    return {
      message: err.userMessage,
      statusCode: err.statusCode,
      code: err.code,
      technicalMessage: err.technicalMessage,
      canRetry: true
    };
  }
  if (err instanceof Error) {
    return {
      message: err.message || defaultMessage,
      technicalMessage: err.message || undefined,
      canRetry: true
    };
  }
  return {
    message: defaultMessage,
    technicalMessage: typeof err === 'string' ? err : undefined,
    canRetry: true
  };
}

async function readErrorBodySafely(res: Response): Promise<{
  parsed: Record<string, unknown>;
  rawSnippet: string;
}> {
  const rawText = await res.text().catch(() => '');
  if (rawText) {
    try {
      const json = JSON.parse(rawText);
      if (json && typeof json === 'object') {
        return {
          parsed: json as Record<string, unknown>,
          rawSnippet: stripHtmlAndTrim(rawText)
        };
      }
    } catch {
      // Non-JSON response (e.g., Vercel HTML/text 404 page)
    }
  }
  return {
    parsed: {},
    rawSnippet: stripHtmlAndTrim(rawText) || `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`
  };
}

function buildSseAiError(url: string, evt: SseErrorEvent): AiClientError {
  const status = typeof evt.statusCode === 'number' ? evt.statusCode : 500;
  const code = evt.code || (status === 503 ? 'AI_HIGH_DEMAND' : status === 429 ? 'AI_RATE_LIMIT' : 'AI_ERROR');
  const tech = stripHtmlAndTrim(evt.error || `HTTP ${status}`);
  console.error(`[IA Client:${url}] Error final de IA (HTTP ${status}, ${code}):`, tech);
  return new AiClientError({
    userMessage: mapAiHttpErrorToUserMessage(status, code, evt.userMessage || evt.error),
    technicalMessage: tech,
    statusCode: status,
    code
  });
}

/**
 * Cliente unificado para TODAS las llamadas a IA en la app.
 * - Recibe eventos SSE en vivo del servidor para mostrar "Servicio ocupado, reintentando…" durante esperas 2s/5s/10s.
 * - Si la infraestructura/proxy devuelve HTTP 503 o 429 directamente antes del stream, reintenta hasta 3 veces (2s, 5s, 10s).
 * - Diferencia 404, 401/403, 429, 503 y otros errores; usa "alta demanda" únicamente para 503.
 * - Registra el error técnico real en console.error y conserva código y mensaje original para "Detalles técnicos".
 */
export async function callAiEndpointWithResilience<T>(params: {
  url: string;
  body: unknown;
  onStatusChange?: (statusMessage: string) => void;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  retryDelaysMs?: readonly number[];
}): Promise<T> {
  const doFetch = params.fetchFn || fetch;
  const doSleep = params.sleepFn || defaultSleep;
  const delays = params.retryDelaysMs || CLIENT_RETRY_DELAYS_MS;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    let res: Response;
    try {
      res = await doFetch(params.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json'
        },
        body: JSON.stringify(params.body)
      });
    } catch (networkErr) {
      const tech = stripHtmlAndTrim(
        networkErr instanceof Error ? networkErr.message : String(networkErr)
      );
      console.error(`[IA Client:${params.url}] Error de red (intento ${attempt + 1}):`, networkErr);
      if (attempt < delays.length) {
        params.onStatusChange?.(CLIENT_RETRYING_MESSAGE);
        await doSleep(delays[attempt]);
        continue;
      }
      throw new AiClientError({
        userMessage: CLIENT_NETWORK_ERROR_MESSAGE,
        technicalMessage: tech || 'Error de conexión de red',
        statusCode: 0,
        code: 'AI_NETWORK_ERROR'
      });
    }

    // Proxy / Infra HTTP 503 or 429 before SSE stream starts -> retry client-side 2s, 5s, 10s
    if (isRetryableHttpStatus(res.status)) {
      const { parsed: errBody, rawSnippet } = await readErrorBodySafely(res);
      const code = String(errBody?.code || (res.status === 503 ? 'AI_HIGH_DEMAND' : 'AI_RATE_LIMIT'));
      const tech = stripHtmlAndTrim(String(errBody?.error || rawSnippet || `HTTP ${res.status}`));
      console.error(
        `[IA Client:${params.url}] Respuesta HTTP ${res.status} (${code}, intento ${attempt + 1}):`,
        tech
      );

      if (code !== 'MISSING_API_KEY' && code !== 'AI_QUOTA_EXHAUSTED' && attempt < delays.length) {
        params.onStatusChange?.(CLIENT_RETRYING_MESSAGE);
        await doSleep(delays[attempt]);
        continue;
      }

      throw new AiClientError({
        userMessage: mapAiHttpErrorToUserMessage(
          res.status,
          code,
          typeof errBody?.userMessage === 'string' ? errBody.userMessage : undefined
        ),
        technicalMessage: tech,
        statusCode: res.status,
        code
      });
    }

    const contentType = res.headers.get('content-type') || '';

    // Server-Sent Events stream with live retry status updates
    if (contentType.includes('text/event-stream') && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let finalResult: T | undefined;
      let hasResult = false;

      const processFrame = (frame: string) => {
        const dataLines = frame
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim());
        if (dataLines.length === 0) return;

        let evt: SseEventPayload<T>;
        try {
          evt = JSON.parse(dataLines.join('\n')) as SseEventPayload<T>;
        } catch {
          return;
        }

        if (evt.type === 'status') {
          params.onStatusChange?.(evt.message || CLIENT_RETRYING_MESSAGE);
        } else if (evt.type === 'result') {
          finalResult = evt.data;
          hasResult = true;
        } else if (evt.type === 'error') {
          throw buildSseAiError(params.url, evt);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          processFrame(frame);
        }
      }

      if (buffer.trim()) {
        processFrame(buffer);
      }

      if (hasResult) {
        return finalResult as T;
      }

      console.error(`[IA Client:${params.url}] Stream SSE finalizó sin resultado.`);
      throw new AiClientError({
        userMessage: mapAiHttpErrorToUserMessage(502, 'AI_STREAM_INCOMPLETE'),
        technicalMessage: 'Stream SSE finalizado sin resultado',
        statusCode: 502,
        code: 'AI_STREAM_INCOMPLETE'
      });
    }

    // Standard JSON or plain-text/HTML error response (e.g. 404 from Vercel, 401/403, 400, 500)
    if (!res.ok) {
      const { parsed: jsonData, rawSnippet } = await readErrorBodySafely(res);
      const code = String(
        jsonData?.code ||
          (res.status === 404
            ? 'API_NOT_FOUND'
            : res.status === 401 || res.status === 403
            ? 'AI_AUTH_ERROR'
            : `HTTP_${res.status}`)
      );
      const originalError =
        typeof jsonData?.error === 'string' && jsonData.error.trim()
          ? stripHtmlAndTrim(jsonData.error)
          : rawSnippet;
      console.error(`[IA Client:${params.url}] Error HTTP ${res.status} (${code}):`, originalError);

      throw new AiClientError({
        userMessage: mapAiHttpErrorToUserMessage(
          res.status,
          code,
          res.status === 400
            ? originalError
            : typeof jsonData?.userMessage === 'string'
            ? jsonData.userMessage
            : undefined
        ),
        technicalMessage: originalError,
        statusCode: res.status,
        code
      });
    }

    const jsonData = await res.json().catch(() => ({} as Record<string, unknown>));
    return jsonData as T;
  }

  throw new AiClientError({
    userMessage: CLIENT_GENERIC_ERROR_MESSAGE,
    technicalMessage: 'Reintentos de IA agotados',
    statusCode: 500,
    code: 'AI_RETRY_EXHAUSTED'
  });
}

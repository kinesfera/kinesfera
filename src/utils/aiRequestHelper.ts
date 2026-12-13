export const CLIENT_RETRY_DELAYS_MS: readonly number[] = [2000, 5000, 10000];
export const CLIENT_RETRYING_MESSAGE = 'Servicio ocupado, reintentando…';
export const CLIENT_HIGH_DEMAND_MESSAGE =
  'El servicio de IA está con alta demanda, intenta de nuevo en unos minutos';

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

/**
 * Cliente unificado para TODAS las llamadas a IA en la app.
 * - Recibe eventos SSE en vivo del servidor para mostrar "Servicio ocupado, reintentando…" durante esperas 2s/5s/10s.
 * - Si la infraestructura/proxy devuelve HTTP 503 o 429 directamente antes del stream, reintenta hasta 3 veces (2s, 5s, 10s).
 * - Registra el error técnico real en console.error y expone un mensaje claro en español para el usuario.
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
      console.error(`[IA Client:${params.url}] Error de red (intento ${attempt + 1}):`, networkErr);
      if (attempt < delays.length) {
        params.onStatusChange?.(CLIENT_RETRYING_MESSAGE);
        await doSleep(delays[attempt]);
        continue;
      }
      throw new AiClientError({
        userMessage: CLIENT_HIGH_DEMAND_MESSAGE,
        technicalMessage: networkErr instanceof Error ? networkErr.message : String(networkErr),
        statusCode: 503,
        code: 'AI_NETWORK_ERROR'
      });
    }

    // Proxy / Infra HTTP 503 or 429 before SSE stream starts -> retry client-side 2s, 5s, 10s
    if (isRetryableHttpStatus(res.status)) {
      const errBody = await res.json().catch(() => ({} as Record<string, unknown>));
      const tech = String(errBody?.error || `HTTP ${res.status}`);
      console.error(`[IA Client:${params.url}] Respuesta HTTP ${res.status} (intento ${attempt + 1}):`, tech);

      if (attempt < delays.length) {
        params.onStatusChange?.(CLIENT_RETRYING_MESSAGE);
        await doSleep(delays[attempt]);
        continue;
      }

      throw new AiClientError({
        userMessage: String(errBody?.userMessage || CLIENT_HIGH_DEMAND_MESSAGE),
        technicalMessage: tech,
        statusCode: res.status,
        code: String(errBody?.code || 'AI_HIGH_DEMAND')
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

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const dataLines = frame
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
          if (dataLines.length === 0) continue;

          const rawJson = dataLines.join('\n');
          let evt: SseEventPayload<T>;
          try {
            evt = JSON.parse(rawJson) as SseEventPayload<T>;
          } catch {
            continue;
          }

          if (evt.type === 'status') {
            params.onStatusChange?.(evt.message || CLIENT_RETRYING_MESSAGE);
          } else if (evt.type === 'result') {
            finalResult = evt.data;
            hasResult = true;
          } else if (evt.type === 'error') {
            const tech = evt.error || 'Error upstream de IA';
            const status = evt.statusCode || 503;
            console.error(`[IA Client:${params.url}] Error final de IA (${status}):`, tech);
            throw new AiClientError({
              userMessage:
                status === 503 || status === 429 || evt.code === 'AI_HIGH_DEMAND'
                  ? evt.userMessage || CLIENT_HIGH_DEMAND_MESSAGE
                  : evt.userMessage || evt.error || CLIENT_HIGH_DEMAND_MESSAGE,
              technicalMessage: tech,
              statusCode: status,
              code: evt.code || 'AI_HIGH_DEMAND'
            });
          }
        }
      }

      if (buffer.trim()) {
        const dataLines = buffer
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim());
        if (dataLines.length > 0) {
          try {
            const evt = JSON.parse(dataLines.join('\n')) as SseEventPayload<T>;
            if (evt.type === 'result') {
              finalResult = evt.data;
              hasResult = true;
            } else if (evt.type === 'error') {
              const tech = evt.error || 'Error upstream de IA';
              const status = evt.statusCode || 503;
              console.error(`[IA Client:${params.url}] Error final de IA (${status}):`, tech);
              throw new AiClientError({
                userMessage:
                  status === 503 || status === 429 || evt.code === 'AI_HIGH_DEMAND'
                    ? evt.userMessage || CLIENT_HIGH_DEMAND_MESSAGE
                    : evt.userMessage || evt.error || CLIENT_HIGH_DEMAND_MESSAGE,
                technicalMessage: tech,
                statusCode: status,
                code: evt.code || 'AI_HIGH_DEMAND'
              });
            }
          } catch (tailErr) {
            if (tailErr instanceof AiClientError) throw tailErr;
          }
        }
      }

      if (hasResult) {
        return finalResult as T;
      }

      console.error(`[IA Client:${params.url}] Stream SSE finalizó sin resultado.`);
      throw new AiClientError({
        userMessage: CLIENT_HIGH_DEMAND_MESSAGE,
        technicalMessage: 'Stream SSE finalizado sin resultado',
        statusCode: 503,
        code: 'AI_STREAM_INCOMPLETE'
      });
    }

    // Standard JSON fallback
    const jsonData = await res.json().catch(() => ({} as Record<string, unknown>));
    if (!res.ok) {
      const tech = String(jsonData?.error || `Error ${res.status}`);
      console.error(`[IA Client:${params.url}] Error JSON (${res.status}):`, tech);
      throw new AiClientError({
        userMessage:
          res.status === 400
            ? tech
            : String(jsonData?.userMessage || CLIENT_HIGH_DEMAND_MESSAGE),
        technicalMessage: tech,
        statusCode: res.status,
        code: String(jsonData?.code || 'AI_ERROR')
      });
    }

    return jsonData as T;
  }

  throw new AiClientError({
    userMessage: CLIENT_HIGH_DEMAND_MESSAGE,
    technicalMessage: 'Reintentos de IA agotados',
    statusCode: 503,
    code: 'AI_HIGH_DEMAND'
  });
}

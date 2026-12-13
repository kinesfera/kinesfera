// ============================================================================
// MODELOS Y POLÍTICA DE REINTENTOS PARA TODAS LAS LLAMADAS A GEMINI AI
// Cambia los modelos aquí en un solo lugar cuando sea necesario.
// ============================================================================

export const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
export const GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_RETRY_DELAYS_MS: readonly number[] = [2000, 5000, 10000];

export const AI_RETRYING_STATUS_MESSAGE = 'Servicio ocupado, reintentando…';
export const AI_HIGH_DEMAND_USER_MESSAGE =
  'El servicio de IA está con alta demanda, intenta de nuevo en unos minutos';

export interface TransientErrorCheck {
  isTransient: boolean;
  statusCode?: number;
  rawMessage: string;
}

export function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message || String(err);
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function isTransientAiError(err: unknown): TransientErrorCheck {
  const errAny = err as {
    status?: number;
    statusCode?: number;
    code?: number | string;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };

  const rawMessage = extractErrorMessage(err);
  const statusFromObj =
    typeof errAny?.status === 'number'
      ? errAny.status
      : typeof errAny?.statusCode === 'number'
      ? errAny.statusCode
      : typeof errAny?.error?.code === 'number'
      ? errAny.error.code
      : undefined;

  const upper = rawMessage.toUpperCase();
  const is503 =
    statusFromObj === 503 ||
    /\b503\b/.test(rawMessage) ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED') ||
    upper.includes('SERVICE UNAVAILABLE');
  const is429 =
    statusFromObj === 429 ||
    /\b429\b/.test(rawMessage) ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('RATE LIMIT') ||
    upper.includes('TOO MANY REQUESTS');

  return {
    isTransient: is503 || is429,
    statusCode: statusFromObj || (is429 ? 429 : is503 ? 503 : undefined),
    rawMessage
  };
}

export interface RetryEventInfo {
  attempt: number;
  maxRetries: number;
  delayMs: number;
  model: string;
  statusCode?: number;
  message: string;
}

export interface FallbackEventInfo {
  fromModel: string;
  toModel: string;
  message: string;
}

export class ResilientAiError extends Error {
  statusCode: number;
  code: string;
  userMessage: string;

  constructor(params: {
    technicalMessage: string;
    statusCode: number;
    code: string;
    userMessage: string;
  }) {
    super(params.technicalMessage);
    this.name = 'ResilientAiError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.userMessage = params.userMessage;
  }
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function generateContentWithRetryAndFallback<T>(params: {
  operationLabel: string;
  invokeModel: (model: string) => Promise<T>;
  primaryModel?: string;
  fallbackModel?: string;
  retryDelaysMs?: readonly number[];
  sleepFn?: (ms: number) => Promise<void>;
  onRetry?: (info: RetryEventInfo) => void;
  onFallback?: (info: FallbackEventInfo) => void;
}): Promise<{ result: T; modelUsed: string; retriesUsed: number; usedFallback: boolean }> {
  const primaryModel = params.primaryModel || GEMINI_PRIMARY_MODEL;
  const fallbackModel = params.fallbackModel || GEMINI_FALLBACK_MODEL;
  const delays = params.retryDelaysMs || GEMINI_RETRY_DELAYS_MS;
  const sleep = params.sleepFn || defaultSleep;

  let retriesUsed = 0;
  let lastError: unknown = null;

  // 1. Primary model with up to 3 automatic retries on 503 / 429
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const result = await params.invokeModel(primaryModel);
      return { result, modelUsed: primaryModel, retriesUsed, usedFallback: false };
    } catch (err) {
      lastError = err;
      const check = isTransientAiError(err);
      console.error(
        `[IA:${params.operationLabel}] Error en modelo primario (${primaryModel}, intento ${
          attempt + 1
        }/${delays.length + 1}):`,
        err
      );

      // Non-transient config/API-key/validation error -> do not waste retry waits unless model not found
      const isModelNotFound =
        check.rawMessage.toUpperCase().includes('NOT_FOUND') || /\b404\b/.test(check.rawMessage);

      if (!check.isTransient && !isModelNotFound) {
        throw new ResilientAiError({
          technicalMessage: check.rawMessage,
          statusCode: check.statusCode || 500,
          code: 'AI_UPSTREAM_ERROR',
          userMessage: AI_HIGH_DEMAND_USER_MESSAGE
        });
      }

      if (check.isTransient && attempt < delays.length) {
        const delayMs = delays[attempt];
        retriesUsed++;
        params.onRetry?.({
          attempt: attempt + 1,
          maxRetries: delays.length,
          delayMs,
          model: primaryModel,
          statusCode: check.statusCode,
          message: AI_RETRYING_STATUS_MESSAGE
        });
        await sleep(delayMs);
        continue;
      }

      // Retries exhausted or 404 model unavailable -> break to fallback model
      break;
    }
  }

  // 2. Fallback to alternative Gemini text model
  if (fallbackModel && fallbackModel !== primaryModel) {
    try {
      params.onFallback?.({
        fromModel: primaryModel,
        toModel: fallbackModel,
        message: AI_RETRYING_STATUS_MESSAGE
      });
      const result = await params.invokeModel(fallbackModel);
      return { result, modelUsed: fallbackModel, retriesUsed, usedFallback: true };
    } catch (fallbackErr) {
      lastError = fallbackErr;
      console.error(
        `[IA:${params.operationLabel}] Error en modelo alternativo (${fallbackModel}):`,
        fallbackErr
      );
    }
  }

  const finalCheck = isTransientAiError(lastError);
  throw new ResilientAiError({
    technicalMessage: finalCheck.rawMessage,
    statusCode: finalCheck.statusCode || 503,
    code: finalCheck.isTransient ? 'AI_HIGH_DEMAND' : 'AI_UPSTREAM_ERROR',
    userMessage: AI_HIGH_DEMAND_USER_MESSAGE
  });
}

// ============================================================================
// MODELOS Y POLÍTICA DE REINTENTOS PARA TODAS LAS LLAMADAS A GEMINI AI
// Cambia los modelos aquí en un solo lugar cuando sea necesario.
// ============================================================================

export const GEMINI_PRIMARY_MODEL = 'gemini-helium';
export const GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_RETRY_DELAYS_MS: readonly number[] = [2000, 5000, 10000];

export const AI_RETRYING_STATUS_MESSAGE = 'Servicio ocupado, reintentando…';
export const AI_HIGH_DEMAND_USER_MESSAGE = 'Servicio con alta demanda';
export const AI_RATE_LIMIT_USER_MESSAGE = 'Límite de uso alcanzado';
export const AI_QUOTA_EXHAUSTED_USER_MESSAGE =
  'Límite de uso alcanzado: la cuota de la clave de API de Gemini está agotada. Revisa tu plan o facturación en Settings > Secrets o espera a que se restablezca la cuota.';
export const AI_AUTH_USER_MESSAGE = 'Clave inválida o sin permiso';
export const AI_NOT_FOUND_USER_MESSAGE = 'Función de IA no encontrada (revisar despliegue)';
export const AI_MISSING_KEY_USER_MESSAGE =
  'Falta configurar GEMINI_API_KEY en el servidor (Vercel > Settings > Environment Variables o AI Studio > Settings > Secrets).';
export const AI_MODEL_NOT_FOUND_USER_MESSAGE =
  'Modelo de IA no disponible en la API de Gemini.';
export const AI_TIMEOUT_USER_MESSAGE =
  'Tiempo de espera agotado al contactar el servicio de IA.';
export const AI_GENERIC_ERROR_USER_MESSAGE = 'Error interno del servicio de IA.';

export function sanitizeTechnicalMessage(raw: string): string {
  return String(raw || '')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[CLAVE_OCULTA]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

export function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return sanitizeTechnicalMessage(err.message || String(err));
  if (typeof err === 'string') return sanitizeTechnicalMessage(err);
  try {
    return sanitizeTechnicalMessage(JSON.stringify(err));
  } catch {
    return sanitizeTechnicalMessage(String(err));
  }
}

export interface ClassifiedAiError {
  isTransient: boolean;
  isQuotaExhausted: boolean;
  isAuthError: boolean;
  isModelNotFound: boolean;
  statusCode?: number;
  code: string;
  userMessage: string;
  rawMessage: string;
}

export function classifyAiError(err: unknown): ClassifiedAiError {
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

  if (errAny?.code === 'MISSING_API_KEY') {
    return {
      isTransient: false,
      isQuotaExhausted: false,
      isAuthError: false,
      isModelNotFound: false,
      statusCode: 500,
      code: 'MISSING_API_KEY',
      userMessage: AI_MISSING_KEY_USER_MESSAGE,
      rawMessage
    };
  }

  const isAuthError =
    statusFromObj === 401 ||
    statusFromObj === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('UNAUTHENTICATED') ||
    upper.includes('INVALID_API_KEY');

  if (isAuthError) {
    return {
      isTransient: false,
      isQuotaExhausted: false,
      isAuthError: true,
      isModelNotFound: false,
      statusCode: statusFromObj === 401 ? 401 : 403,
      code: 'AI_AUTH_ERROR',
      userMessage: AI_AUTH_USER_MESSAGE,
      rawMessage
    };
  }

  const is429 =
    statusFromObj === 429 ||
    /\b429\b/.test(rawMessage) ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('RATE LIMIT') ||
    upper.includes('TOO MANY REQUESTS') ||
    upper.includes('QUOTA');

  if (is429) {
    const isQuotaExhausted =
      upper.includes('EXCEEDED YOUR CURRENT QUOTA') ||
      upper.includes('CHECK YOUR PLAN AND BILLING') ||
      upper.includes('INSUFFICIENT_QUOTA') ||
      upper.includes('BILLING');

    if (isQuotaExhausted) {
      return {
        isTransient: false,
        isQuotaExhausted: true,
        isAuthError: false,
        isModelNotFound: false,
        statusCode: 429,
        code: 'AI_QUOTA_EXHAUSTED',
        userMessage: AI_QUOTA_EXHAUSTED_USER_MESSAGE,
        rawMessage
      };
    }

    return {
      isTransient: true,
      isQuotaExhausted: false,
      isAuthError: false,
      isModelNotFound: false,
      statusCode: 429,
      code: 'AI_RATE_LIMIT',
      userMessage: AI_RATE_LIMIT_USER_MESSAGE,
      rawMessage
    };
  }

  const is503 =
    statusFromObj === 503 ||
    /\b503\b/.test(rawMessage) ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED') ||
    upper.includes('SERVICE UNAVAILABLE');

  if (is503) {
    return {
      isTransient: true,
      isQuotaExhausted: false,
      isAuthError: false,
      isModelNotFound: false,
      statusCode: 503,
      code: 'AI_HIGH_DEMAND',
      userMessage: AI_HIGH_DEMAND_USER_MESSAGE,
      rawMessage
    };
  }

  const isModelNotFound =
    statusFromObj === 404 ||
    upper.includes('NOT_FOUND') ||
    /\b404\b/.test(rawMessage);

  if (isModelNotFound) {
    // Return 502 downstream if all Gemini models return 404 so the browser
    // does not confuse an upstream model 404 with a missing /api route 404.
    return {
      isTransient: false,
      isQuotaExhausted: false,
      isAuthError: false,
      isModelNotFound: true,
      statusCode: 502,
      code: 'AI_MODEL_NOT_FOUND',
      userMessage: AI_MODEL_NOT_FOUND_USER_MESSAGE,
      rawMessage
    };
  }

  const isTimeout =
    statusFromObj === 504 ||
    /\b504\b/.test(rawMessage) ||
    upper.includes('DEADLINE_EXCEEDED') ||
    upper.includes('TIMED OUT') ||
    upper.includes('TIMEOUT');

  if (isTimeout) {
    return {
      isTransient: false,
      isQuotaExhausted: false,
      isAuthError: false,
      isModelNotFound: false,
      statusCode: 504,
      code: 'AI_TIMEOUT',
      userMessage: AI_TIMEOUT_USER_MESSAGE,
      rawMessage
    };
  }

  if (statusFromObj === 400) {
    return {
      isTransient: false,
      isQuotaExhausted: false,
      isAuthError: false,
      isModelNotFound: false,
      statusCode: 400,
      code: 'AI_BAD_REQUEST',
      userMessage: 'Solicitud rechazada por el servicio de IA.',
      rawMessage
    };
  }

  return {
    isTransient: false,
    isQuotaExhausted: false,
    isAuthError: false,
    isModelNotFound: false,
    statusCode: statusFromObj && statusFromObj >= 400 ? statusFromObj : 500,
    code: 'AI_UPSTREAM_ERROR',
    userMessage: AI_GENERIC_ERROR_USER_MESSAGE,
    rawMessage
  };
}

export interface TransientErrorCheck {
  isTransient: boolean;
  statusCode?: number;
  rawMessage: string;
}

export function isTransientAiError(err: unknown): TransientErrorCheck {
  const c = classifyAiError(err);
  return {
    isTransient: c.isTransient,
    statusCode: c.statusCode,
    rawMessage: c.rawMessage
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
  maxTotalMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  onRetry?: (info: RetryEventInfo) => void;
  onFallback?: (info: FallbackEventInfo) => void;
}): Promise<{ result: T; modelUsed: string; retriesUsed: number; usedFallback: boolean }> {
  const primaryModel = params.primaryModel || GEMINI_PRIMARY_MODEL;
  const fallbackModel = params.fallbackModel || GEMINI_FALLBACK_MODEL;
  const delays = params.retryDelaysMs || GEMINI_RETRY_DELAYS_MS;
  const sleep = params.sleepFn || defaultSleep;
  const maxTotalMs = params.maxTotalMs ?? 45000;
  const startedAt = Date.now();

  let retriesUsed = 0;
  let lastError: unknown = null;

  // 1. Primary model with up to 3 automatic retries on transient 503 / short-term 429
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const result = await params.invokeModel(primaryModel);
      return { result, modelUsed: primaryModel, retriesUsed, usedFallback: false };
    } catch (err) {
      lastError = err;
      const check = classifyAiError(err);
      const isTimeout = check.statusCode === 504 || check.code === 'AI_TIMEOUT';

      console.warn(
        `[IA:${params.operationLabel}] Fallo en modelo primario (${primaryModel}, intento ${
          attempt + 1
        }/${delays.length + 1}, ${check.code}): ${check.rawMessage}`
      );

      // Non-transient config/API-key/validation error -> fail fast with accurate code
      if (!check.isTransient && !check.isQuotaExhausted && !check.isModelNotFound && !isTimeout) {
        throw new ResilientAiError({
          technicalMessage: check.rawMessage,
          statusCode: check.statusCode || 500,
          code: check.code,
          userMessage: check.userMessage
        });
      }

      // Hard quota exhaustion -> skip sleep retries on same model, try fallback immediately once
      if (check.isQuotaExhausted) {
        break;
      }

      if (check.isTransient && attempt < delays.length) {
        const delayMs = delays[attempt];
        const elapsed = Date.now() - startedAt;
        if (elapsed + delayMs >= maxTotalMs) {
          // Stop sleeping before Vercel 60s limit and move to fallback model
          break;
        }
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

      // Retries exhausted, timeout, or 404 model unavailable -> break to fallback model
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
      const fbCheck = classifyAiError(fallbackErr);
      console.warn(
        `[IA:${params.operationLabel}] Fallo en modelo alternativo (${fallbackModel}, ${fbCheck.code}): ${fbCheck.rawMessage}`
      );
    }
  }

  const finalCheck = classifyAiError(lastError);
  throw new ResilientAiError({
    technicalMessage: finalCheck.rawMessage,
    statusCode: finalCheck.statusCode || 500,
    code: finalCheck.code,
    userMessage: finalCheck.userMessage
  });
}

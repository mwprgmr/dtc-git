export class ApiError extends Error {
  status: number;
  code?: string;
  details?: string;
  hint?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: string,
    hint?: string
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.hint = hint;
  }
}

function extractErrorInfo(
  payload: unknown,
  fallbackStatus: number
): { message: string; code?: string; details?: string; hint?: string } {
  const fallback = `Request failed with status ${fallbackStatus}.`;
  if (!payload) return { message: fallback };
  if (typeof payload === 'string') return { message: payload };

  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const rawError = obj.error;

    if (rawError && typeof rawError === 'object') {
      const nested = rawError as Record<string, unknown>;
      const nestedMsg =
        typeof nested.message === 'string' && nested.message.trim()
          ? nested.message
          : JSON.stringify(nested);
      return {
        message: nestedMsg,
        code: typeof nested.code === 'string' ? nested.code : undefined,
        details: typeof nested.details === 'string' ? nested.details : undefined,
        hint: typeof nested.hint === 'string' ? nested.hint : undefined,
      };
    }

    const message =
      typeof rawError === 'string' && rawError.trim()
        ? rawError
        : typeof obj.message === 'string' && obj.message.trim()
          ? obj.message
          : fallback;

    return {
      message,
      code: typeof obj.code === 'string' ? obj.code : undefined,
      details: typeof obj.details === 'string' ? obj.details : undefined,
      hint: typeof obj.hint === 'string' ? obj.hint : undefined,
    };
  }

  return { message: fallback };
}

export function formatApiError(err: unknown, fallback = 'Unexpected error occurred.'): string {
  if (err instanceof ApiError) {
    const parts = [err.message];
    if (err.code) parts.push(`Code: ${err.code}`);
    if (err.details) parts.push(`Details: ${err.details}`);
    if (err.hint) parts.push(`Hint: ${err.hint}`);
    return parts.join(' · ');
  }
  if (err instanceof Error) {
    return err.message || fallback;
  }
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message.trim()) {
      const parts = [obj.message];
      if (typeof obj.code === 'string' && obj.code) parts.push(`Code: ${obj.code}`);
      if (typeof obj.details === 'string' && obj.details) parts.push(`Details: ${obj.details}`);
      return parts.join(' · ');
    }
    try {
      return JSON.stringify(err);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    accessToken?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const { method = 'GET', accessToken, body } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const info = extractErrorInfo(payload, response.status);
    if (response.status === 503 && info.code === 'SUPABASE_NOT_CONFIGURED') {
      const { dispatchDirectSupabaseApi } = await import('./directSupabaseApi');
      const fallbackResult = await dispatchDirectSupabaseApi(path, method, body);
      if (fallbackResult !== undefined) {
        return fallbackResult as T;
      }
    }
    throw new ApiError(info.message, response.status, info.code, info.details, info.hint);
  }

  return payload as T;
}

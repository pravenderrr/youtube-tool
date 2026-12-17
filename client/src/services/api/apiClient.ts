import { clientEnv } from '../../config/env';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status = 500, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
}

let runtimeYouTubeApiKey = '';

export function setRuntimeYouTubeApiKey(key: string): void {
  runtimeYouTubeApiKey = key.trim();
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export function getErrorMessage(err: unknown, fallback = 'An unexpected error occurred.'): string {
  if (err instanceof ApiError || err instanceof Error) {
    return err.message || fallback;
  }
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (runtimeYouTubeApiKey) {
    headers.set('x-youtube-api-key', runtimeYouTubeApiKey);
  }

  let response: Response;
  try {
    response = await fetch(`${clientEnv.apiBaseUrl}${path}`, {
      ...options,
      headers,
    });
  } catch (err) {
    if (isAbortError(err)) {
      throw err;
    }
    throw new ApiError(
      'Unable to reach the YouTube Tool backend server. Ensure the API is running.',
      0,
      'NETWORK_ERROR'
    );
  }

  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;

  if (!response.ok || !payload.success) {
    throw new ApiError(
      payload.error?.message ?? `Request failed with status ${response.status}`,
      response.status,
      payload.error?.code ?? 'REQUEST_FAILED'
    );
  }

  return payload.data as T;
}

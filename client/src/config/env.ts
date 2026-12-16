/**
 * Frontend environment configuration separated from application code.
 */
export const clientEnv = Object.freeze({
  apiBaseUrl:
    import.meta.env.VITE_API_BASE_URL ??
    (import.meta.env.PROD ? '/api/v1' : 'http://localhost:4000/api/v1'),
  appName: import.meta.env.VITE_APP_NAME ?? 'YouTube Tool',
});

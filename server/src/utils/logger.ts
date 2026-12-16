type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

function formatMessage(level: LogLevel, scope: string, message: string): string {
  const timestamp = new Date().toISOString();
  return `[${timestamp}] [${level}] [${scope}] ${message}`;
}

export const logger = {
  info(scope: string, message: string, meta?: unknown): void {
    console.log(formatMessage('INFO', scope, message), meta ?? '');
  },
  warn(scope: string, message: string, meta?: unknown): void {
    console.warn(formatMessage('WARN', scope, message), meta ?? '');
  },
  error(scope: string, message: string, meta?: unknown): void {
    console.error(formatMessage('ERROR', scope, message), meta ?? '');
  },
};

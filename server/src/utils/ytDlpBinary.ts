import { execFile, spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import YTDlpWrapCtor from 'yt-dlp-wrap';
import { ensureDirSync } from './fileUtils.js';
import { logger } from './logger.js';

const YTDlpWrap = (
  typeof YTDlpWrapCtor === 'function'
    ? YTDlpWrapCtor
    : (YTDlpWrapCtor as unknown as { default: typeof YTDlpWrapCtor.default }).default
) as typeof YTDlpWrapCtor.default;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');
const binDir = path.join(serverRoot, 'bin');
const binaryName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const localBinaryPath = path.join(binDir, binaryName);

let downloadPromise: Promise<string> | null = null;

/**
 * Ensures the yt-dlp binary is available locally (downloading from GitHub Releases on first run if needed).
 */
export async function ensureYtDlpBinary(): Promise<string> {
  if (fs.existsSync(localBinaryPath)) {
    return localBinaryPath;
  }

  if (!downloadPromise) {
    downloadPromise = (async () => {
      ensureDirSync(binDir);
      logger.info('YtDlpBinary', `Downloading yt-dlp binary to ${localBinaryPath}...`);
      await YTDlpWrap.downloadFromGithub(localBinaryPath);
      logger.info('YtDlpBinary', 'yt-dlp binary ready.');
      return localBinaryPath;
    })().finally(() => {
      downloadPromise = null;
    });
  }

  return downloadPromise;
}

export interface YtDlpProgress {
  percent?: number;
  totalSize?: string;
}

/**
 * Spawns yt-dlp directly with `shell: false` (argument array, zero shell interpolation)
 * and parses progress lines from stdout.
 */
export function spawnYtDlp(
  binaryPath: string,
  args: string[],
  onProgress: (prog: YtDlpProgress) => void
): { child: ChildProcess; done: Promise<void> } {
  const child = spawn(binaryPath, ['--newline', ...args], {
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrTail = '';

  const done = new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', (chunk: Buffer) => {
      const lines = chunk.toString('utf8').split(/\r?\n/);
      for (const line of lines) {
        // Example: [download]  42.3% of   123.45MiB at  4.56MiB/s ETA 00:15
        const match = line.match(
          /\[download\]\s+([\d.]+)%\s+of\s+~?\s*([^\s]+)/i
        );
        if (match) {
          onProgress({
            percent: Number.parseFloat(match[1]),
            totalSize: match[2],
          });
        }
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-1000);
    });

    child.on('error', (err) => {
      reject(err);
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        const reason = stderrTail.trim().split(/\r?\n/).pop();
        reject(
          new Error(
            reason
              ? `yt-dlp failed (code ${code}): ${reason}`
              : `yt-dlp exited with code ${code}`
          )
        );
      }
    });
  });

  return { child, done };
}

/**
 * Terminates a child process and its descendant tree (e.g. spawned ffmpeg.exe on Windows)
 * without using shell interpolation.
 */
export function killProcessTree(child: ChildProcess | undefined): void {
  if (!child || child.pid === undefined) return;
  const pid = child.pid;

  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(pid), '/T', '/F'], { shell: false }, () => {
      // Ignore errors if process already exited
    });
    return;
  }

  try {
    child.kill('SIGKILL');
  } catch {
    // Ignore errors if already exited
  }
}

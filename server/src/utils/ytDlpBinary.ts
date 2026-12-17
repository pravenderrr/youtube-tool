import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import YTDlpWrapCtor from 'yt-dlp-wrap';
import { ensureDirSync } from './fileUtils.js';
import { logger } from './logger.js';

// Handle CJS/ESM interop under NodeNext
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

export { YTDlpWrap };

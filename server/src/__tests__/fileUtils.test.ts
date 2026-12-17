import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { ValidationError } from '../utils/errors.js';
import {
  assertPathInsideDir,
  getUniqueFilePath,
  sanitizeFilename,
} from '../utils/fileUtils.js';

describe('fileUtils', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-tool-test-'));

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  describe('sanitizeFilename', () => {
    it('strips illegal characters, control chars, and leading/trailing dots', () => {
      expect(sanitizeFilename('  ../My <Video>: "Test"?* \n ')).toBe('My Video Test');
      expect(sanitizeFilename('..')).toBe('youtube-video');
      expect(sanitizeFilename('.')).toBe('youtube-video');
      expect(sanitizeFilename('   ')).toBe('youtube-video');
    });

    it('prefixes Windows reserved device names', () => {
      expect(sanitizeFilename('CON')).toBe('_CON');
      expect(sanitizeFilename('nul')).toBe('_nul');
      expect(sanitizeFilename('COM1')).toBe('_COM1');
      expect(sanitizeFilename('LPT9')).toBe('_LPT9');
    });

    it('enforces maxLength', () => {
      const longTitle = 'A'.repeat(200);
      expect(sanitizeFilename(longTitle, 50).length).toBeLessThanOrEqual(50);
    });
  });

  describe('assertPathInsideDir', () => {
    it('allows paths strictly inside baseDir and rejects traversal attempts', () => {
      const valid = assertPathInsideDir(tempRoot, path.join(tempRoot, 'sub', 'video.mp4'));
      expect(valid).toBe(path.resolve(tempRoot, 'sub', 'video.mp4'));

      expect(() =>
        assertPathInsideDir(tempRoot, path.join(tempRoot, '..', 'outside.mp4'))
      ).toThrow(ValidationError);

      expect(() => assertPathInsideDir(tempRoot, tempRoot)).toThrow(ValidationError);
    });
  });

  describe('getUniqueFilePath', () => {
    it('generates non-colliding paths inside target dir', () => {
      const first = getUniqueFilePath(tempRoot, 'Sample Video', 'mp4');
      expect(first.endsWith('Sample Video.mp4')).toBe(true);
      fs.writeFileSync(first, 'test');

      const second = getUniqueFilePath(tempRoot, 'Sample Video', 'mp4');
      expect(second.endsWith('Sample Video (1).mp4')).toBe(true);
    });
  });
});

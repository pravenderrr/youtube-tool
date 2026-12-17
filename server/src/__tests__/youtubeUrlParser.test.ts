import { describe, expect, it } from 'vitest';
import { ValidationError } from '../utils/errors.js';
import {
  classifyYouTubeUrl,
  parseChannelInput,
  parsePlaylistId,
  parseVideoId,
} from '../utils/youtubeUrlParser.js';

describe('youtubeUrlParser', () => {
  describe('parseVideoId', () => {
    it('extracts ID from raw 11-char ID, watch URL, youtu.be, shorts, embed, and live URLs', () => {
      expect(parseVideoId('NSbIhZTRYDg')).toBe('NSbIhZTRYDg');
      expect(parseVideoId('https://www.youtube.com/watch?v=NSbIhZTRYDg&t=42s')).toBe('NSbIhZTRYDg');
      expect(parseVideoId('https://youtu.be/NSbIhZTRYDg?si=abc')).toBe('NSbIhZTRYDg');
      expect(parseVideoId('https://www.youtube.com/shorts/NSbIhZTRYDg')).toBe('NSbIhZTRYDg');
      expect(parseVideoId('https://www.youtube.com/embed/NSbIhZTRYDg')).toBe('NSbIhZTRYDg');
      expect(parseVideoId('https://www.youtube.com/live/NSbIhZTRYDg')).toBe('NSbIhZTRYDg');
    });

    it('rejects empty, oversized, non-YouTube hosts, and javascript/file schemes', () => {
      expect(() => parseVideoId('')).toThrow(ValidationError);
      expect(() => parseVideoId('https://evil.com/watch?v=NSbIhZTRYDg')).toThrow(ValidationError);
      expect(() => parseVideoId('javascript:alert(1)')).toThrow(ValidationError);
      expect(() => parseVideoId('a'.repeat(2050))).toThrow(ValidationError);
    });
  });

  describe('parsePlaylistId', () => {
    it('extracts ID from raw PL... ID and playlist URLs', () => {
      expect(parsePlaylistId('PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')).toBe(
        'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf'
      );
      expect(
        parsePlaylistId('https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')
      ).toBe('PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
    });

    it('rejects invalid playlist URLs and disallowed hosts', () => {
      expect(() => parsePlaylistId('')).toThrow(ValidationError);
      expect(() => parsePlaylistId('https://notyoutube.com/playlist?list=PL123')).toThrow(ValidationError);
      expect(() => parsePlaylistId('https://www.youtube.com/watch?v=NSbIhZTRYDg')).toThrow(ValidationError);
    });
  });

  describe('parseChannelInput', () => {
    it('parses UC... IDs, @handles, /channel/, /user/, and /c/ URLs', () => {
      expect(parseChannelInput('UC_x5XG1OV2P6uZZ5FSM9Ttw')).toEqual({
        type: 'id',
        value: 'UC_x5XG1OV2P6uZZ5FSM9Ttw',
      });
      expect(parseChannelInput('@mkbhd')).toEqual({
        type: 'handle',
        value: '@mkbhd',
      });
      expect(parseChannelInput('https://www.youtube.com/@mkbhd/videos')).toEqual({
        type: 'handle',
        value: '@mkbhd',
      });
      expect(
        parseChannelInput('https://www.youtube.com/channel/UC_x5XG1OV2P6uZZ5FSM9Ttw')
      ).toEqual({
        type: 'id',
        value: 'UC_x5XG1OV2P6uZZ5FSM9Ttw',
      });
      expect(parseChannelInput('https://www.youtube.com/user/GoogleDevelopers')).toEqual({
        type: 'username',
        value: 'GoogleDevelopers',
      });
      expect(parseChannelInput('https://www.youtube.com/c/Veritasium')).toEqual({
        type: 'custom',
        value: 'Veritasium',
      });
    });

    it('rejects disallowed hosts and empty inputs', () => {
      expect(() => parseChannelInput('   ')).toThrow(ValidationError);
      expect(() => parseChannelInput('https://attacker.example/@mkbhd')).toThrow(ValidationError);
    });
  });

  describe('classifyYouTubeUrl', () => {
    it('classifies watch, youtu.be, shorts, live, embed, mobile, and music video URLs (with or without https://)', () => {
      expect(classifyYouTubeUrl('  youtube.com/watch?v=NSbIhZTRYDg&si=track123&pp=yg  ')).toEqual({
        kind: 'video',
        videoId: 'NSbIhZTRYDg',
      });
      expect(classifyYouTubeUrl('https://youtu.be/NSbIhZTRYDg?si=abc')).toEqual({
        kind: 'video',
        videoId: 'NSbIhZTRYDg',
      });
      expect(classifyYouTubeUrl('https://www.youtube.com/shorts/NSbIhZTRYDg?feature=share')).toEqual({
        kind: 'video',
        videoId: 'NSbIhZTRYDg',
        isShort: true,
      });
      expect(classifyYouTubeUrl('https://m.youtube.com/live/NSbIhZTRYDg')).toEqual({
        kind: 'video',
        videoId: 'NSbIhZTRYDg',
      });
      expect(classifyYouTubeUrl('https://www.youtube.com/embed/NSbIhZTRYDg')).toEqual({
        kind: 'video',
        videoId: 'NSbIhZTRYDg',
      });
      expect(classifyYouTubeUrl('https://music.youtube.com/watch?v=NSbIhZTRYDg')).toEqual({
        kind: 'video',
        videoId: 'NSbIhZTRYDg',
      });
    });

    it('includes playlistId for real playlists alongside v= and ignores RD Mix/Radio IDs', () => {
      expect(
        classifyYouTubeUrl('https://www.youtube.com/watch?v=NSbIhZTRYDg&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')
      ).toEqual({
        kind: 'video',
        videoId: 'NSbIhZTRYDg',
        playlistId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf',
      });

      expect(
        classifyYouTubeUrl('https://www.youtube.com/watch?v=NSbIhZTRYDg&list=RDNSbIhZTRYDg&start_radio=1')
      ).toEqual({
        kind: 'video',
        videoId: 'NSbIhZTRYDg',
      });
    });

    it('classifies playlist URLs and raw playlist IDs', () => {
      expect(
        classifyYouTubeUrl('music.youtube.com/playlist?list=OLAK5uy_k1234567890&si=xyz')
      ).toEqual({
        kind: 'playlist',
        playlistId: 'OLAK5uy_k1234567890',
      });
      expect(classifyYouTubeUrl('PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')).toEqual({
        kind: 'playlist',
        playlistId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf',
      });
    });

    it('classifies all channel formats including raw @handles and sub-tabs', () => {
      expect(classifyYouTubeUrl('@mkbhd')).toEqual({
        kind: 'channel',
        identifier: '@mkbhd',
        identifierType: 'handle',
      });
      for (const tab of ['', '/videos', '/shorts', '/streams', '/playlists']) {
        expect(classifyYouTubeUrl(`https://www.youtube.com/@mkbhd${tab}`)).toEqual({
          kind: 'channel',
          identifier: '@mkbhd',
          identifierType: 'handle',
        });
      }
      expect(
        classifyYouTubeUrl('https://www.youtube.com/channel/UC_x5XG1OV2P6uZZ5FSM9Ttw')
      ).toEqual({
        kind: 'channel',
        identifier: 'UC_x5XG1OV2P6uZZ5FSM9Ttw',
        identifierType: 'id',
      });
      expect(classifyYouTubeUrl('youtube.com/c/Veritasium')).toEqual({
        kind: 'channel',
        identifier: 'Veritasium',
        identifierType: 'custom',
      });
      expect(classifyYouTubeUrl('https://www.youtube.com/user/GoogleDevelopers')).toEqual({
        kind: 'channel',
        identifier: 'GoogleDevelopers',
        identifierType: 'user',
      });
    });

    it('rejects invalid, non-YouTube, and malicious URLs', () => {
      expect(() => classifyYouTubeUrl('')).toThrow(ValidationError);
      expect(() => classifyYouTubeUrl('https://evil.com/watch?v=NSbIhZTRYDg')).toThrow(ValidationError);
      expect(() => classifyYouTubeUrl('javascript:alert(1)')).toThrow(ValidationError);
      expect(() => classifyYouTubeUrl('file:///etc/passwd')).toThrow(ValidationError);
      expect(() => classifyYouTubeUrl('x'.repeat(2050))).toThrow(ValidationError);
    });
  });
});

import { describe, expect, it } from 'vitest';
import type { ApiMessage } from '../../../api/types';
import { chapters, clock, eligible, findMatches, peaks, timedWords } from './voiceIndex';

const words = ['Всё', 'готово.', 'Friday,', 'morning!', 'Friday', 'night.'].map(
  (text, i) => ({ text, start: i, end: i + 0.6 }),
);
const msg = { chatId: '4', id: 5, content: { voice: { duration: 7, size: 6000 } } } as ApiMessage;

describe('voice search', () => {
  it('keeps duplicate hits with original offsets', () => {
    expect(findMatches(words, 'fri').map((hit) => words[hit.first].start)).toEqual([2, 4]);
  });
  it('matches phrases and folded Cyrillic', () => {
    expect(findMatches(words, 'FRIDAY mor')).toEqual([{ from: 2, to: 3, first: 2, last: 3 }]);
    expect(findMatches(words, 'все')[0].first).toBe(0);
    expect(findMatches(words, 'day')).toEqual([]);
    expect(findMatches(words, '...')).toEqual([]);
  });
  it('groups on silence and punctuation', () => {
    expect(chapters(words)).toHaveLength(3);
    expect(chapters([words[0], words[3]])).toHaveLength(2);
    expect(chapters([])).toEqual([]);
  });
  it('does not seek to missing or unreliable offsets', () => {
    expect(timedWords([{ text: 'a' }, { ...words[0], start: NaN }, { ...words[1], end: 0 }])).toEqual([]);
    expect(clock(79.9)).toBe('1:19');
  });
  it('skips protected, one-time, unplayed and cross-chat messages', () => {
    expect(eligible(msg, '4')).toBe(true);
    expect(eligible(msg, '5')).toBe(false);
    for (const change of [{ isProtected: true }, { ttlPeriod: 300 }, { isDeleting: true }, { isMediaUnread: true },
      { content: { ...msg.content, ttlSeconds: 1 } }, { isForwardingAllowed: false }]) {
      expect(eligible({ ...msg, ...change }, '4')).toBe(false);
    }
  });
  it('decodes Telegram five-bit samples', () => {
    expect(peaks([0xff, 0xff, 0xff, 0xff, 0xff])).toEqual([31, 31, 31, 31]);
  });
});

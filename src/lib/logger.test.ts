import { Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { createLogger } from './logger';

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  return { lines, stream };
}

describe('logger (ADR-013, NFR-008)', () => {
  it('writes JSON lines with ISO time, level label and service', () => {
    process.env.LOG_LEVEL = 'info';
    const { lines, stream } = capture();
    createLogger(stream).info({ event: 'test.event', requestId: 'r1' });
    const entry = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(entry).toMatchObject({ event: 'test.event', requestId: 'r1', level: 'info', service: 'msq' });
    expect(String(entry.time)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    process.env.LOG_LEVEL = 'silent';
  });

  it('redacts content, credentials and personal fields even if passed by mistake', () => {
    process.env.LOG_LEVEL = 'info';
    const { lines, stream } = capture();
    createLogger(stream).info({
      event: 'x',
      content: 'confidential message',
      email: 'owner@example.test',
      apiKey: 'sk-123',
      nested: { text: 'kb text', password: 'p' },
      headers: { authorization: 'Bearer abc', cookie: 'msq_session=1' },
    });
    const out = lines.join('');
    for (const leaked of [
      'confidential message',
      'owner@example.test',
      'sk-123',
      'kb text',
      'Bearer abc',
      'msq_session',
    ]) {
      expect(out).not.toContain(leaked);
    }
    expect(out).toContain('[redacted]');
    process.env.LOG_LEVEL = 'silent';
  });

  it('respects LOG_LEVEL', () => {
    process.env.LOG_LEVEL = 'silent';
    const { lines, stream } = capture();
    createLogger(stream).error({ event: 'quiet' });
    expect(lines).toEqual([]);
  });
});

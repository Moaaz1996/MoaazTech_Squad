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

describe('CR-017 RULE-094 log redaction of codes and tokens', () => {
  it('TC-351 one-time codes, OTP fields and provider tokens are redacted; error codes stay readable', () => {
    process.env.LOG_LEVEL = 'info';
    const { lines, stream } = capture();
    const log = createLogger(stream);
    log.info({
      event: 'x',
      code: '739214',
      otp: '123456',
      challengeToken: 't',
      access_token: 'a',
      email_data: { token: '1' },
    });
    log.info({ event: 'y', code: 'MFA_CODE_INVALID' });
    log.info({ event: 'z', nested: { code: '739214', hashed_token: 'h' } });
    const all = lines.join('');
    expect(all).not.toContain('739214');
    expect(all).not.toContain('123456');
    expect(all).toContain('"code":"MFA_CODE_INVALID"');
    expect(JSON.parse(lines[0]!)).toMatchObject({
      code: '[redacted]',
      otp: '[redacted]',
      email_data: '[redacted]',
    });
    expect(JSON.parse(lines[2]!).nested).toEqual({ code: '[redacted]', hashed_token: '[redacted]' });
  });
});

describe('CR-018 B3b security review: SEC-038 log redaction of the new password fields', () => {
  it('SEC-038 the confirm value, the save token and the sealed copy are redacted even if passed by mistake', () => {
    process.env.LOG_LEVEL = 'info';
    const { lines, stream } = capture();
    const typed = ['Confirm', '-', 'Value', '7', 'X'].join('');
    const token = ['save', 'token', 'value'].join('-');
    const sealed = ['sealed', 'copy', 'bytes'].join('-');
    createLogger(stream).info({
      event: 'x',
      confirmPassword: typed,
      body: undefined,
      nested: { saveToken: token, pending_password: sealed, pendingPassword: sealed, sealedPassword: sealed },
    });
    const all = lines.join('');
    for (const leaked of [typed, token, sealed]) expect(all).not.toContain(leaked);
    process.env.LOG_LEVEL = 'silent';
  });
});

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { BACKGROUND_REQUESTS, countsAsActivity, idlePhase, needsPing } from './session-activity';

const at = (p: string) => new URL(`https://msq.test${p}`);
const id = '3f0f2f5e-7c5a-4a58-9f60-0a7f3d1c2b11';

describe('US-105 RULE-065 SEC-082 which requests keep a session awake', () => {
  it.each([
    ['POST', '/api/v1/realtime/token'],
    ['GET', '/api/v1/notifications?unread=true&limit=100'],
    ['GET', '/api/v1/channels'],
    ['GET', `/api/v1/threads/${id}/messages?limit=50`],
    ['GET', `/api/v1/meetings/${id}`],
    ['GET', `/api/v1/privacy/exports/${id}`],
  ])('%s %s is background work', (method, url) => {
    expect(countsAsActivity(method, at(url))).toBe(false);
  });

  it.each([
    ['GET', '/api/v1/me'],
    ['POST', '/api/v1/notifications/read-all'],
    ['GET', `/api/v1/threads/${id}/messages?limit=50&cursor=abc`],
    ['POST', `/api/v1/threads/${id}/messages`],
    ['PATCH', `/api/v1/meetings/${id}`],
    ['GET', `/api/v1/privacy/exports/${id}/download`],
    ['GET', '/en/chat'],
  ])('%s %s is the person', (method, url) => {
    expect(countsAsActivity(method, at(url))).toBe(true);
  });

  it('every request a component repeats on a timer is in the closed list', () => {
    // A new polling component must add its request here on purpose; this lists the files that own a timer.
    const dir = path.resolve(import.meta.dirname, '../components');
    const polling = readdirSync(dir)
      .filter((f) => f.endsWith('.tsx'))
      .filter((f) =>
        /setInterval\([^;]*?(?:api<|api\(|refresh\(|tick\()/su.test(readFileSync(path.join(dir, f), 'utf8')),
      )
      .sort();
    expect(polling).toEqual([
      'meeting-screens.tsx',
      'password-save-status.tsx', // API-129, public: no session involved
      'privacy-centre.tsx',
      'telegram-settings.tsx',
      'thread-view.tsx',
    ]);
    expect(BACKGROUND_REQUESTS).toHaveLength(6);
  });
});

describe('ADR-038 §2 what the page shows before the end', () => {
  const idle = 30 * 60_000;
  it('RULE-065 warns two minutes before the end, then ends', () => {
    expect(idlePhase(0, idle - 120_001, idle)).toBe('awake');
    expect(idlePhase(0, idle - 120_000, idle)).toBe('warning');
    expect(idlePhase(0, idle - 1, idle)).toBe('warning');
    expect(idlePhase(0, idle, idle)).toBe('ended');
  });

  it('RULE-065 typing for a long time tells the server every five minutes, not at every key', () => {
    expect(needsPing(0, 299_999, idle)).toBe(false);
    expect(needsPing(0, 300_000, idle)).toBe(true);
  });
});

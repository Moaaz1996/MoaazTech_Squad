import { beforeEach, describe, expect, it } from 'vitest';

import {
  FakeBotService,
  SERVICE_URL,
  TEAMS_APP,
  type TokenOptions,
} from '../../../tests/support/fake-bot-service';
import { allowedServiceUrl } from './connector';
import { TeamsVerifier } from './verify';

const now = new Date('2026-12-01T09:00:00Z');
let service: FakeBotService;
let verifier: TeamsVerifier;
beforeEach(() => {
  service = new FakeBotService();
  verifier = new TeamsVerifier({ appId: TEAMS_APP.TEAMS_APP_ID, fetch: service.fetch(), now: () => now });
});
const check = async (options: Partial<TokenOptions> = {}) =>
  verifier.verify(`Bearer ${await service.token({ now, ...options })}`);
const refused = { ok: false, retry: false };

describe('US-171 TC-573 SEC-105 only Microsoft can call the Teams webhook', () => {
  it('accepts a token of the bot service for our app and tells the signed address', async () => {
    expect(await check()).toEqual({ ok: true, serviceUrl: SERVICE_URL });
  });

  it('refuses no token, another key, issuer or app, an old one, and one without an address', async () => {
    expect(await verifier.verify(null)).toEqual(refused);
    expect(await verifier.verify('Basic abc')).toEqual(refused);
    expect(await verifier.verify('Bearer not.a.token')).toEqual(refused);
    expect(await check({ foreignKey: true })).toEqual(refused);
    expect(await check({ issuer: 'https://evil.test' })).toEqual(refused);
    expect(await check({ audience: 'another-app' })).toEqual(refused);
    expect(await check({ expiresIn: -301 })).toEqual(refused);
    expect(await check({ serviceUrl: null })).toEqual(refused);
  });

  it('refuses a token without a signature and one signed with a shared secret', async () => {
    const [, payload] = (await service.token({ now })).split('.');
    const head = (alg: string) =>
      Buffer.from(JSON.stringify({ alg, kid: 'bot-key-1' })).toString('base64url');
    expect(await verifier.verify(`Bearer ${head('none')}.${payload}.`)).toEqual(refused);
    expect(await verifier.verify(`Bearer ${head('HS256')}.${payload}.AAAA`)).toEqual(refused);
  });

  it('refuses a key that is not meant for Teams', async () => {
    service.endorsements = ['webchat'];
    expect(await check()).toEqual(refused);
  });

  it('asks for a new delivery while the keys cannot be read', async () => {
    service.keysDown = true;
    expect(await check()).toEqual({ ok: false, retry: true });
  });

  it('our key goes only to the hosts of Microsoft', () => {
    expect(allowedServiceUrl(SERVICE_URL)).not.toBeNull();
    for (const url of [
      'http://smba.trafficmanager.net/emea/',
      'https://smba.trafficmanager.net.evil.test/',
      'https://smba.trafficmanager.net@evil.test/',
      'https://smba.trafficmanager.net:8443/',
      'https://evil.test/?smba.trafficmanager.net',
      'not a url',
    ])
      expect(allowedServiceUrl(url)).toBeNull();
  });
});

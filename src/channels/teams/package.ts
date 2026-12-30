import { zipSync, strToU8 } from 'fflate';

import { COLOR_ICON, OUTLINE_ICON } from './icons';

/**
 * API-270 (ADR-050): the app package that a company's administrator uploads in the Teams admin center: a manifest and two
 * icons. The same for every customer; it holds no secret, only the public id of our app. Manifest schema 1.28.
 */
export function teamsManifest(appId: string, appUrl: string) {
  const url = new URL(appUrl);
  const page = (path: string) => `${url.origin}/en/${path}`;
  return {
    $schema: 'https://developer.microsoft.com/json-schemas/teams/v1.28/MicrosoftTeams.schema.json',
    manifestVersion: '1.28',
    version: '1.0.0',
    id: appId,
    developer: {
      name: 'MoaazTech',
      websiteUrl: `${url.origin}/en`,
      privacyUrl: page('privacy'),
      termsOfUseUrl: page('terms'),
    },
    name: { short: 'MoaazTech Squad', full: 'MoaazTech Squad: your AI agents' },
    description: {
      short: 'Chat with your AI agents from MoaazTech Squad.',
      full:
        'Ask the AI agents of your MoaazTech Squad account, and get your reminders and reports in Teams. You need an account at ' +
        'MoaazTech Squad and link it once with a code. Answers are made by AI and can be wrong: check what is important. ' +
        'The app works in the private chat only.',
    },
    icons: { color: 'color.png', outline: 'outline.png' },
    accentColor: '#4F46E5',
    bots: [
      {
        botId: appId,
        scopes: ['personal'],
        supportsFiles: false,
        isNotificationOnly: false,
        commandLists: [
          { scopes: ['personal'], commands: [{ title: 'help', description: 'What the app can do' }] },
        ],
      },
    ],
    validDomains: [url.hostname],
  };
}

export function teamsPackage(appId: string, appUrl: string): Uint8Array<ArrayBuffer> {
  const png = (base64: string) => new Uint8Array(Buffer.from(base64, 'base64'));
  const zip = zipSync({
    'manifest.json': strToU8(JSON.stringify(teamsManifest(appId, appUrl), null, 2)),
    'color.png': png(COLOR_ICON),
    'outline.png': png(OUTLINE_ICON),
  });
  return new Uint8Array(zip);
}

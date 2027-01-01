const AREAS = {
  chat: ['threads', 'messages', 'chat', 'realtime', 'speech', 'agent.reply'],
  knowledge: ['kb', 'documents', 'document', 'knowledge', 'trash', 'memories', 'memory'],
  sign_in: [
    'auth',
    'sign-in',
    'sign-up',
    'setup',
    'forgot-password',
    'change-password',
    'invitations',
    'choose-account',
  ],
  account: ['account', 'accounts', 'me', 'settings', 'privacy', 'activity-log', 'usage'],
  ai: ['ai'],
  agents: ['agents', 'skills'],
  coordinator: ['coordinator', 'my-day', 'agenda', 'day-cards', 'tasks', 'reminders', 'reminder', 'calendar'],
  meetings: ['meetings', 'meeting'],
  reports: ['daily-reports', 'reports', 'report'],
  tracking: ['scheduled-tasks', 'scheduled_task'],
  notices: [
    'notifications',
    'notification',
    'channels',
    'apps',
    'app-actions',
    'webhooks',
    'telegram',
    'email',
  ],
  portal: ['admin', 'staff'],
  system: ['internal', 'health', 'maintenance'],
} as const;
export type ErrorArea = keyof typeof AREAS | 'other';

/** RULE-125: the part of the product behind an entry of the log: `POST /threads/{threadId}/messages` is the chat. */
export function errorArea(action: string): ErrorArea {
  const job = action.startsWith('job:');
  const [first] = action
    .replace(/^page:|^job:|^[A-Z]+ /, '')
    .replace(/^\//, '')
    .split(job ? '.' : '/');
  const found = Object.entries(AREAS).find(([, names]) => (names as readonly string[]).includes(first ?? ''));
  return (found?.[0] as ErrorArea | undefined) ?? (action === 'page:/' ? 'chat' : 'other');
}

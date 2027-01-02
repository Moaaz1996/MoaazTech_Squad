import type { ReactNode, SVGProps } from 'react';

/**
 * CR-011 (design-system.md §7, §8): the small line icons of the app shell, inline SVG in `currentColor` so they
 * follow the text colour of either theme. Decorative: the link or button next to them carries the name.
 */
export type IconName =
  | 'eye'
  | 'eyeOff'
  | 'home'
  | 'chat'
  | 'coordinator'
  | 'reports'
  | 'tracking'
  | 'meetings'
  | 'knowledge'
  | 'agents'
  | 'usage'
  | 'trash'
  | 'notifications'
  | 'settings'
  | 'ai'
  | 'menu'
  | 'close'
  | 'chevron'
  | 'chevronUp'
  | 'profile'
  | 'people'
  | 'security'
  | 'signOut'
  | 'check'
  | 'info'
  | 'alert'
  | 'plus'
  | 'search'
  | 'send'
  | 'attach'
  | 'file'
  | 'clock'
  | 'calendar'
  | 'edit'
  | 'archive'
  | 'restore'
  | 'inbox'
  | 'arrowBack'
  | 'sortAscending'
  | 'sortDescending'
  | 'sortNone'
  | 'pin'
  | 'download';

const PATHS: Record<IconName, ReactNode> = {
  download: <path d="M12 4v11M7.5 11 12 15.5l4.5-4.5M5 19.5h14" />,
  home: <path d="M4 11.5 12 5l8 6.5M6.5 10v9.5h11V10M10 19.5v-5h4v5" />,
  chat: <path d="M4 5h16v11H8l-4 4z" />,
  coordinator: (
    <>
      <circle cx="12" cy="7" r="2.5" />
      <circle cx="5.5" cy="17" r="2.5" />
      <circle cx="18.5" cy="17" r="2.5" />
      <path d="M10.8 9.2 6.7 14.8M13.2 9.2l4.1 5.6M8 17h8" />
    </>
  ),
  reports: <path d="M5 20V10M12 20V4M19 20v-7" />,
  tracking: (
    <>
      <circle cx="12" cy="13" r="7" />
      <path d="M12 9.5V13l2.5 2M9.5 3.5h5" />
    </>
  ),
  meetings: (
    <>
      <rect x="9" y="3.5" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
    </>
  ),
  knowledge: (
    <>
      <path d="M5 4h10l4 4v12H5z" />
      <path d="M15 4v4h4M8.5 12.5h7M8.5 16h5" />
    </>
  ),
  agents: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19.5c.8-3.4 3.2-5.2 6-5.2s5.2 1.8 6 5.2M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.6c1.8.6 3 2.3 3.5 4.9" />
    </>
  ),
  usage: (
    <>
      <path d="M4 19.5h16" />
      <path d="M4 15.5 9 10l3.5 3.5L20 6" />
      <path d="M15.5 6H20v4.5" />
    </>
  ),
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />,
  notifications: <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
    </>
  ),
  ai: <path d="M12 3.5 13.8 10 20.5 12l-6.7 2L12 20.5 10.2 14 3.5 12l6.7-2zM18.5 3.5v3M17 5h3" />,
  menu: <path d="M4 6.5h16M4 12h16M4 17.5h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  chevronUp: <path d="M7 14l5-5 5 5" />,
  profile: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c1-4 4-6 7-6s6 2 7 6" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19c.8-3.4 3-5 5.5-5s4.7 1.6 5.5 5M15.5 5.8a3 3 0 0 1 0 5.4M17 14.3c1.8.6 3 2.2 3.5 4.7" />
    </>
  ),
  security: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2.5" />
    </>
  ),
  signOut: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8v.2" />
    </>
  ),
  alert: <path d="M12 4 21 19.5H3zM12 10v4.5M12 17.2v.2" />,
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  send: <path d="M4 12 20 4l-4 16-4-6.5zM12 13.5 20 4" />,
  attach: (
    <path d="M19 11.5 12 18.5a4.5 4.5 0 0 1-6.4-6.4l7.4-7.4a3 3 0 0 1 4.2 4.2l-7.3 7.3a1.5 1.5 0 0 1-2.1-2.1L14.5 7.5" />
  ),
  file: (
    <>
      <path d="M6 3.5h8l4 4v13H6z" />
      <path d="M14 3.5v4h4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  edit: <path d="M5 19h3.5L19 8.5 15.5 5 5 15.5zM13.5 7l3.5 3.5" />,
  archive: (
    <>
      <rect x="3.5" y="4.5" width="17" height="4.5" rx="1" />
      <path d="M5 9v10.5h14V9M10 13h4" />
    </>
  ),
  restore: <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4.5V9H9" />,
  inbox: <path d="M4 13.5 6.5 5h11l2.5 8.5V19H4zM4 13.5h4.5l1.5 2.5h4l1.5-2.5H20" />,
  arrowBack: <path d="M15 6l-6 6 6 6" />,
  // CR-012 (design-system.md §8.2): up = ascending, down = descending, the same in both languages.
  sortAscending: <path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" />,
  sortDescending: <path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" />,
  sortNone: <path d="M8.5 9.5 12 6l3.5 3.5M8.5 14.5 12 18l3.5-3.5" />,
  // Show or hide a password: the open eye shows it, the crossed eye hides it again.
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
      <path d="M4 20 20 4" />
    </>
  ),
  // CR-012 pinned conversations (RULE-080): a push pin.
  pin: <path d="M9 4h6l-1 5 3.5 3.5h-11L10 9zM12 12.5V20" />,
};

export function Icon({
  name,
  size = 20,
  className = '',
  ...rest
}: { name: IconName; size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`.trim()}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}

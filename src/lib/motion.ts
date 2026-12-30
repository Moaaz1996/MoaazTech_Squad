/**
 * CR-034 (FR-188, RULE-171): movement in the app, on or off per device. Without a choice it is on, and the wish of the device for
 * less movement always wins (CSS, styles/motion.css). Not sensitive, so not HttpOnly: the browser writes it.
 */
export const MOTION_COOKIE = 'msq_motion';
export type MotionChoice = 'on' | 'off';

export const parseMotion = (value: string | undefined | null): MotionChoice =>
  value === 'off' ? 'off' : 'on';

export function serializeMotionCookie(
  motion: MotionChoice,
  { secure = false }: { secure?: boolean } = {},
): string {
  return `${MOTION_COOKIE}=${motion}; Path=/; Max-Age=${365 * 24 * 60 * 60}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

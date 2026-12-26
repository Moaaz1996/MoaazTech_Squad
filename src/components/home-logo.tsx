import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';

import { SESSION_COOKIE } from '@/lib/cookies';
import { Link } from '@/lib/i18n/navigation';

import { Logo } from './ui/logo';

/**
 * CR-031 (EC-325): the logo of the pages for people who are not signed in opens the landing page. With the cookie of an ended
 * session the bare address would lead back to the sign-in, so the link asks for the page (next.config.ts).
 */
export async function HomeLogo({ signedIn = false }: { signedIn?: boolean }) {
  const t = await getTranslations('app');
  const ended = !signedIn && (await cookies()).has(SESSION_COOKIE);
  return (
    <Link href={ended ? '/?home=1' : '/'} prefetch={false} aria-label={t('home')}>
      <Logo size={44} />
    </Link>
  );
}

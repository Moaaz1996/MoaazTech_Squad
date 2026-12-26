import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';

import { SESSION_COOKIE } from '@/lib/cookies';
import { Link } from '@/lib/i18n/navigation';

import { Logo } from './ui/logo';

/**
 * CR-031 (EC-325): the logo of the pages for people who are not signed in opens the landing page. With the cookie of an ended
 * session the bare address would lead back to the sign-in, so the way goes over `/home`, which takes that cookie away.
 */
export async function HomeLogo({ signedIn = false }: { signedIn?: boolean }) {
  const label = (await getTranslations('app'))('home');
  if (!signedIn && (await cookies()).has(SESSION_COOKIE))
    return (
      <a href={`/${await getLocale()}/home`} aria-label={label}>
        <Logo size={44} />
      </a>
    );
  return (
    <Link href="/" prefetch={false} aria-label={label}>
      <Logo size={44} />
    </Link>
  );
}

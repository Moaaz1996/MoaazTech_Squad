import type { ReactNode } from 'react';

import { LanguageSwitch } from './language-switch';
import { CARD } from './ui/card';
import { Logo } from './ui/logo';

/** The frame of the pages outside the app shell (invitation, choose an account): logo, language and one card. */
export function SignedOutFrame({
  title,
  intro,
  testId,
  logo = <Logo size={44} />,
  children,
}: {
  title: ReactNode;
  intro?: ReactNode;
  testId?: string;
  /** The invitation, which everybody can open, puts the link to the home page here. */
  logo?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-[radial-gradient(60rem_30rem_at_50%_-10%,var(--accent-soft),transparent_70%)]">
      <header className="mx-auto flex max-w-md items-center justify-between px-4 pt-6">
        <p>{logo}</p>
        <LanguageSwitch />
      </header>
      <main id="main" className="mx-auto max-w-md px-4 py-8 sm:py-12">
        <div className={`${CARD} animate-card-in p-6 sm:p-8`} data-testid={testId}>
          <h1 className="font-display text-2xl leading-8 font-bold break-words">{title}</h1>
          {intro ? <p className="mt-1 text-sm text-mute">{intro}</p> : null}
          {children}
        </div>
      </main>
    </div>
  );
}

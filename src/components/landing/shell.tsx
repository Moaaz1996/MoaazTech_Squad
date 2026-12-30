'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { Link } from '@/lib/i18n/navigation';

import { Logo } from '../ui/logo';
import { BackToTop } from './back-to-top';
import { Footer } from './footer';
import { MotionContext, useMotionAllowed } from './motion';
import { OtherLanguage } from './other-language';
import { MainButton } from './parts';

/** A link inside the page moves the page; the address stays clean (owner, 2026-12-26). Without scripts it works as a normal link. */
function moveToPart(event: MouseEvent): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  const part = link && document.getElementById(link.hash.slice(1));
  if (!part) return;
  event.preventDefault();
  if (part.id === 'main') window.scrollTo({ top: 0 });
  else part.scrollIntoView();
  // The keyboard goes on from there.
  part.tabIndex = -1;
  part.focus({ preventScroll: true });
}

/** `home`: the landing page itself; the others are the pages next to it (CR-033). */
export type PublicPage = 'home' | 'prices' | 'demo';

/** What the public pages share: header, footer, movement and its pause button (CR-029, CR-033). */
export function PublicShell({
  page,
  signUpOpen,
  contactEmail,
  children,
}: {
  page: PublicPage;
  signUpOpen: boolean;
  contactEmail: string | null;
  children: ReactNode;
}) {
  const t = useTranslations('landing');
  const shell = useTranslations('shell');
  const app = useTranslations('app');
  const allowed = useMotionAllowed();
  const [paused, setPaused] = useState(false);
  const state = useMemo(() => ({ motion: allowed, running: allowed && !paused }), [allowed, paused]);

  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    element?.addEventListener('click', moveToPart);
    return () => element?.removeEventListener('click', moveToPart);
  }, []);

  return (
    <MotionContext value={state}>
      <div
        ref={root}
        className="landing"
        data-page={page}
        data-motion={allowed ? 'on' : 'off'}
        data-paused={paused || undefined}
      >
        <a href="#main" className="ld-skip">
          {shell('skipToContent')}
        </a>
        <header className="ld-header">
          {page === 'home' ? (
            <a href="#main" aria-label={app('home')}>
              <Logo size={40} />
            </a>
          ) : (
            <Link href="/" aria-label={app('home')}>
              <Logo size={40} />
            </Link>
          )}
          <nav aria-label={t('nav.label')} className="ld-nav">
            {page === 'home'
              ? (['how', 'squad', 'day', 'privacy'] as const).map((id) => (
                  <a key={id} href={`#${id}`} className="ld-nav-link">
                    {t(`nav.${id}`)}
                  </a>
                ))
              : null}
            {(['demo', 'prices'] as const).map((id) => (
              <Link
                key={id}
                href={`/${id}`}
                className="ld-nav-link"
                aria-current={page === id ? 'page' : undefined}
              >
                {t(`nav.${id}`)}
              </Link>
            ))}
          </nav>
          <div className="ld-header-end">
            <OtherLanguage page={page} />
            <Link href="/sign-in" className="ld-nav-link" data-testid="landing-sign-in">
              {t('signIn')}
            </Link>
            {signUpOpen ? <MainButton signUpOpen small /> : null}
          </div>
        </header>

        <main id="main">{children}</main>

        <Footer contactEmail={contactEmail} home={page === 'home'} />

        <BackToTop />
        {allowed && page === 'home' ? (
          <button
            type="button"
            className="ld-pause"
            aria-label={paused ? t('play') : t('pause')}
            title={paused ? t('play') : t('pause')}
            onClick={() => setPaused((p) => !p)}
            data-testid="landing-pause"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d={paused ? 'M8 5v14l11-7z' : 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z'} />
            </svg>
          </button>
        ) : null}
      </div>
    </MotionContext>
  );
}

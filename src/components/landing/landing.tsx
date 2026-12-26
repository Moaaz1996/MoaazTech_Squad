'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { LOCALES } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { Logo } from '../ui/logo';
import { Day } from './day';
import { Discussion } from './discussion';
import { ExpertOrb, EXPERTS } from './experts';
import { Hero } from './hero';
import { Memory } from './memory';
import { MotionContext, useMotionAllowed } from './motion';
import { MainButton, Reveal, RisingTitle } from './parts';
import { PassingQuestions, Squad } from './squad';

/** The other language. A plain link: the address of this page is not the one the router knows (next.config.ts). */
function OtherLanguage() {
  const t = useTranslations('languageSwitch');
  const current = useLocale();
  const other = LOCALES.find((l) => l !== current) ?? 'en';
  return (
    // A full page load on purpose, so the language and the direction of the document change with it.
    <a
      href={`/${other}`}
      lang={other}
      hrefLang={other}
      className="ld-nav-link"
      data-testid={`language-${other}`}
    >
      {t(other)}
    </a>
  );
}

const TRUST = [1, 2, 3, 4, 5] as const;

export function Landing({ signUpOpen, contactEmail }: { signUpOpen: boolean; contactEmail: string | null }) {
  const t = useTranslations('landing');
  const shell = useTranslations('shell');
  const app = useTranslations('app');
  const allowed = useMotionAllowed();
  const [paused, setPaused] = useState(false);
  const state = useMemo(() => ({ motion: allowed, running: allowed && !paused }), [allowed, paused]);

  return (
    <MotionContext value={state}>
      <div className="landing" data-motion={allowed ? 'on' : 'off'} data-paused={paused || undefined}>
        <a href="#main" className="ld-skip">
          {shell('skipToContent')}
        </a>
        <header className="ld-header">
          <a href="#main" aria-label={app('home')}>
            <Logo size={40} />
          </a>
          <nav aria-label={t('nav.label')} className="ld-nav">
            {(['how', 'squad', 'day', 'privacy'] as const).map((id) => (
              <a key={id} href={`#${id}`} className="ld-nav-link">
                {t(`nav.${id}`)}
              </a>
            ))}
          </nav>
          <div className="ld-header-end">
            <OtherLanguage />
            <Link href="/sign-in" className="ld-nav-link" data-testid="landing-sign-in">
              {t('signIn')}
            </Link>
            {signUpOpen ? <MainButton signUpOpen small /> : null}
          </div>
        </header>

        <main id="main">
          <Hero signUpOpen={signUpOpen} />
          <PassingQuestions />
          <Discussion />
          <Squad />
          <Memory />
          <Day />
          <section id="privacy" className="ld-section" aria-labelledby="landing-privacy">
            <RisingTitle id="landing-privacy">{t('trust.title')}</RisingTitle>
            <dl className="ld-trust">
              {TRUST.map((n) => (
                <Reveal key={n} className="ld-trust-line">
                  <dt>{t(`trust.t${n}`)}</dt>
                  <dd>{t(`trust.b${n}`)}</dd>
                </Reveal>
              ))}
            </dl>
          </section>
          <section className="ld-end" aria-labelledby="landing-end">
            <div className="ld-end-orbit" aria-hidden="true">
              {EXPERTS.map((who, i) => (
                <span key={who.key} style={{ '--n': i } as React.CSSProperties}>
                  <ExpertOrb who={who} />
                </span>
              ))}
            </div>
            <div className="ld-end-text">
              <RisingTitle id="landing-end">{t('end.title')}</RisingTitle>
              <p className="ld-text">{t('end.body')}</p>
              <MainButton signUpOpen={signUpOpen} testId="landing-cta-end" />
              {signUpOpen ? <p className="ld-note">{t('ctaNote')}</p> : null}
            </div>
          </section>
        </main>

        <footer className="ld-footer">
          <p>{t('footer.rights')}</p>
          <nav aria-label={t('footer.label')}>
            <Link href="/terms">{t('footer.terms')}</Link>
            <Link href="/privacy">{t('footer.privacy')}</Link>
            {contactEmail ? (
              <a href={`mailto:${contactEmail}`} data-testid="landing-contact">
                {t('footer.contact')}: <span dir="ltr">{contactEmail}</span>
              </a>
            ) : null}
          </nav>
        </footer>

        {allowed ? (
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

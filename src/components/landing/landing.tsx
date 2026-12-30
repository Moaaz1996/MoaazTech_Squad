'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/lib/i18n/navigation';

import { Day } from './day';
import { Discussion } from './discussion';
import { ExpertOrb, EXPERTS } from './experts';
import { Hero } from './hero';
import { Memory } from './memory';
import { MainButton, Reveal, RisingTitle } from './parts';
import { PublicShell } from './shell';
import { PassingQuestions, Squad } from './squad';

const TRUST = [1, 2, 3, 4, 5] as const;

export function Landing({ signUpOpen, contactEmail }: { signUpOpen: boolean; contactEmail: string | null }) {
  const t = useTranslations('landing');
  return (
    <PublicShell page="home" signUpOpen={signUpOpen} contactEmail={contactEmail}>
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
          <p className="ld-end-more">
            <Link href="/demo">{t('nav.demo')}</Link>
            <Link href="/prices">{t('nav.prices')}</Link>
          </p>
        </div>
      </section>
    </PublicShell>
  );
}

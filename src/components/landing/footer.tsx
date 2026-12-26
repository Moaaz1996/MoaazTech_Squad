'use client';

import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';

import { Link } from '@/lib/i18n/navigation';

import { Logo } from '../ui/logo';
import { OtherLanguage } from './other-language';

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

export function Footer({ signUpOpen, contactEmail }: { signUpOpen: boolean; contactEmail: string | null }) {
  const t = useTranslations('landing');
  const app = useTranslations('app');
  return (
    <footer className="ld-footer">
      <div className="ld-footer-parts">
        <div className="ld-footer-brand">
          <a href="#main" aria-label={app('home')}>
            <Logo size={44} />
          </a>
          <p>{t('footer.about')}</p>
        </div>
        <Group title={t('footer.product')}>
          <ul>
            {(['how', 'squad', 'day', 'privacy'] as const).map((id) => (
              <li key={id}>
                <a href={`#${id}`}>{t(`nav.${id}`)}</a>
              </li>
            ))}
          </ul>
        </Group>
        <Group title={t('footer.account')}>
          <ul>
            {signUpOpen ? (
              <li>
                <Link href="/sign-up">{t('cta')}</Link>
              </li>
            ) : null}
            <li>
              <Link href="/sign-in">{t('signIn')}</Link>
            </li>
          </ul>
        </Group>
        <Group title={t('footer.legal')}>
          <ul>
            <li>
              <Link href="/terms">{t('footer.terms')}</Link>
            </li>
            <li>
              <Link href="/privacy">{t('footer.privacy')}</Link>
            </li>
          </ul>
        </Group>
        {contactEmail ? (
          <Group title={t('footer.contact')}>
            <p>{t('footer.contactText')}</p>
            <a href={`mailto:${contactEmail}`} className="ld-footer-mail" data-testid="landing-contact">
              <span dir="ltr">{contactEmail}</span>
            </a>
          </Group>
        ) : null}
      </div>
      <div className="ld-footer-end">
        <p>{t('footer.rights', { year: String(new Date().getUTCFullYear()) })}</p>
        <OtherLanguage />
        <a href="#main">{t('footer.top')}</a>
      </div>
    </footer>
  );
}

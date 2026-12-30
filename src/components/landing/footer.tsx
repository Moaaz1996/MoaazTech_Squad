'use client';

import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';

import { Link } from '@/lib/i18n/navigation';

import { Logo } from '../ui/logo';

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

/** `home`: where the logo leads, the same as in the header. */
export function Footer({ contactEmail, home }: { contactEmail: string | null; home: string }) {
  const t = useTranslations('landing');
  const app = useTranslations('app');
  return (
    <footer className="ld-footer">
      <div className="ld-footer-parts">
        <div className="ld-footer-brand">
          <a href={home} aria-label={app('home')}>
            <Logo size={44} />
          </a>
          <p>{t('footer.about')}</p>
        </div>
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
      <p className="ld-footer-end">{t('footer.rights', { year: String(new Date().getUTCFullYear()) })}</p>
    </footer>
  );
}

import { getTranslations } from 'next-intl/server';

import { Link } from '@/lib/i18n/navigation';

import { LanguageSwitch } from './language-switch';
import { SECTION_TITLE } from './ui/card';
import { LINK } from './ui/field';
import { Logo } from './ui/logo';

/** The public texts a person accepts at sign-up (privacy policy, terms of use): same layout, both drafts. */
export async function LegalPage({
  namespace,
  sections,
}: {
  namespace: 'privacyPage' | 'termsPage';
  /** [title key, paragraph keys] of the namespace. */
  sections: readonly (readonly [string, readonly string[]])[];
}) {
  const t = await getTranslations(namespace);
  const app = await getTranslations('app');
  const prefix = namespace === 'privacyPage' ? 'privacy' : 'terms';
  return (
    <>
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 pt-6">
        <Link href="/" aria-label={app('name')}>
          <Logo size={36} />
        </Link>
        <LanguageSwitch />
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-2xl leading-8 font-bold sm:text-[28px] sm:leading-9">
          {t('title')}
        </h1>
        <p
          className="mt-3 rounded-control border border-warn/40 bg-warn-bg px-3 py-2 text-sm text-warn"
          data-testid={`${prefix}-draft`}
        >
          {t('draft')}
        </p>
        <p className="mt-2 text-sm text-mute">{t('updated')}</p>
        {sections.map(([title, paragraphs]) => (
          <section key={title} className="mt-6" aria-labelledby={`${prefix}-${title}`}>
            <h2 id={`${prefix}-${title}`} className={SECTION_TITLE}>
              {t(title)}
            </h2>
            {paragraphs.map((p) => (
              <p key={p} className="mt-2">
                {t(p)}
              </p>
            ))}
          </section>
        ))}
        <p className="mt-8">
          <Link href="/" className={LINK}>
            {t('back')}
          </Link>
        </p>
      </main>
    </>
  );
}

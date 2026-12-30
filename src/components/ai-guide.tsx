'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { CARD, SECTION_TITLE } from './ui/card';
import { HINT } from './ui/field';
import { SegmentedControl } from './ui/segmented-control';

/** The pages of the providers (checked 2026-12-29); links open in a new tab. */
const PAGES = {
  anthropic: {
    name: 'Claude',
    account: 'https://platform.claude.com/settings/billing',
    keys: 'https://platform.claude.com/settings/keys',
    button: 'Create key',
  },
  openai: {
    name: 'OpenAI',
    account: 'https://platform.openai.com/settings/organization/billing/overview',
    keys: 'https://platform.openai.com/api-keys',
    button: 'Create new secret key',
  },
  google: {
    name: 'Gemini',
    account: 'https://aistudio.google.com/projects',
    keys: 'https://aistudio.google.com/api-keys',
    button: 'Create API key',
  },
  groq: {
    name: 'Groq',
    account: 'https://console.groq.com/settings/billing',
    keys: 'https://console.groq.com/keys',
    button: 'Create API Key',
  },
} as const;
type GuideProvider = keyof typeof PAGES;
type Way = 'key' | 'openrouter';

/** US-111 (TC-420): the numbered steps to connect an AI key or OpenRouter; open while nothing is connected. */
export function AiGuide({ connected }: { connected: boolean }) {
  const t = useTranslations('aiGuide');
  const details = useRef<HTMLDetailsElement>(null);
  const [way, setWay] = useState<Way>('key');
  const [provider, setProvider] = useState<GuideProvider>('anthropic');
  useEffect(() => {
    // The link of an agent's reply names the guide: it opens also when a key exists.
    if (window.location.hash === '#guide' && details.current) details.current.open = true;
  }, []);
  const page = PAGES[provider];
  const link = (href: string) =>
    function GuideLink(chunks: ReactNode) {
      return (
        <a href={href} target="_blank" rel="noreferrer noopener" className="text-accent underline">
          <bdi>{chunks}</bdi>
        </a>
      );
    };
  const button = (chunks: ReactNode) => (
    <strong>
      <bdi>{chunks}</bdi>
    </strong>
  );
  const steps: ReactNode[] =
    way === 'key'
      ? [
          t.rich('key1', { provider: page.name, link: link(page.account) }),
          t(`credit_${provider}`),
          t.rich('key3', { button: page.button, link: link(page.keys), b: button }),
          t('key4'),
          t.rich('key5', { provider: page.name, b: button }),
          t('confirm'),
          t('done'),
        ]
      : [
          t.rich('router1', { link: link('https://openrouter.ai/credits') }),
          t.rich('router2', { link: link('https://openrouter.ai/settings/privacy') }),
          t.rich('router3', { b: button }),
          t('confirm'),
          t.rich('router5', { b: button }),
          t('done'),
        ];
  return (
    <details
      ref={details}
      id="guide"
      open={!connected}
      className={`${CARD} mt-6 max-w-2xl scroll-mt-20 p-4 sm:p-5`}
      data-testid="ai-guide"
    >
      <summary className="cursor-pointer">
        <h2 className={`${SECTION_TITLE} inline`}>{t('title')}</h2>
      </summary>
      <p className={HINT}>{t('intro')}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <SegmentedControl
          name="guide-way"
          label={t('way')}
          size="sm"
          options={[
            { value: 'key', label: t('wayKey') },
            { value: 'openrouter', label: 'OpenRouter' },
          ]}
          value={way}
          onChange={setWay}
        />
        {way === 'key' ? (
          <SegmentedControl
            name="guide-provider"
            label={t('provider')}
            size="sm"
            options={(Object.keys(PAGES) as GuideProvider[]).map((value) => ({
              value,
              label: PAGES[value].name,
            }))}
            value={provider}
            onChange={setProvider}
          />
        ) : null}
      </div>
      <ol className="mt-4 grid gap-3" data-testid="ai-guide-steps">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-3">
            <span
              aria-hidden="true"
              className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-semibold text-accent"
            >
              {i + 1}
            </span>
            <span className="min-w-0 pt-0.5 text-sm leading-relaxed">{step}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-mute">{t('safety')}</p>
    </details>
  );
}

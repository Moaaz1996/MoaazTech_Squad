'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, type CSSProperties } from 'react';

import { AGENT_COLOUR_KEYS, type AgentColourChoice } from '@/lib/agent-colours';
import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialInputProps } from './form-fields';
import { AgentAvatar } from './ui/agent-avatar';
import { AGENT_COLOURS, automaticColourKey, colourChoiceOf, colourToken } from './ui/agent-colour';
import { CARD, SectionTitle } from './ui/card';
import { Icon } from './ui/icons';
import { HINT } from './ui/field';
import { useFormMessage } from './ui/toast';
import { Tooltip } from './ui/tooltip';

type Choice = AgentColourChoice | 'automatic';

/**
 * CR-012 colour picker (FR-103, US-066, D-3; design-system.md §8.4): on the agent's page, one native radio group
 * «اللون» / "Colour" with Automatic and the 8 design colours (32 px circles), each named for screen readers and in
 * a tooltip; arrow keys move and select as with any radio group. The selected option has a check mark and a 2 px
 * ring in `--ink` (≥ 3:1 on the page in both themes); the check mark uses the avatar letter colour of that swatch
 * (DEV-127), so it keeps ≥ 4.5:1. The choice is saved at once with API-114 and confirmed in the toast; a failed save
 * puts the last saved choice back (as Appearance). A live avatar shows the result next to the group.
 */
export function AgentColourPicker({
  agent,
}: {
  agent: { id: string; slug: string | null; name: string; colour: AgentColourChoice | null };
}) {
  const t = useTranslations('agentColour');
  const locale = useLocale() as Locale;
  const [choice, setChoice] = useState<Choice>(agent.colour ?? 'automatic');
  const saved = useRef<Choice>(agent.colour ?? 'automatic');
  const latest = useRef(0);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();

  const automaticKey = automaticColourKey(agent);
  const automaticName = t(colourChoiceOf(automaticKey));

  async function choose(next: Choice) {
    const request = ++latest.current;
    setChoice(next);
    setMessage(null);
    const res = await api(locale, `/agents/${agent.id}/colour`, {
      method: 'PUT',
      body: { colour: next === 'automatic' ? null : next },
    });
    if (request !== latest.current) return; // a quicker second choice wins
    if (!res.ok) {
      setChoice(saved.current);
      setMessage({ kind: 'error', text: res.problem.title });
      return;
    }
    saved.current = next;
    setMessage({ kind: 'success', text: t('saved') });
  }

  const options: { value: Choice; label: string; key: (typeof AGENT_COLOURS)[number]['key'] }[] = [
    { value: 'automatic', label: t('automaticNamed', { colour: automaticName }), key: automaticKey },
    ...AGENT_COLOUR_KEYS.map((value) => ({
      value,
      label: t(value),
      key: (AGENT_COLOURS.find((c) => c.choice === value) ?? AGENT_COLOURS[0]).key,
    })),
  ];

  return (
    <section aria-labelledby="agent-colour-title" className={`${CARD} p-4 sm:p-5`} data-testid="agent-colour">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <SectionTitle id="agent-colour-title">{t('title')}</SectionTitle>
          <p className={HINT}>{t('hint')}</p>
          <div
            role="radiogroup"
            aria-labelledby="agent-colour-title"
            className="mt-3 flex flex-wrap items-center gap-2.5"
          >
            {options.map((option) => {
              const checked = option.value === choice;
              const token = colourToken(option.key);
              const automatic = option.value === 'automatic';
              return (
                <Tooltip key={option.value} label={option.label}>
                  <label
                    data-colour-option={option.value}
                    className={`relative flex cursor-pointer items-center gap-2 rounded-full has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                      automatic ? 'border border-line bg-surface py-1 ps-1 pe-3 text-sm font-medium' : ''
                    }`}
                  >
                    <input
                      {...nonCredentialInputProps}
                      type="radio"
                      name={`colour-${agent.id}`}
                      value={option.value}
                      checked={checked}
                      onChange={() => void choose(option.value)}
                      aria-label={option.label}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: token.cssVar } as CSSProperties}
                      className={`grid size-8 shrink-0 place-items-center rounded-full transition-shadow duration-150 ${token.letterClass} ${
                        checked ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''
                      }`}
                    >
                      {checked ? <Icon name="check" size={16} /> : null}
                    </span>
                    {automatic ? <span aria-hidden="true">{t('automatic')}</span> : null}
                  </label>
                </Tooltip>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-2 text-sm text-mute" data-testid="agent-colour-preview">
          <span>{t('preview')}</span>
          <AgentAvatar
            agent={{
              id: agent.id,
              slug: agent.slug,
              colour: choice === 'automatic' ? null : choice,
              name: agent.name,
            }}
          />
        </div>
      </div>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </section>
  );
}

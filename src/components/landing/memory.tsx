'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { Icon } from '../ui/icons';
import { useMotion } from './motion';
import { Reveal, RisingTitle } from './parts';

const LINES = ['m1', 'm2', 'm3'] as const;
type Line = (typeof LINES)[number];

/** CR-029: the visitor decides what is kept, as in the daily report (RULE-024). What is kept flies to the shelf. */
export function Memory() {
  const t = useTranslations('landing.memory');
  const { motion } = useMotion();
  const [choices, setChoices] = useState<Partial<Record<Line, 'keep' | 'skip'>>>({});
  const starts = useRef(new Map<Line, DOMRect>());
  const again = useRef<HTMLButtonElement>(null);
  const kept = LINES.filter((l) => choices[l] === 'keep');
  const open = LINES.filter((l) => !choices[l]);

  const choose = (line: Line, choice: 'keep' | 'skip', button: HTMLElement) => {
    const card = button.closest('li');
    if (card) starts.current.set(line, card.getBoundingClientRect());
    setChoices((now) => ({ ...now, [line]: choice }));
  };
  const land = (line: Line) => (element: HTMLLIElement | null) => {
    const from = starts.current.get(line);
    if (!element || !from || !motion) return;
    starts.current.delete(line);
    const to = element.getBoundingClientRect();
    element.animate(
      [
        { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` },
        {
          transform: `translate(${(from.left - to.left) * 0.4}px, ${(from.top - to.top) * 0.4 - 70}px) rotate(-3deg)`,
          offset: 0.55,
        },
        { transform: 'none' },
      ],
      { duration: 720, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  };

  return (
    <section className="ld-section ld-memory" aria-labelledby="landing-memory">
      <div>
        <RisingTitle id="landing-memory">{t('title')}</RisingTitle>
        <p className="ld-text">{t('body')}</p>
        <ul className="ld-proposals">
          {open.map((line) => (
            <li key={line}>
              <span>{t(line)}</span>
              <span className="ld-choices">
                <button
                  type="button"
                  aria-label={t('keepLabel', { text: t(line) })}
                  onClick={(e) => choose(line, 'keep', e.currentTarget)}
                >
                  <Icon name="check" size={16} /> {t('keep')}
                </button>
                <button
                  type="button"
                  aria-label={t('skipLabel', { text: t(line) })}
                  onClick={(e) => choose(line, 'skip', e.currentTarget)}
                >
                  {t('skip')}
                </button>
              </span>
            </li>
          ))}
        </ul>
        {open.length === 0 ? (
          <button ref={again} type="button" className="ld-quiet-button" onClick={() => setChoices({})}>
            {t('again')}
          </button>
        ) : null}
      </div>
      <Reveal className="ld-shelf" delay={1}>
        <h3>
          <Icon name="knowledge" size={22} /> {t('shelf')}
        </h3>
        <p className="sr-only" role="status">
          {t('status', { count: kept.length })}
        </p>
        {kept.length > 0 ? (
          <ul>
            {kept.map((line) => (
              <li key={line} ref={land(line)}>
                {t(line)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="ld-shelf-empty">{t('shelfEmpty')}</p>
        )}
        <p className="ld-shelf-note">{t('done')}</p>
      </Reveal>
    </section>
  );
}

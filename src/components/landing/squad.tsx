'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { ExpertOrb, ExpertSign, EXPERTS, type Expert } from './experts';
import { useMotion, useOnScreen } from './motion';
import { RisingTitle } from './parts';

const NEXT_MS = 5000;
/** Longer after a press, so there is time to read (CR-031: it goes on by itself). */
const AFTER_PRESS_MS = 12_000;

/** Example questions that pass by in two rows. The same texts stand with each expert, so this is decoration. */
export function PassingQuestions() {
  const t = useTranslations('landing.squad');
  const row = (experts: readonly Expert[], copy: string) =>
    experts.map((who) => (
      <span
        key={`${copy}-${who.key}`}
        className="ld-passing"
        style={{ '--orb': who.colour } as React.CSSProperties}
      >
        {t(`${who.key}Q`)}
      </span>
    ));
  const half = EXPERTS.length / 2;
  return (
    <div className="ld-passing-rows" aria-hidden="true">
      {[EXPERTS.slice(0, half), EXPERTS.slice(half)].map((experts, i) => (
        <div key={i} className="ld-passing-row" data-back={i === 1 || undefined}>
          {['a', 'b', 'c', 'd'].map((copy) => (
            <div key={copy} className="ld-passing-set">
              {row(experts, copy)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The squad: a pressed expert fills the whole part with its colour. Without movement: all eight as a list (EC-324). */
export function Squad() {
  const t = useTranslations('landing.squad');
  const { motion, running } = useMotion();
  const section = useRef<HTMLElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [open, setOpen] = useState({ index: 5, before: 5, x: 50, y: 60 });
  const [touched, setTouched] = useState(false);
  const [visible, setVisible] = useState(false);
  useOnScreen(section, motion, setVisible);

  const show = (index: number) => {
    const box = section.current?.getBoundingClientRect();
    const tab = tabs.current[index]?.getBoundingClientRect();
    if (!box || !tab) return;
    setOpen((now) =>
      now.index === index
        ? now
        : {
            index,
            before: now.index,
            x: tab.left - box.left + tab.width / 2,
            y: tab.top - box.top + tab.height / 2,
          },
    );
  };

  const moving = running && visible;
  useEffect(() => {
    if (!moving) return;
    const timer = setTimeout(
      () => {
        setTouched(false);
        show((open.index + 1) % EXPERTS.length);
      },
      touched ? AFTER_PRESS_MS : NEXT_MS,
    );
    return () => clearTimeout(timer);
  }, [moving, open.index, touched]);

  if (!motion) {
    return (
      <section id="squad" className="ld-section" aria-labelledby="landing-squad">
        <RisingTitle id="landing-squad">{t('title')}</RisingTitle>
        <ul className="ld-squad-list">
          {EXPERTS.map((who) => (
            <li key={who.key}>
              <ExpertOrb who={who} />
              <h3>{t(who.key)}</h3>
              <p>{t(`${who.key}B`)}</p>
            </li>
          ))}
        </ul>
        <p className="ld-note">{t('note')}</p>
      </section>
    );
  }

  const who = EXPERTS[open.index] as Expert;
  const before = EXPERTS[open.before] as Expert;
  const pick = (index: number) => {
    setTouched(true);
    show(index);
  };
  return (
    <section
      ref={section}
      id="squad"
      className="ld-squad"
      data-letter={who.lightLetter ? 'light' : 'dark'}
      style={{ '--orb': before.colour } as React.CSSProperties}
      aria-labelledby="landing-squad"
    >
      <span
        key={who.key}
        aria-hidden="true"
        className="ld-flood"
        style={{ '--orb': who.colour, '--x': `${open.x}px`, '--y': `${open.y}px` } as React.CSSProperties}
      />
      <span key={`s-${who.key}`} aria-hidden="true" className="ld-sign">
        <ExpertSign who={who} line={0.7} />
      </span>
      <div className="ld-squad-inside">
        <h2 id="landing-squad" className="ld-squad-title">
          {t('title')}
        </h2>
        <p>{t('body')}</p>
        <div
          id="landing-expert"
          role="tabpanel"
          aria-labelledby={`landing-tab-${who.key}`}
          className="ld-expert"
          key={`p-${who.key}`}
        >
          <h3>{t(who.key)}</h3>
          <p className="ld-expert-does">{t(`${who.key}B`)}</p>
          <p className="ld-expert-asks">
            <span>{t('asks')}</span> {t(`${who.key}Q`)}
          </p>
        </div>
        <div role="tablist" aria-label={t('label')} className="ld-tabs">
          {EXPERTS.map((e, i) => (
            <button
              key={e.key}
              ref={(element) => {
                tabs.current[i] = element;
              }}
              id={`landing-tab-${e.key}`}
              type="button"
              role="tab"
              aria-selected={i === open.index}
              aria-controls="landing-expert"
              tabIndex={i === open.index ? 0 : -1}
              title={t(e.key)}
              aria-label={t(e.key)}
              onClick={() => pick(i)}
              onKeyDown={(event) => {
                const forward =
                  getComputedStyle(event.currentTarget).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
                const back = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
                const move = event.key === forward ? 1 : event.key === back ? -1 : 0;
                if (!move) return;
                event.preventDefault();
                const next = (i + move + EXPERTS.length) % EXPERTS.length;
                pick(next);
                tabs.current[next]?.focus();
              }}
            >
              <ExpertOrb who={e} />
            </button>
          ))}
        </div>
        <p className="ld-note">{t('note')}</p>
      </div>
    </section>
  );
}

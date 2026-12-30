'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { expert, ExpertOrb, type ExpertKey } from './experts';
import { useMotionAllowed } from './motion';
import { MainButton } from './parts';
import { PublicShell } from './shell';

/** The recorded conversations (RULE-168): two questions each, and who answers. The texts are in `messages/*.json`. */
const SAMPLES = [
  { key: 'contract', turns: [['legal'], ['legal']], file: true },
  { key: 'budget', turns: [['finance'], ['finance']], file: false },
  { key: 'team', turns: [['finance', 'legal'], ['product']], file: false },
  { key: 'memory', turns: [['finance'], ['finance']], file: false },
  { key: 'remind', turns: [['coordinator'], ['coordinator']], file: false },
] as const satisfies readonly { key: string; turns: readonly (readonly ExpertKey[])[]; file: boolean }[];
type Sample = (typeof SAMPLES)[number];

const THINK_MS = 1100;

/** One conversation. With movement the second question waits for a press; without it everything is there (EC-341). */
function Talk({ sample }: { sample: Sample }) {
  const t = useTranslations('demo');
  const names = useTranslations('landing.squad');
  const motion = useMotionAllowed();
  // Asked questions, and answers that are there: `seen` counts them in the order of the conversation.
  const parts = sample.turns.flatMap((by, turn) => [
    { turn, who: null },
    ...by.map((who) => ({ turn, who })),
  ]);
  const [seen, setSeen] = useState(1);
  const shown = motion ? parts.slice(0, seen) : parts;
  const waiting = motion ? parts[seen] : undefined;
  const thinking = waiting?.who ?? null;
  useEffect(() => {
    if (!thinking) return;
    const timer = setTimeout(() => setSeen((n) => n + 1), THINK_MS);
    return () => clearTimeout(timer);
  }, [thinking, seen]);

  return (
    <div className="dm-talk" data-testid="demo-talk">
      <p className="dm-example">{t('example')}</p>
      <ol aria-live="polite">
        {shown.map(({ turn, who }) => {
          const n = turn + 1;
          return who ? (
            <li
              key={`${turn}-${who}`}
              className="dm-answer"
              style={{ '--orb': expert(who).colour } as React.CSSProperties}
            >
              <p className="dm-who">
                <ExpertOrb who={expert(who)} />
                <strong>{names(who)}</strong>
              </p>
              <p className="dm-text">
                {t(`${sample.key}.a${n}${turn === 0 && who !== sample.turns[0][0] ? 'b' : ''}` as never)}
              </p>
            </li>
          ) : (
            <li key={turn} className="dm-question">
              <span className="sr-only">{t('visitor')}: </span>
              <p className="dm-text">{t(`${sample.key}.q${n}` as never)}</p>
              {sample.file && turn === 0 ? (
                <p className="dm-file">{t(`${sample.key}.file` as never)}</p>
              ) : null}
            </li>
          );
        })}
        {thinking ? (
          <li className="dm-thinking" data-testid="demo-thinking">
            <ExpertOrb who={expert(thinking)} />
            <span className="sr-only">{t('thinking', { name: names(thinking) })}</span>
            <i />
            <i />
            <i />
          </li>
        ) : null}
      </ol>
      {waiting && !waiting.who ? (
        <button
          type="button"
          className="dm-next"
          onClick={() => setSeen((n) => n + 1)}
          data-testid="demo-next"
        >
          <span>{t('askNext')}</span>
          {t(`${sample.key}.q${waiting.turn + 1}` as never)}
        </button>
      ) : null}
    </div>
  );
}

/** US-165: the visitor chooses a conversation. Nothing can be typed and nothing is sent (RULE-113). */
export function Demo({ signUpOpen, contactEmail }: { signUpOpen: boolean; contactEmail: string | null }) {
  const t = useTranslations('demo');
  const [open, setOpen] = useState(0);
  const sample = SAMPLES[open] ?? SAMPLES[0];
  const talk = useRef<HTMLDivElement>(null);
  return (
    <PublicShell page="demo" signUpOpen={signUpOpen} contactEmail={contactEmail}>
      <section className="sp-top">
        <h1 className="ld-heading ld-rise">{t('title')}</h1>
        <p className="ld-text ld-rise ld-rise-2">{t('intro')}</p>
      </section>
      <div className="dm-stage">
        <div className="dm-list" role="group" aria-label={t('choose')}>
          {SAMPLES.map((s, i) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={i === open}
              style={{ '--orb': expert(s.turns[0][0]).colour } as React.CSSProperties}
              onClick={() => {
                setOpen(i);
                talk.current?.scrollIntoView({ block: 'nearest' });
              }}
              data-testid={`demo-${s.key}`}
            >
              <ExpertOrb who={expert(s.turns[0][0])} />
              <span>
                <strong>{t(`${s.key}.title`)}</strong>
                <small>{t(`${s.key}.about`)}</small>
              </span>
            </button>
          ))}
        </div>
        <div ref={talk} className="dm-screen">
          <Talk key={sample.key} sample={sample} />
        </div>
      </div>
      <section className="sp-soon">
        <p>{t('end')}</p>
        <MainButton signUpOpen={signUpOpen} testId="demo-cta" />
      </section>
    </PublicShell>
  );
}

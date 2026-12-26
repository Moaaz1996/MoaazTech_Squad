'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { Icon } from '../ui/icons';
import { ExpertOrb, expert, type ExpertKey } from './experts';
import { between, smooth, useMotion, useScene } from './motion';
import { RisingTitle, SceneSteps } from './parts';

const TABLE = [
  { key: 'finance', says: 'a1', then: 'r1' },
  { key: 'legal', says: 'a2', then: 'r2' },
  { key: 'product', says: 'a3', then: 'r3' },
] as const satisfies readonly { key: ExpertKey; says: string; then: string }[];

const STEPS = ['s1', 's2', 's3', 's4'] as const;
const SCENE = { lead: 0, play: 18_000, hold: 6000 };
/** Where on the way through the scene each part of it moves. */
const PARTS = [
  ['--ask', 0, 0.1],
  ['--say', 0.2, 0.42],
  ['--review', 0.46, 0.66],
  ['--join', 0.72, 0.88],
] as const;

/** Where each step begins and where it is complete. */
const STARTS = [0, 0.18, 0.44, 0.7];
const ENDS = [0.12, 0.43, 0.69, 1];

/** CR-029: one question becomes one answer, again and again (RULE-004: one round of review). */
export function Discussion() {
  const t = useTranslations('landing.how');
  const example = useTranslations('landing')('example');
  const names = useTranslations('landing.squad');
  const { motion, running } = useMotion();
  const section = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const go = useScene(section, SCENE, (p) => {
    for (const [name, from, to] of PARTS)
      scene.current?.style.setProperty(name, smooth(between(p, from, to)).toFixed(4));
    setStep(STARTS.findLastIndex((start) => p >= start));
  });

  // A scene that stands still shows the whole step, a moving one starts it.
  const pick = (i: number) => go((running ? STARTS : ENDS)[i] ?? 0);

  return (
    <section ref={section} id="how" className="ld-how" aria-labelledby="landing-how">
      <div className="ld-how-pin">
        <div className="ld-how-text">
          <RisingTitle id="landing-how">{t('title')}</RisingTitle>
          <ol className="ld-steps">
            {STEPS.map((s, i) => (
              <li key={s} data-now={!motion || i === step || undefined}>
                <h3>
                  {motion ? (
                    <button type="button" className="ld-step-button" onClick={() => pick(i)}>
                      {t(`${s}t`)}
                    </button>
                  ) : (
                    t(`${s}t`)
                  )}
                </h3>
                <p>{t(`${s}b`)}</p>
              </li>
            ))}
          </ol>
          <SceneSteps
            label={t('steps')}
            steps={STEPS.map((s, i) => ({ key: s, text: String(i + 1), name: `${i + 1}: ${t(`${s}t`)}` }))}
            now={step}
            onPick={pick}
            className="ld-picks-small"
          />
        </div>
        <div ref={scene} className="ld-scene">
          <p className="ld-tag">{example}</p>
          <p className="ld-question">{t('question')}</p>
          <svg className="ld-arcs" viewBox="0 0 600 90" preserveAspectRatio="none" aria-hidden="true">
            <path d="M100 84C140 8 260 8 300 84" pathLength="1" />
            <path d="M300 84C340 8 460 8 500 84" pathLength="1" />
            <path d="M500 84C420 -34 180 -34 100 84" pathLength="1" />
          </svg>
          <div className="ld-table">
            {TABLE.map(({ key, says, then }, i) => (
              <div
                key={key}
                className="ld-chair"
                style={{ '--orb': expert(key).colour, '--i': i - 1, '--n': i } as React.CSSProperties}
              >
                <ExpertOrb who={expert(key)} />
                <p className="ld-chair-name">{names(key)}</p>
                <p className="ld-say">{t(says)}</p>
                <p className="ld-reply">{t(then)}</p>
              </div>
            ))}
          </div>
          <div className="ld-final">
            <p className="ld-final-by">
              {TABLE.map(({ key }) => (
                <ExpertOrb key={key} who={expert(key)} />
              ))}
            </p>
            <p className="ld-final-title">{t('finalTitle')}</p>
            <p>{t('finalBody')}</p>
            <p className="ld-sources">
              <span>
                <Icon name="file" size={14} /> {t('source1')}
              </span>
              <span>
                <Icon name="search" size={14} /> {t('source2')}
              </span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

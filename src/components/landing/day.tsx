'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { LogoMark } from '../ui/logo';
import { Icon, type IconName } from '../ui/icons';
import { between, clamp, smooth, useMotion, useScene } from './motion';
import { RisingTitle, SceneSteps } from './parts';

const MOMENTS = [
  { key: 'd1', at: 8 * 60, icon: 'clock' },
  { key: 'd2', at: 10 * 60 + 30, icon: 'meetings' },
  { key: 'd3', at: 13 * 60, icon: 'tracking' },
  { key: 'd4', at: 17 * 60, icon: 'send' },
  { key: 'd5', at: 21 * 60, icon: 'reports' },
] as const satisfies readonly { key: string; at: number; icon: IconName }[];

/** Where the sun stands at each moment, in percent of the picture: beside the text, over the phone, down; then the moon. */
const SKY = {
  wide: [
    [51, 96],
    [51, 46],
    [54, 20],
    [92, 72],
    [92, 24],
  ],
  narrow: [
    [86, 22],
    [84, 20],
    [82, 16],
    [86, 21],
    [84, 17],
  ],
} as const;

const SCENE = { lead: 1000, play: 10_000, hold: 2000 };
/** A time that somebody pressed stays longer, so there is time to read. */
const PRESSED_MS = 2500;

/** Western digits in both languages (RULE-057). */
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`;

/** Holds at each moment and moves on between them. */
function timeAt(progress: number): { minutes: number; place: number } {
  const x = progress * (MOMENTS.length - 1);
  const i = Math.min(MOMENTS.length - 2, Math.floor(x));
  const part = smooth(between(x - i, 0.25, 0.75));
  const from = MOMENTS[i]?.at ?? 0;
  const to = MOMENTS[i + 1]?.at ?? from;
  return { minutes: from + (to - from) * part, place: i + part };
}

/** CR-029: a day passes by itself; the light changes and the messages arrive. */
export function Day() {
  const t = useTranslations('landing.day');
  const { motion } = useMotion();
  const section = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const sun = useRef<HTMLDivElement>(null);
  const digits = useRef<HTMLParagraphElement>(null);
  const [now, setNow] = useState(0);
  const go = useScene(section, SCENE, (p) => {
    const { minutes, place } = timeAt(p);
    if (digits.current) digits.current.textContent = clock(Math.round(minutes / 5) * 5);
    const day = place / (MOMENTS.length - 1);
    const style = pin.current?.style;
    style?.setProperty('--day', day.toFixed(4));
    style?.setProperty('--noon', Math.sin(day * Math.PI).toFixed(4));
    style?.setProperty('--dawn', clamp(1 - day * 3).toFixed(4));
    style?.setProperty('--dusk', clamp(1 - Math.abs(day - 0.75) * 4).toFixed(4));
    style?.setProperty('--night', between(day, 0.75, 1).toFixed(4));
    const box = pin.current;
    if (sun.current && box) {
      const way = SKY[box.clientWidth < 860 ? 'narrow' : 'wide'];
      const i = Math.min(way.length - 2, Math.floor(place));
      const [fromX, fromY] = way[i] ?? way[0];
      const [toX, toY] = way[i + 1] ?? way[0];
      const x = fromX + (toX - fromX) * (place - i);
      const left = getComputedStyle(box).direction === 'rtl' ? 100 - x : x;
      const top = fromY + (toY - fromY) * (place - i);
      sun.current.style.transform = `translate(${(left / 100) * box.clientWidth}px, ${(top / 100) * box.clientHeight}px)`;
    }
    setNow(Math.round(place));
  });

  return (
    <section ref={section} id="day" className="ld-day" aria-labelledby="landing-day">
      <div ref={pin} className="ld-day-pin">
        <div className="ld-light ld-light-dawn" aria-hidden="true" />
        <div className="ld-light ld-light-noon" aria-hidden="true" />
        <div className="ld-light ld-light-dusk" aria-hidden="true" />
        <div className="ld-light ld-light-night" aria-hidden="true" />
        <div ref={sun} className="ld-sun" aria-hidden="true" />
        <div className="ld-day-inside">
          <div className="ld-day-text">
            <RisingTitle id="landing-day">{t('title')}</RisingTitle>
            <p ref={digits} className="ld-clock" dir="ltr" aria-hidden="true">
              {clock(MOMENTS[0].at)}
            </p>
            <SceneSteps
              label={t('label')}
              steps={MOMENTS.map((m) => ({
                key: m.key,
                text: clock(m.at),
                name: `${clock(m.at)}: ${t(`${m.key}t`)}`,
              }))}
              now={now}
              onPick={(i) => go(i / (MOMENTS.length - 1), PRESSED_MS)}
            />
            <ol className="ld-moments" aria-label={t('label')}>
              {MOMENTS.map((m, i) => (
                <li key={m.key} data-now={!motion || i === now || undefined}>
                  <h3>
                    <time dir="ltr">{clock(m.at)}</time> {t(`${m.key}t`)}
                  </h3>
                  <p>{t(`${m.key}b`)}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className="ld-phone" aria-hidden="true">
            <div className="ld-phone-screen">
              {MOMENTS.map((m, i) => (
                <div
                  key={m.key}
                  className="ld-push"
                  data-in={!motion || i <= now || undefined}
                  style={{ '--from-top': Math.max(0, now - i) } as React.CSSProperties}
                >
                  <LogoMark size={34} />
                  <p>
                    <span className="ld-push-head">
                      <span>
                        <Icon name={m.icon} size={13} /> {t('appName')}
                      </span>
                      <span dir="ltr">{clock(m.at)}</span>
                    </span>
                    {t(`${m.key}n`)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

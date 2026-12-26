'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { ExpertOrb, EXPERTS, expert, type ExpertKey } from './experts';
import { clamp, smooth, useMotion, useOnScreen } from './motion';
import { MainButton } from './parts';

const EXAMPLES = [
  { q: 'q1', by: ['finance', 'legal'] },
  { q: 'q2', by: ['ux', 'tech'] },
  { q: 'q3', by: ['hr', 'finance'] },
] as const satisfies readonly { q: string; by: readonly [ExpertKey, ExpertKey] }[];

const LETTER_MS = 38;
const SEND_MS = 450;
const READ_MS = 5200;
const PAUSE_MS = 700;

/** The question that types itself: which example, how many letters, and whether the experts have answered. */
function useExample(texts: readonly string[], running: boolean) {
  const [state, setState] = useState({ index: 0, letters: Infinity, answered: true });
  const text = texts[state.index] ?? '';
  const typed = Math.min(state.letters, text.length);
  useEffect(() => {
    if (!running) return;
    const next = () => {
      if (state.answered) return { index: (state.index + 1) % texts.length, letters: 0, answered: false };
      return typed < text.length
        ? { ...state, letters: typed + 1 }
        : { ...state, letters: Infinity, answered: true };
    };
    const wait = state.answered
      ? READ_MS
      : typed === 0
        ? PAUSE_MS
        : typed < text.length
          ? LETTER_MS
          : SEND_MS;
    const timer = setTimeout(() => setState(next()), wait);
    return () => clearTimeout(timer);
  }, [running, state, text, texts.length, typed]);
  return { index: state.index, typed, text, answered: state.answered };
}

/** Where the orbit lies on a stage of this size. */
function orbitOf(width: number, height: number) {
  const narrow = width < 760;
  return {
    x: width / 2,
    y: height * (narrow ? 0.47 : 0.49),
    rx: narrow ? width * 0.56 : Math.min(width * 0.45, 780),
    ry: height * (narrow ? 0.44 : 0.4),
    narrow,
    tilt: narrow ? -0.12 : -0.2,
  };
}
type Orbit = ReturnType<typeof orbitOf>;

function pointOn(o: Orbit, angle: number, tilt = o.tilt) {
  const x = Math.cos(angle) * o.rx;
  const y = Math.sin(angle) * o.ry;
  return {
    x: o.x + x * Math.cos(tilt) - y * Math.sin(tilt),
    y: o.y + x * Math.sin(tilt) + y * Math.cos(tilt),
    near: (Math.sin(angle) + 1) / 2,
  };
}

/** One step of a soft approach; close enough counts as arrived, so a stopped scene stands still. */
function follow(at: number, to: number, step: number) {
  const next = at + (to - at) * Math.min(1, step * 4);
  return Math.abs(to - next) < 0.005 ? to : next;
}

const TRAIL = 26;

function drawSky(
  ctx: CanvasRenderingContext2D,
  o: Orbit,
  tilt: number,
  angles: readonly number[],
  home: readonly number[],
) {
  ctx.lineWidth = 1;
  for (const [scale, alpha] of [
    [1, 0.34],
    [0.8, 0.14],
    [1.18, 0.1],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(o.x, o.y, o.rx * scale, o.ry * scale, tilt, 0, Math.PI * 2);
    ctx.strokeStyle = `rgb(143 116 255 / ${alpha})`;
    ctx.stroke();
  }
  ctx.lineCap = 'round';
  EXPERTS.forEach((who, i) => {
    let from = pointOn(o, angles[i] ?? 0, tilt);
    for (let k = 1; k <= TRAIL; k++) {
      const to = pointOn(o, (angles[i] ?? 0) - k * 0.017, tilt);
      const left = (1 - k / TRAIL) * (home[i] ?? 1);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.globalAlpha = left * left * (0.25 + 0.6 * from.near);
      ctx.strokeStyle = who.hex;
      ctx.lineWidth = (1 + 5 * from.near) * left + 0.5;
      ctx.stroke();
      from = to;
    }
  });
  ctx.globalAlpha = 1;
}

export function Hero({ signUpOpen }: { signUpOpen: boolean }) {
  const t = useTranslations('landing');
  const { motion, running } = useMotion();
  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const orbs = useRef<(HTMLDivElement | null)[]>([]);
  const seats = useRef<(HTMLDivElement | null)[]>([]);
  const [visible, setVisible] = useState(true);
  useOnScreen(stage, motion, setVisible);

  const example = useExample(
    EXAMPLES.map((e) => t(`hero.${e.q}`)),
    running && visible,
  );
  const shown = EXAMPLES[example.index] ?? EXAMPLES[0];
  // Read by the drawing loop without starting it again.
  const scene = useRef({ asked: [] as readonly ExpertKey[], running });
  useEffect(() => {
    scene.current = { asked: example.answered ? shown.by : [], running };
  });

  useEffect(() => {
    const root = stage.current;
    const board = canvas.current;
    const ctx = board?.getContext('2d');
    if (!motion || !visible || !root || !board || !ctx) return;
    let frame = 0;
    let last = performance.now();
    let turn = 0.6;
    const out = EXPERTS.map(() => 0); // 0 on the orbit, 1 at the seat beside the answer
    const seat = EXPERTS.map(() => ({ x: 0, y: 0 }));
    const pointer = { x: 0, y: 0, atX: 0, atY: 0 };
    const measure = () => {
      const dense = Math.min(2, window.devicePixelRatio || 1);
      board.width = root.clientWidth * dense;
      board.height = root.clientHeight * dense;
      ctx.setTransform(dense, 0, 0, dense, 0, 0);
    };
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      pointer.x = event.clientX / window.innerWidth - 0.5;
      pointer.y = event.clientY / window.innerHeight - 0.5;
    };
    const draw = (now: number) => {
      const step = Math.min(50, now - last) / 1000;
      last = now;
      const { asked, running: moving } = scene.current;
      if (moving) turn += step * 0.13;
      pointer.atX = follow(pointer.atX, pointer.x, step);
      pointer.atY = follow(pointer.atY, pointer.y, step);
      const width = root.clientWidth;
      const height = root.clientHeight;
      const base = orbitOf(width, height);
      const o = {
        ...base,
        x: base.x - pointer.atX * 46,
        y: base.y - pointer.atY * 34,
        ry: base.ry * (1 + pointer.atY * 0.2),
      };
      const tilt = base.tilt + pointer.atX * 0.14;
      const home = root.getBoundingClientRect();
      const angles = EXPERTS.map((_, i) => turn + (i / EXPERTS.length) * Math.PI * 2);
      EXPERTS.forEach((who, i) => {
        const place = asked.indexOf(who.key);
        const target = place >= 0 ? 1 : 0;
        const go = out[i] ?? 0;
        out[i] = clamp(go + Math.sign(target - go) * step * 1.25);
        const box = place >= 0 ? seats.current[place]?.getBoundingClientRect() : undefined;
        if (box)
          seat[i] = { x: box.left - home.left + box.width / 2, y: box.top - home.top + box.height / 2 };
        const orb = orbs.current[i];
        if (!orb) return;
        const p = pointOn(o, angles[i] ?? 0, tilt);
        const w = smooth(out[i] ?? 0);
        const at = seat[i] ?? p;
        const arc = Math.sin(w * Math.PI) * -60;
        const x = p.x + (at.x - p.x) * w;
        const y = p.y + (at.y - p.y) * w + arc;
        const size = (0.56 + 0.56 * p.near) * (1 - w) + 0.72 * w;
        orb.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${size})`;
        orb.style.opacity = String(Math.min(1, (0.42 + p.near * 0.75) * (o.narrow ? 0.55 : 1) + w));
        orb.style.zIndex = w > 0.02 ? '3' : '1'; // who only passes by never covers a text
        orb.style.setProperty('--name', String(clamp((p.near - 0.6) * 4) * (1 - w)));
      });
      ctx.clearRect(0, 0, width, height);
      drawSky(
        ctx,
        o,
        tilt,
        angles,
        out.map((v) => 1 - v),
      );
      frame = requestAnimationFrame(draw);
    };
    measure();
    frame = requestAnimationFrame(draw);
    window.addEventListener('resize', measure);
    window.addEventListener('pointermove', onPointer, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.removeEventListener('pointermove', onPointer);
    };
  }, [motion, visible]);

  return (
    <section ref={stage} className="ld-hero" aria-labelledby="landing-title">
      <canvas ref={canvas} className="ld-sky" aria-hidden="true" />
      {EXPERTS.map((who, i) => {
        const angle = 0.6 + (i / EXPERTS.length) * Math.PI * 2;
        return (
          <div
            key={who.key}
            ref={(element) => {
              orbs.current[i] = element;
            }}
            aria-hidden="true"
            className="ld-planet"
            style={
              motion
                ? undefined
                : { insetInlineStart: `${50 + Math.cos(angle) * 45}%`, top: `${50 + Math.sin(angle) * 42}%` }
            }
          >
            <ExpertOrb who={who} />
            <span className="ld-planet-name">{t(`squad.${who.key}`)}</span>
          </div>
        );
      })}
      <div className="ld-hero-text">
        <h1 id="landing-title" className="ld-title">
          <span className="ld-rise">{t('hero.title1')}</span>{' '}
          <span className="ld-rise ld-rise-2">{t('hero.title2')}</span>
        </h1>
        <p className="ld-lead ld-rise ld-rise-3">{t('hero.body')}</p>
        <div className="ld-rise ld-rise-4 ld-actions">
          <MainButton signUpOpen={signUpOpen} testId="landing-cta" />
          <a href="#how" className="ld-quiet-button">
            {t('hero.seeHow')}
          </a>
        </div>
        <div className="ld-demo ld-rise ld-rise-5" role="img" aria-label={t('hero.demoLabel')}>
          <p className="ld-tag">{t('example')}</p>
          <p className="ld-ask">
            {shown.by.map((key) => (
              <span
                key={key}
                className="ld-mention"
                style={{ '--orb': expert(key).colour } as React.CSSProperties}
              >
                @{t(`squad.${key}`)}
              </span>
            ))}
            <span>{example.text.slice(0, example.typed)}</span>
            <span className="ld-caret" data-on={!example.answered || undefined} />
          </p>
          <div className="ld-answers" data-in={example.answered || undefined}>
            {shown.by.map((key, i) => (
              <div
                key={`${shown.q}-${key}`}
                className="ld-answer"
                style={{ '--orb': expert(key).colour } as React.CSSProperties}
              >
                <div
                  className="ld-seat"
                  ref={(element) => {
                    seats.current[i] = element;
                  }}
                >
                  {motion ? null : <ExpertOrb who={expert(key)} />}
                </div>
                <p>{t(`hero.${shown.q}${i === 0 ? 'a' : 'b'}`)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

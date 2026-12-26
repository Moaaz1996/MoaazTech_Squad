'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { clamp } from './motion';

/** Comes in after the first screen. The ring around it shows how much of the page is behind the visitor. */
export function BackToTop() {
  const t = useTranslations('landing');
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const way = document.documentElement.scrollHeight - window.innerHeight;
      link.current?.toggleAttribute('data-in', window.scrollY > window.innerHeight * 0.6);
      link.current?.style.setProperty('--read', clamp(window.scrollY / Math.max(1, way)).toFixed(4));
    };
    const ask = () => {
      frame ||= requestAnimationFrame(update);
    };
    ask();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
    };
  }, []);
  return (
    <a
      ref={link}
      href="#main"
      className="ld-top"
      aria-label={t('top')}
      title={t('top')}
      data-testid="landing-top"
    >
      <svg viewBox="0 0 52 52" className="ld-top-ring" aria-hidden="true">
        <circle cx="26" cy="26" r="24.5" />
        <circle cx="26" cy="26" r="24.5" pathLength="1" />
      </svg>
      <svg viewBox="0 0 24 24" className="ld-top-arrow" aria-hidden="true">
        <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
      </svg>
    </a>
  );
}

'use client';

import { useTranslations } from 'next-intl';
import { useRef, type ReactNode } from 'react';

import { Link } from '@/lib/i18n/navigation';

import { useMotion, useReveal } from './motion';

/** The main button. It leans a little towards the pointer. While sign-up is closed it opens the sign-in (EC-326). */
export function MainButton({
  signUpOpen,
  testId,
  small,
}: {
  signUpOpen: boolean;
  testId?: string;
  small?: boolean;
}) {
  const t = useTranslations('landing');
  const { motion } = useMotion();
  const box = useRef<HTMLSpanElement>(null);
  const lean = (x: number, y: number) => {
    if (box.current) box.current.style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
  };
  return (
    <span
      ref={box}
      className="ld-lean"
      onPointerMove={(event) => {
        if (!motion || event.pointerType !== 'mouse') return;
        const r = event.currentTarget.getBoundingClientRect();
        lean((event.clientX - r.left - r.width / 2) * 0.18, (event.clientY - r.top - r.height / 2) * 0.28);
      }}
      onPointerLeave={() => lean(0, 0)}
    >
      <Link
        href={signUpOpen ? '/sign-up' : '/sign-in'}
        className={small ? 'ld-main-button ld-main-button-small' : 'ld-main-button'}
        data-testid={testId}
      >
        {signUpOpen ? t('cta') : t('ctaClosed')}
      </Link>
    </span>
  );
}

/** A heading whose words come in one after the other. Whole words, so Arabic letters stay joined. */
export function RisingTitle({ id, children }: { id?: string; children: string }) {
  const ref = useReveal<HTMLHeadingElement>();
  return (
    <h2 ref={ref} id={id} className="ld-heading ld-words">
      {children.split(' ').map((word, i) => (
        <span key={i}>
          <span className="ld-word" style={{ '--n': i } as React.CSSProperties}>
            {word}
          </span>{' '}
        </span>
      ))}
    </h2>
  );
}

export function Reveal({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useReveal<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={`ld-reveal ${className}`.trim()}
      style={{ '--n': delay } as React.CSSProperties}
    >
      {children}
    </div>
  );
}

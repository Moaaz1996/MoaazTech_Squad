'use client';

import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';

/** The part of Cloudflare Turnstile's browser API this page uses (explicit rendering). */
interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      language: string;
      theme: 'auto';
      size: 'flexible';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => boolean;
    },
  ): string | undefined;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | undefined;

function load(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
    script.onerror = () => reject(new Error('turnstile'));
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined; // a later visit to the page tries again
    throw error;
  });
  return loading;
}

export interface TurnstileHandle {
  /** A token works once: ask for a new one after every use. */
  reset(): void;
}

/** CR-020 C2 (ADR-039 §1): the "are you a person" check of the sign-up form. */
export function Turnstile({
  siteKey,
  action,
  language,
  onToken,
  onUnavailable,
  ref,
}: {
  siteKey: string;
  action: string;
  language: string;
  /** The token, or null when it expired or was reset. */
  onToken: (token: string | null) => void;
  /** The check could not be loaded or shown (blocked network, ad blocker). */
  onUnavailable: () => void;
  ref?: Ref<TurnstileHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | undefined>(undefined);
  const handlers = useRef({ onToken, onUnavailable });
  useEffect(() => {
    handlers.current = { onToken, onUnavailable };
  });

  useImperativeHandle(ref, () => ({
    reset() {
      handlers.current.onToken(null);
      if (widget.current !== undefined) window.turnstile?.reset(widget.current);
    },
  }));

  useEffect(() => {
    let gone = false;
    load()
      .then((turnstile) => {
        if (gone || !box.current) return;
        widget.current = turnstile.render(box.current, {
          sitekey: siteKey,
          action,
          language,
          theme: 'auto',
          size: 'flexible',
          callback: (token) => handlers.current.onToken(token),
          'expired-callback': () => handlers.current.onToken(null),
          'error-callback': () => {
            handlers.current.onToken(null);
            handlers.current.onUnavailable();
            return true;
          },
        });
      })
      .catch(() => {
        if (!gone) handlers.current.onUnavailable();
      });
    return () => {
      gone = true;
      if (widget.current !== undefined) window.turnstile?.remove(widget.current);
      widget.current = undefined;
    };
  }, [siteKey, action, language]);

  return <div ref={box} className="mt-4 min-h-[65px]" data-testid="bot-check" />;
}

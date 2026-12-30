'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { AiGuide } from './ai-guide';
import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps, secretInputProps } from './form-fields';
import { reauthBody } from './one-time-code';
import { ReauthCodeField } from './reauth-code-field';
import { PageHeader, SECTION_TITLE } from './ui/card';
import { useFormMessage } from './ui/toast';
import { EmptyState } from './ui/empty-state';
import { PasswordField } from './ui/password-field';

type Provider = 'anthropic' | 'openai' | 'google' | 'openrouter' | 'groq' | 'openai_compatible';
type Purpose = 'chat' | 'speech' | 'embedding';
type Role = 'primary' | 'backup';

interface Connection {
  id: string;
  purpose: Purpose;
  role: Role;
  provider: Provider;
  label: string;
  keyLast4: string;
  status: 'active' | 'invalid' | 'out_of_credit';
  policyUrl: string | null;
}

interface Processor {
  name: string;
  purpose: string;
  dataReceived: string;
  country: string;
  policyUrl?: string;
}

type Dialog =
  | { kind: 'notice'; provider: Provider; resolve: (ok: boolean) => void }
  | { kind: 'reauth'; resolve: (token: string | null) => void };

const KEY_PROVIDERS: Provider[] = ['anthropic', 'openai', 'google', 'groq', 'openai_compatible'];
/** TD-036: only these providers offer speech-to-text (ADR-008), so only they are offered for purpose "speech". */
const SPEECH_PROVIDERS: Provider[] = ['groq', 'openai', 'openai_compatible'];
const field =
  'mt-1 block w-full rounded-control border-[1.5px] border-line bg-bg text-ink placeholder:text-mute transition-[border-color] duration-200 hover:border-accent/60 focus:border-accent px-3 py-2';
const primaryButton =
  'rounded-control press bg-brand-gradient-strong px-4 py-2 font-semibold text-on-brand shadow-card hover:shadow-pop disabled:opacity-60';
const secondaryButton = 'rounded-control border border-line px-3 py-1.5 text-sm hover:bg-surface-2';

/**
 * US-002 / US-003 / US-005: connect with an API key or OpenRouter (RULE-049: no other option), after the
 * data-transfer notice (RULE-012) and a fresh re-authentication (API-007). Keys are shown as …last4 (RULE-050).
 */
export function AiConnectionsManager({
  noticeVersion,
  providers,
  connections,
  acknowledged,
  processors,
}: {
  noticeVersion: number;
  providers: Record<Provider, { displayName: string; policyUrl: string | null }>;
  connections: Connection[];
  acknowledged: string[];
  processors: Processor[];
}) {
  const t = useTranslations('aiSettings');
  const tc = useTranslations('signIn');
  const trc = useTranslations('reauthCode');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [acks, setAcks] = useState<string[]>(acknowledged);
  const [provider, setProvider] = useState<Provider>('anthropic');
  const [purpose, setPurpose] = useState<Purpose>('chat');
  const providerOptions = purpose === 'speech' ? SPEECH_PROVIDERS : KEY_PROVIDERS;
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const reauthToken = useRef<{ token: string; until: number } | null>(null);
  // Re-authentication dialog: a wrong password or code keeps it open with the reason and an empty, focused code
  // field (DEF-023); six digits submit it by themselves (ENH-002), once.
  const [reauthBusy, setReauthBusy] = useState(false);
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthAttempt, setReauthAttempt] = useState(0);
  const reauthInFlight = useRef(false);
  /** Re-renders the server page with fresh connections and processors. */
  const load = async () => router.refresh();

  /** RULE-012: the notice for this provider must be acknowledged first. */
  async function ensureNotice(p: Provider): Promise<boolean> {
    if (acks.includes(p)) return true;
    const ok = await new Promise<boolean>((resolve) => setDialog({ kind: 'notice', provider: p, resolve }));
    setDialog(null);
    if (!ok) return false;
    const res = await api(locale, '/privacy/data-transfer-acknowledgements', {
      method: 'POST',
      body: { provider: p, noticeVersion },
    });
    if (!res.ok) {
      setMessage({ kind: 'error', text: res.problem.title });
      return false;
    }
    setAcks((list) => [...list, p]);
    return true;
  }

  /** API-007: sensitive actions need a fresh password + code (token kept for 4 minutes here). */
  async function ensureReauth(): Promise<string | null> {
    if (reauthToken.current && reauthToken.current.until > Date.now()) return reauthToken.current.token;
    const token = await new Promise<string | null>((resolve) => setDialog({ kind: 'reauth', resolve }));
    setDialog(null);
    if (token) reauthToken.current = { token, until: Date.now() + 4 * 60 * 1000 };
    return token;
  }

  async function onAddKey(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const formEl = e.currentTarget;
    setMessage(null);
    if (!(await ensureNotice(provider))) return;
    const token = await ensureReauth();
    if (!token) return;
    setBusy(true);
    const res = await api<Connection>(locale, '/ai/connections', {
      method: 'POST',
      headers: { 'X-Reauth-Token': token, 'Idempotency-Key': crypto.randomUUID() },
      body: {
        provider,
        purpose: form.get('purpose'),
        role: form.get('role'),
        apiKey: String(form.get('apiKey') ?? ''),
        ...(String(form.get('label') ?? '') ? { label: String(form.get('label')) } : {}),
        ...(provider === 'openai_compatible' ? { baseUrl: String(form.get('baseUrl') ?? '') } : {}),
      },
    });
    setBusy(false);
    if (!res.ok)
      return setMessage({
        kind: 'error',
        text: res.problem.detail ? `${res.problem.title} ${res.problem.detail}` : res.problem.title,
      });
    formEl.reset();
    setProvider('anthropic');
    setMessage({ kind: 'success', text: t('saved') });
    await load();
  }

  async function onOpenRouter(form: HTMLFormElement | null) {
    setMessage(null);
    if (!form || !(await ensureNotice('openrouter'))) return;
    const token = await ensureReauth();
    if (!token) return;
    const data = new FormData(form);
    const res = await api<{ authUrl: string }>(locale, '/ai/connections/openrouter/start', {
      method: 'POST',
      headers: { 'X-Reauth-Token': token },
      body: { purpose: data.get('purpose'), role: data.get('role') },
    });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    window.location.assign(res.data.authUrl);
  }

  async function onTest(id: string) {
    const res = await api<{ ok: boolean; errorCode: string | null; providerMessage: string | null }>(
      locale,
      `/ai/connections/${id}/test`,
      { method: 'POST' },
    );
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage(
      res.data.ok
        ? { kind: 'success', text: t('testOk') }
        : { kind: 'error', text: res.data.providerMessage ?? res.data.errorCode ?? '' },
    );
    await load();
  }

  async function onRole(id: string, role: Role) {
    const res = await api(locale, `/ai/connections/${id}`, { method: 'PATCH', body: { role } });
    if (!res.ok) setMessage({ kind: 'error', text: res.problem.title });
    await load();
  }

  async function onRemove(id: string) {
    const token = await ensureReauth();
    if (!token) return;
    const res = await api(locale, `/ai/connections/${id}`, {
      method: 'DELETE',
      headers: { 'X-Reauth-Token': token },
    });
    if (!res.ok) setMessage({ kind: 'error', text: res.problem.title });
    await load();
  }

  async function onReauthSubmit(e: FormEvent<HTMLFormElement>, resolve: (token: string | null) => void) {
    e.preventDefault();
    if (reauthInFlight.current) return;
    const body = reauthBody(new FormData(e.currentTarget));
    if (!body) {
      setReauthError(trc('chooseFirst'));
      return;
    }
    reauthInFlight.current = true;
    setReauthBusy(true);
    setReauthError(null);
    try {
      const res = await api<{ reauthToken: string }>(locale, '/auth/reauthenticate', {
        method: 'POST',
        body,
      });
      if (!res.ok) {
        setReauthError(res.problem.title);
        setReauthAttempt((n) => n + 1);
        return;
      }
      resolve(res.data.reauthToken);
    } finally {
      reauthInFlight.current = false;
      setReauthBusy(false);
    }
  }

  function cancelReauth(resolve: (token: string | null) => void) {
    setReauthError(null);
    resolve(null);
  }

  const formRef = useRef<HTMLFormElement>(null);

  return (
    <div>
      <PageHeader title={t('title')} subtitle={t('intro')} />

      <section className="mt-6" aria-labelledby="connections-title">
        <h2 id="connections-title" className="sr-only">
          {t('title')}
        </h2>
        {connections.length === 0 ? <EmptyState icon="ai">{t('empty')}</EmptyState> : null}
        <ul className="space-y-3" data-testid="connection-list">
          {connections.map((c) => (
            <li key={c.id} className="rounded-control border border-line bg-surface p-4">
              <p className="font-semibold">
                {providers[c.provider].displayName}
                {c.label ? ` · ${c.label}` : ''}{' '}
                <bdi dir="ltr" className="font-mono text-mute" data-testid="key-last4">
                  …{c.keyLast4}
                </bdi>
              </p>
              <p className="text-sm text-mute">
                {t(`purpose_${c.purpose}`)} · {t(`role_${c.role}`)} · {t(`status_${c.status}`)}
              </p>
              <p className="mt-1 text-sm text-mute">
                {c.policyUrl ? (
                  <a
                    href={c.policyUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-accent underline"
                  >
                    {t('policy')}
                  </a>
                ) : (
                  t('noPolicy')
                )}{' '}
                · {t(`noTraining_${c.provider}`)}
              </p>
              {acks.includes(c.provider) ? null : (
                <div
                  className="mt-3 rounded-control border border-accent p-3 text-sm"
                  data-testid="notice-due"
                >
                  <p>{t('noticeDue', { provider: providers[c.provider].displayName })}</p>
                  <button
                    type="button"
                    className={`mt-2 ${secondaryButton}`}
                    onClick={() => void ensureNotice(c.provider)}
                  >
                    {t('noticeRead')}
                  </button>
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={secondaryButton} onClick={() => onTest(c.id)}>
                  {t('test')}
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={() => onRole(c.id, c.role === 'primary' ? 'backup' : 'primary')}
                >
                  {c.role === 'primary' ? t('makeBackup') : t('makePrimary')}
                </button>
                <button type="button" className={secondaryButton} onClick={() => onRemove(c.id)}>
                  {t('remove')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <AiGuide connected={connections.length > 0} />

      <form
        {...nonCredentialFormProps}
        ref={formRef}
        onSubmit={onAddKey}
        className="mt-8 max-w-lg rounded-control border border-line bg-surface p-4"
      >
        <h2 className={SECTION_TITLE}>{t('methodApiKey')}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">
            {t('purpose')}
            <select
              {...nonCredentialInputProps}
              name="purpose"
              className={field}
              value={purpose}
              onChange={(e) => {
                const next = e.target.value as Purpose;
                setPurpose(next);
                if (next === 'speech' && !SPEECH_PROVIDERS.includes(provider)) setProvider('groq');
              }}
            >
              {(['chat', 'speech', 'embedding'] as const).map((p) => (
                <option key={p} value={p}>
                  {t(`purpose_${p}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            {t('role')}
            <select {...nonCredentialInputProps} name="role" className={field} defaultValue="primary">
              {(['primary', 'backup'] as const).map((r) => (
                <option key={r} value={r}>
                  {t(`role_${r}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="mt-3 block text-sm font-medium">
          {t('provider')}
          <select
            {...nonCredentialInputProps}
            name="provider"
            className={field}
            value={provider}
            onChange={(e) => setProvider(e.target.value as Provider)}
          >
            {providerOptions.map((p) => (
              <option key={p} value={p}>
                {providers[p].displayName}
              </option>
            ))}
          </select>
        </label>
        {provider === 'openai_compatible' ? (
          <label className="mt-3 block text-sm font-medium">
            {t('baseUrl')}
            <input
              {...nonCredentialInputProps}
              name="baseUrl"
              type="url"
              required
              className={field}
              dir="ltr"
              placeholder="https://"
            />
          </label>
        ) : null}
        <label className="mt-3 block text-sm font-medium">
          {t('label')}
          <input {...nonCredentialInputProps} name="label" maxLength={60} className={field} />
        </label>
        <label className="mt-3 block text-sm font-medium">
          {t('apiKey')}
          <input {...secretInputProps} name="apiKey" required minLength={8} className={field} dir="ltr" />
        </label>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="submit" className={primaryButton} disabled={busy}>
            {t('add')}
          </button>
          <button type="button" className={secondaryButton} onClick={() => onOpenRouter(formRef.current)}>
            {t('methodOpenRouter')}
          </button>
        </div>
      </form>

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      {dialog?.kind === 'notice' ? (
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="notice-title"
          className="mt-6 max-w-lg rounded-control border-2 border-accent bg-surface p-4"
        >
          <h2 id="notice-title" className={SECTION_TITLE}>
            {t('noticeTitle')}
          </h2>
          <p className="mt-2 text-sm">
            {t('noticeBody', { provider: providers[dialog.provider].displayName })}
          </p>
          {providers[dialog.provider].policyUrl ? (
            <p className="mt-2 text-sm">
              <a
                href={providers[dialog.provider].policyUrl ?? undefined}
                target="_blank"
                rel="noreferrer noopener"
                className="text-accent underline"
              >
                {t('policy')}
              </a>
            </p>
          ) : null}
          <p className="mt-2 text-sm text-mute">{t(`noTraining_${dialog.provider}`)}</p>
          <div className="mt-4 flex gap-3">
            <button type="button" className={primaryButton} onClick={() => dialog.resolve(true)}>
              {t('noticeAccept')}
            </button>
            <button type="button" className={secondaryButton} onClick={() => dialog.resolve(false)}>
              {t('cancel')}
            </button>
          </div>
        </section>
      ) : null}

      {dialog?.kind === 'reauth' ? (
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby="reauth-title"
          onSubmit={(e) => onReauthSubmit(e, dialog.resolve)}
          className="mt-6 max-w-lg rounded-control border-2 border-accent bg-surface p-4"
        >
          <h2 id="reauth-title" className={SECTION_TITLE}>
            {t('reauthTitle')}
          </h2>
          <p className="mt-1 text-sm text-mute">{t('reauthHelp')}</p>
          <PasswordField
            label={tc('password')}
            name="password"
            autoComplete="current-password"
            required
            width="max-w-xs"
          />
          <ReauthCodeField attempt={reauthAttempt} busy={reauthBusy} className={field} />
          <div className="mt-4 flex gap-3">
            <button type="submit" className={primaryButton} disabled={reauthBusy}>
              {t('reauthSubmit')}
            </button>
            <button type="button" className={secondaryButton} onClick={() => cancelReauth(dialog.resolve)}>
              {t('cancel')}
            </button>
          </div>
          {reauthError ? <FormMessage kind="error">{reauthError}</FormMessage> : null}
        </form>
      ) : null}

      <section className="mt-10" aria-labelledby="processors-title">
        <h2 id="processors-title" className={SECTION_TITLE}>
          {t('processorsTitle')}
        </h2>
        <ul className="mt-3 space-y-2 text-sm" data-testid="processor-list">
          {processors.map((p) => (
            <li key={p.name} className="rounded-control border border-line bg-surface p-3">
              <p className="font-semibold">{p.name}</p>
              <p>
                {p.purpose} · {p.dataReceived} · {p.country}
              </p>
              {p.policyUrl ? (
                <a
                  href={p.policyUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-accent underline"
                >
                  {t('policy')}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api, type Problem } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps, secretInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD } from '../ui/card';
import { Chip } from '../ui/chip';
import { Dialog } from '../ui/dialog';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { StaffReauthForm } from './staff-reauth-form';
import { useSingleRun } from './use-single-run';

const ROLES = ['primary', 'backup'] as const;
type Role = (typeof ROLES)[number];

/** API `PlatformAiConnection`: only the last 4 characters of the key. */
interface Connection {
  role: Role;
  provider: string;
  label: string;
  keyLast4: string;
  status: 'active' | 'invalid' | 'out_of_credit';
  baseUrl: string | null;
  testedAt: string;
}
interface Provider {
  id: string;
  name: string;
}
interface NewConnection {
  provider: string;
  apiKey: string;
  label?: string;
  baseUrl?: string;
}
type Step = { role: Role } & (
  | { kind: 'form' }
  | { kind: 'remove' }
  | { kind: 'confirm'; next: 'save'; body: NewConnection }
  | { kind: 'confirm'; next: 'remove' }
);

/** One re-authentication works for 5 minutes on the server; this page asks again a little earlier. */
const PROOF_MS = 4 * 60 * 1000;
const problemText = ({ title, detail }: Problem) => (detail ? `${title} ${detail}` : title);

/**
 * CR-022 (US-139, FR-157, RULE-142; API-234..API-237): the main and the backup connection of the platform itself. Connecting,
 * replacing and removing need the password and the app code once more (RULE-117).
 */
export function PlatformAiConnections({
  connections,
  providers,
}: {
  connections: Connection[];
  providers: Provider[];
}) {
  const t = useTranslations('admin.ai');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [testing, setTesting] = useState<Role | null>(null);
  const [busy, run] = useSingleRun();
  const proof = useRef<{ token: string; until: number } | null>(null);
  const when = new Intl.DateTimeFormat(intlLocaleOf(locale), { dateStyle: 'medium', timeStyle: 'short' });

  function open(next: Step) {
    setError(null);
    setMessage(null);
    setStep(next);
  }

  async function send(role: Role, body: NewConnection | null, token: string): Promise<string | undefined> {
    const res = await api(locale, `/admin/ai-connections/${role}`, {
      method: body ? 'PUT' : 'DELETE',
      headers: { 'X-Reauth-Token': token },
      ...(body ? { body } : {}),
    });
    if (!res.ok) {
      if (res.problem.code === 'REAUTH_REQUIRED') proof.current = null;
      return problemText(res.problem);
    }
    setStep(null);
    setMessage({ kind: 'success', text: t(body ? 'saved' : 'removed') });
    router.refresh();
    return undefined;
  }

  /** With a proof from a moment ago at once, otherwise after password and code. */
  function submit(role: Role, body: NewConnection | null) {
    const known = proof.current && proof.current.until > Date.now() ? proof.current.token : null;
    if (!known)
      return setStep(
        body ? { role, kind: 'confirm', next: 'save', body } : { role, kind: 'confirm', next: 'remove' },
      );
    void run(async () => {
      setError(null);
      setError((await send(role, body, known)) ?? null);
    });
  }

  function onForm(event: FormEvent<HTMLFormElement>, role: Role) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    submit(role, {
      provider: text('provider'),
      apiKey: text('apiKey'),
      ...(text('label') ? { label: text('label') } : {}),
      ...(text('baseUrl') ? { baseUrl: text('baseUrl') } : {}),
    });
  }

  function test(role: Role) {
    void run(async () => {
      setMessage(null);
      setTesting(role);
      const res = await api<{ ok: boolean; errorCode: string | null; providerMessage: string | null }>(
        locale,
        `/admin/ai-connections/${role}/test`,
        { method: 'POST' },
      );
      setTesting(null);
      if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
      const { ok, providerMessage } = res.data;
      setMessage(
        ok
          ? { kind: 'success', text: t('testOk') }
          : { kind: 'error', text: [t('testFailed'), providerMessage].filter(Boolean).join(' ') },
      );
      router.refresh();
    });
  }

  const close = () => setStep(null);
  return (
    <>
      <ul className="grid gap-4 lg:grid-cols-2">
        {ROLES.map((role) => {
          const c = connections.find((x) => x.role === role);
          return (
            <li key={role} className={`${CARD} p-4 sm:p-5`} data-testid={`platform-ai-${role}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{t(`role_${role}`)}</h3>
                {c ? (
                  <Chip tone={c.status === 'active' ? 'ok' : 'err'} data-status={c.status}>
                    {t(`status_${c.status}`)}
                  </Chip>
                ) : (
                  <Chip>{t('notConnected')}</Chip>
                )}
              </div>
              {c ? (
                <>
                  <p className="mt-3 font-medium">
                    <bdi>{providers.find((p) => p.id === c.provider)?.name ?? c.provider}</bdi>
                    {c.label ? (
                      <>
                        {' · '}
                        <bdi>{c.label}</bdi>
                      </>
                    ) : null}{' '}
                    <bdi dir="ltr" className="font-mono text-mute" data-testid="key-last4">
                      …{c.keyLast4}
                    </bdi>
                  </p>
                  <p className={HINT}>{t('testedAt', { date: when.format(new Date(c.testedAt)) })}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      loading={testing === role}
                      onClick={() => test(role)}
                    >
                      {t('test')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => open({ role, kind: 'form' })}
                    >
                      {t('replace')}
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onClick={() => open({ role, kind: 'remove' })}
                    >
                      {t('remove')}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-3 text-sm text-mute">{t(`role_${role}_help`)}</p>
                  <Button
                    variant={role === 'primary' ? 'primary' : 'secondary'}
                    size="sm"
                    className="mt-4"
                    onClick={() => open({ role, kind: 'form' })}
                  >
                    {t('connect')}
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <Dialog
        open={step !== null}
        onClose={close}
        testId="platform-ai-dialog"
        title={step ? t(step.kind === 'confirm' ? 'confirmTitle' : `${step.kind}Title_${step.role}`) : ''}
        description={step ? t(`${step.kind}Help`) : undefined}
      >
        {step?.kind === 'form' ? (
          <ConnectionForm
            providers={providers}
            busy={busy}
            error={error}
            onSubmit={(event) => onForm(event, step.role)}
            onCancel={close}
          />
        ) : null}
        {step?.kind === 'remove' ? (
          <>
            {error ? <FormMessage kind="error">{error}</FormMessage> : null}
            <div className="flex flex-wrap gap-2">
              <Button variant="danger-solid" loading={busy} onClick={() => submit(step.role, null)}>
                {t('remove')}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={close}>
                {t('cancel')}
              </Button>
            </div>
          </>
        ) : null}
        {step?.kind === 'confirm' ? (
          <StaffReauthForm
            onConfirmed={(token) => {
              proof.current = { token, until: Date.now() + PROOF_MS };
              return send(step.role, step.next === 'save' ? step.body : null, token);
            }}
            onCancel={close}
          />
        ) : null}
      </Dialog>
    </>
  );
}

function ConnectionForm({
  providers,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  providers: Provider[];
  busy: boolean;
  error: string | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('admin.ai');
  const id = useId();
  const [provider, setProvider] = useState(providers[0]?.id ?? '');
  return (
    <form {...nonCredentialFormProps} onSubmit={onSubmit} data-testid="platform-ai-form">
      <label className={LABEL} htmlFor={`${id}-provider`}>
        {t('provider')}
      </label>
      <select
        {...nonCredentialInputProps}
        id={`${id}-provider`}
        name="provider"
        value={provider}
        onChange={(e) => setProvider(e.target.value)}
        className={`mt-1 ${SELECT}`}
      >
        {providers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {provider === 'openai_compatible' ? (
        <label className={`mt-4 ${LABEL}`}>
          {t('baseUrl')}
          <input
            {...nonCredentialInputProps}
            name="baseUrl"
            type="url"
            required
            maxLength={500}
            pattern="https://.*"
            placeholder="https://"
            dir="ltr"
            className={`mt-1 ${INPUT}`}
          />
        </label>
      ) : null}
      <label className={`mt-4 ${LABEL}`}>
        {t('apiKey')}
        <input
          {...secretInputProps}
          name="apiKey"
          required
          minLength={8}
          maxLength={512}
          dir="ltr"
          className={`mt-1 ${INPUT}`}
        />
      </label>
      <label className={`mt-4 ${LABEL}`}>
        {t('label')}
        <input
          {...nonCredentialInputProps}
          name="label"
          maxLength={60}
          dir="auto"
          className={`mt-1 ${INPUT}`}
        />
      </label>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          {t('testAndSave')}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}

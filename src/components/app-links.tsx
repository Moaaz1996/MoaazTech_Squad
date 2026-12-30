'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { grantUsable, ReauthForm, type ReauthGrant } from './reauth-form';
import { Button } from './ui/button';
import { Card, SectionTitle } from './ui/card';
import { Chip } from './ui/chip';
import { useConfirm } from './ui/dialog';
import { EmptyState } from './ui/empty-state';
import { CHECK, HINT, LABEL, LINK } from './ui/field';
import { useToast } from './ui/toast';
import { Toggle } from './ui/toggle';

type Provider = 'microsoft' | 'google';
interface ConnectionView {
  id: string;
  provider: Provider;
  address: string;
  parts: ('files' | 'calendar' | 'mail')[];
  agentIds: string[];
  inToday: boolean;
  state: 'active' | 'reconnect' | 'paused';
  lastUsedAt: string | null;
}
/** API-257. */
export interface AppsView {
  apps: {
    provider: Provider;
    part: 'files' | 'calendar' | 'mail';
    reason: 'no_plan' | 'not_in_plan' | 'team_off' | null;
  }[];
  connections: ConnectionView[];
  team: { enabled: boolean } | null;
}
export interface AppAgent {
  id: string;
  name: string;
  coordinator: boolean;
}
export type LinkOutcome = 'connected' | 'cancelled' | 'administrator' | 'missing' | 'failed';

const TONE = { active: 'ok', reconnect: 'warn', paused: 'neutral' } as const;

/** CR-035 (US-147, US-153; RULE-149, RULE-154): the person's own calendars, the agents that may read them, disconnect. */
export function AppLinks({
  initial,
  agents,
  hasCoordinator,
  outcome,
  outcomeProvider,
}: {
  initial: AppsView;
  agents: AppAgent[];
  hasCoordinator: boolean;
  /** What the way back from Microsoft or Google brought. */
  outcome: LinkOutcome | null;
  outcomeProvider: Provider | null;
}) {
  const t = useTranslations('apps');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const toast = useToast();
  const isAdmin = useIsAdmin();
  const id = useId();
  const [data, setData] = useState(initial);
  const [adding, setAdding] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, confirmElement] = useConfirm();

  async function call(path: string, method: 'PATCH' | 'DELETE', body?: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    const res = await api<AppsView | undefined>(locale, path, { method, body });
    setBusy(false);
    if (!res.ok) {
      setError(res.problem.title);
      return false;
    }
    if (res.data) setData(res.data);
    return true;
  }
  async function disconnect(c: ConnectionView) {
    const yes = await confirm({
      title: t('disconnectTitle'),
      description: t('disconnectHelp', { address: c.address }),
      confirmLabel: t('disconnect'),
      cancelLabel: t('cancel'),
    });
    if (!yes || !(await call(`/apps/${c.id}`, 'DELETE'))) return;
    setData((d) => ({ ...d, connections: d.connections.filter((x) => x.id !== c.id) }));
    toast(t('disconnected'));
  }

  return (
    <div className="space-y-6">
      {outcome ? (
        <FormMessage kind={outcome === 'connected' ? 'success' : 'error'}>
          {t(`result_${outcome}`, { provider: t(outcomeProvider ?? 'microsoft') })}
        </FormMessage>
      ) : null}
      {outcome === 'administrator' ? (
        <Card className="p-4 sm:p-5">
          <SectionTitle>{t('administratorTitle')}</SectionTitle>
          <p className={HINT}>{t('administratorHelp')}</p>
          <blockquote
            className="mt-3 rounded-control border border-line bg-bg p-3 text-sm"
            data-testid="admin-text"
          >
            {t('administratorText')}
          </blockquote>
        </Card>
      ) : null}

      <Card className="p-4 sm:p-5" aria-labelledby={`${id}-add`}>
        <SectionTitle id={`${id}-add`}>{t('addTitle')}</SectionTitle>
        <p className={HINT}>{t('addHelp')}</p>
        {data.apps.length === 0 ? <EmptyState icon="calendar">{t('noneOpen')}</EmptyState> : null}
        <ul className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="apps">
          {data.apps.map((app) => (
            <li
              key={`${app.provider}-${app.part}`}
              className="flex flex-col items-start gap-3 rounded-card border border-line p-4"
            >
              <span className="font-medium">{t(`app_${app.provider}`)}</span>
              {app.reason ? (
                <Chip tone="neutral">{t(`reason_${app.reason}`)}</Chip>
              ) : (
                <Button
                  size="sm"
                  disabled={adding === app.provider}
                  onClick={() => setAdding(app.provider)}
                  aria-label={`${t('connect')}: ${t(`app_${app.provider}`)}`}
                >
                  {t('connect')}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {adding ? (
          <ConnectForm key={adding} provider={adding} agents={agents} onClose={() => setAdding(null)} />
        ) : null}
      </Card>

      <section aria-labelledby={`${id}-mine`}>
        <SectionTitle id={`${id}-mine`}>{t('mineTitle')}</SectionTitle>
        {data.connections.length === 0 ? <EmptyState icon="calendar">{t('mineEmpty')}</EmptyState> : null}
        <ul className="mt-3 space-y-3" data-testid="app-connections">
          {data.connections.map((c) => (
            <li key={c.id}>
              <Card className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <bdi dir="ltr" className="font-semibold break-all">
                    {c.address}
                  </bdi>
                  <Chip tone={TONE[c.state]}>{t(`state_${c.state}`)}</Chip>
                </div>
                <p className={HINT}>
                  {t(`app_${c.provider}`)} ·{' '}
                  {c.lastUsedAt
                    ? t('lastUsed', {
                        date: format.dateTime(new Date(c.lastUsedAt), {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }),
                      })
                    : t('neverUsed')}
                </p>
                {c.state === 'reconnect' ? (
                  <p className="mt-2 text-sm text-warn">{t('reconnectHelp')}</p>
                ) : null}
                {c.state === 'paused' ? <p className="mt-2 text-sm text-mute">{t('pausedHelp')}</p> : null}
                <AgentChoice
                  agents={agents}
                  chosen={c.agentIds}
                  disabled={busy}
                  onChange={(agentIds) => void call(`/apps/${c.id}`, 'PATCH', { agentIds })}
                />
                {hasCoordinator ? (
                  <Toggle
                    id={`${id}-${c.id}-today`}
                    className="mt-4 max-w-md"
                    label={t('inToday')}
                    checked={c.inToday}
                    disabled={busy}
                    onChange={(e) => void call(`/apps/${c.id}`, 'PATCH', { inToday: e.target.checked })}
                  />
                ) : null}
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {c.state === 'reconnect' ? (
                    <Button size="sm" onClick={() => setAdding(c.provider)}>
                      {t('connectAgain')}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => void disconnect(c)}>
                    {t('disconnect')}
                  </Button>
                  {c.provider === 'microsoft' ? (
                    <a
                      href="https://myaccount.microsoft.com/"
                      target="_blank"
                      rel="noreferrer noopener"
                      className={`text-sm ${LINK}`}
                    >
                      {t('microsoftPage')}
                    </a>
                  ) : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      {data.team && isAdmin ? (
        <Card className="p-4 sm:p-5">
          <Toggle
            id={`${id}-team`}
            label={t('teamSwitch')}
            hint={t('teamSwitchHelp')}
            checked={data.team.enabled}
            disabled={busy}
            onChange={(e) => void call('/account/apps', 'PATCH', { enabled: e.target.checked })}
          />
        </Card>
      ) : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {confirmElement}
    </div>
  );
}

function AgentChoice({
  agents,
  chosen,
  disabled,
  onChange,
}: {
  agents: AppAgent[];
  chosen: string[];
  disabled?: boolean;
  onChange: (ids: string[]) => void;
}) {
  const t = useTranslations('apps');
  return (
    <fieldset className="mt-4">
      <legend className={LABEL}>{t('agents')}</legend>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
        {agents.map((agent) => (
          <label key={agent.id} className="flex items-center gap-2 text-sm">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              className={CHECK}
              checked={chosen.includes(agent.id)}
              disabled={disabled}
              onChange={(e) =>
                onChange(e.target.checked ? [...chosen, agent.id] : chosen.filter((x) => x !== agent.id))
              }
            />
            <bdi>{agent.name}</bdi>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** RULE-149: what is read and where it goes comes before the way to Microsoft or Google; then the own login once more. */
function ConnectForm({
  provider,
  agents,
  onClose,
}: {
  provider: Provider;
  agents: AppAgent[];
  onClose: () => void;
}) {
  const t = useTranslations('apps');
  const locale = useLocale() as Locale;
  const id = useId();
  const [chosen, setChosen] = useState(agents.filter((a) => a.coordinator).map((a) => a.id));
  const [agreed, setAgreed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(grant: ReauthGrant) {
    if (!grantUsable(grant)) return setAsking(true);
    const res = await api<{ authUrl: string }>(locale, `/apps/${provider}/start`, {
      method: 'POST',
      headers: { 'X-Reauth-Token': grant.token },
      body: { parts: ['calendar'], agentIds: chosen, agreed: true },
    });
    if (!res.ok) return setError(res.problem.title);
    window.location.assign(res.data.authUrl);
  }
  return (
    <div className="mt-5 border-t border-line pt-5" data-testid="app-connect">
      <h3 className="font-semibold">{t('connectTitle', { provider: t(provider) })}</h3>
      <ul className="mt-2 list-disc space-y-1 ps-5 text-sm" data-testid="app-notice">
        <li>{t('notice_read')}</li>
        <li>{t('notice_ai')}</li>
        <li>{t('notice_change')}</li>
        <li>{t('notice_wider', { provider: t(provider) })}</li>
        <li>{t('notice_stop')}</li>
      </ul>
      <AgentChoice agents={agents} chosen={chosen} onChange={setChosen} />
      <label htmlFor={`${id}-agree`} className="mt-4 flex items-start gap-2 text-sm">
        <input
          {...nonCredentialInputProps}
          id={`${id}-agree`}
          type="checkbox"
          className={`mt-0.5 ${CHECK}`}
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        {t('agree')}
      </label>
      {asking ? (
        <ReauthForm
          testId="app-reauth"
          labels={{
            title: t('reauthTitle'),
            help: t('reauthHelp', { provider: t(provider) }),
            password: t('password'),
            submit: t('goOn'),
            cancel: t('cancel'),
          }}
          onGranted={start}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={!agreed || chosen.length === 0} onClick={() => setAsking(true)}>
            {t('goOn')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      )}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </div>
  );
}

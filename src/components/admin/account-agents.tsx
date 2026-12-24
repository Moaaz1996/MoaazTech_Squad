'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { Chip } from '../ui/chip';
import { Dialog } from '../ui/dialog';
import { HINT, LABEL, SELECT } from '../ui/field';
import { ReasonField, reasonOf } from './reason-dialog';
import { useSingleRun } from './use-single-run';

interface Named {
  agentId: string;
  nameEn: string;
  nameAr: string;
}
interface AccountAgentsView {
  limit: number;
  chosen: (Named & { enabled: boolean })[];
  available: Named[];
}

/**
 * CR-023 (US-145, FR-164; API-245, API-246; RULE-146): the agents a customer has chosen. A customer cannot exchange them;
 * here the staff can, one for another agent of the plan, with a reason.
 */
export function AccountAgents({ accountId, agents }: { accountId: string; agents: AccountAgentsView }) {
  const t = useTranslations('admin.accountAgents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [old, setOld] = useState<Named | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, run] = useSingleRun();
  const nameOf = (a: Named) => (locale === 'ar' ? a.nameAr : a.nameEn);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!old) return;
    const form = new FormData(event.currentTarget);
    const added = agents.available.find((a) => a.agentId === form.get('addAgentId'));
    if (!added) return;
    void run(async () => {
      setError(null);
      const res = await api(locale, `/admin/accounts/${accountId}/agents/swap`, {
        method: 'POST',
        body: { removeAgentId: old.agentId, addAgentId: added.agentId, reason: reasonOf(form) },
      });
      if (!res.ok) return setError(res.problem.title);
      setDone(t('done', { old: nameOf(old), new: nameOf(added) }));
      setOld(null);
      router.refresh();
    });
  }

  return (
    <section className={`${CARD} mt-6 p-4 sm:p-5`} data-testid="account-agents">
      <SectionTitle>{t('title')}</SectionTitle>
      <p className={HINT}>{t('chosen', { count: agents.chosen.length, limit: agents.limit })}</p>
      {done ? <FormMessage kind="success">{done}</FormMessage> : null}
      {agents.chosen.length === 0 ? <p className="mt-3 text-sm text-mute">{t('empty')}</p> : null}
      <ul className="mt-3 divide-y divide-line">
        {agents.chosen.map((agent) => (
          <li key={agent.agentId} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="flex items-center gap-2 text-sm font-medium">
              {nameOf(agent)}
              <Chip tone={agent.enabled ? 'ok' : 'neutral'}>{t(agent.enabled ? 'on' : 'off')}</Chip>
            </span>
            {agents.available.length > 0 ? (
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  setError(null);
                  setDone(null);
                  setOld(agent);
                }}
              >
                {t('swap')}
                <span className="sr-only"> {nameOf(agent)}</span>
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {agents.available.length === 0 ? <p className={HINT}>{t('noOther')}</p> : null}
      <Dialog
        open={old !== null}
        onClose={() => setOld(null)}
        title={old ? t('swapTitle', { name: nameOf(old) }) : ''}
        description={t('swapHelp')}
        size="sm"
        testId="swap-agent-dialog"
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setOld(null)}>
              {t('cancel')}
            </Button>
            <Button type="submit" form={`${id}-form`} loading={busy} data-testid="swap-agent-confirm">
              {t('swap')}
            </Button>
          </>
        }
      >
        <form {...nonCredentialFormProps} id={`${id}-form`} onSubmit={onSubmit} className="grid gap-4">
          <label className={LABEL}>
            {t('newAgent')}
            <select {...nonCredentialInputProps} name="addAgentId" required className={`mt-1 ${SELECT}`}>
              {agents.available.map((agent) => (
                <option key={agent.agentId} value={agent.agentId}>
                  {nameOf(agent)}
                </option>
              ))}
            </select>
          </label>
          <div>
            <ReasonField />
          </div>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        </form>
      </Dialog>
    </section>
  );
}

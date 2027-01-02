'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import type { Rows } from '@/lib/rows';

import { api } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { Chip, type ChipTone } from '../ui/chip';
import { Dialog } from '../ui/dialog';
import { CHECK, HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { Table } from '../ui/table';
import { usePages } from '../ui/use-pages';
import { ReasonDialog, ReasonField, reasonOf, type StaffStep } from './reason-dialog';
import { StaffReauthForm } from './staff-reauth-form';

type SubAdminRole = 'account_manager' | 'operations';
type Permission =
  | 'accounts.view'
  | 'members.view'
  | 'usage.view'
  | 'errors.view'
  | 'accounts.state'
  | 'accounts.limits'
  | 'accounts.agents'
  | 'catalogue.manage';
type Status = 'active' | 'app_pending' | 'invited' | 'link_over';

export interface TeamMember {
  staffId: string | null;
  email: string;
  role: 'platform_owner' | SubAdminRole;
  permissions: readonly Permission[];
  status: Status;
  linkUntil: string | null;
}
interface Draft {
  email: string;
  role: SubAdminRole;
  permissions: readonly Permission[];
  reason: string;
}

const ROLES: readonly SubAdminRole[] = ['account_manager', 'operations'];
const TONES: Record<Status, ChipTone> = {
  active: 'ok',
  app_pending: 'warn',
  invited: 'info',
  link_over: 'err',
};
/** Message keys have no dots. */
const keyOf = (p: Permission) => `can_${p.replace('.', '_')}` as `can_${'accounts_view'}`;

/** CR-020 C3 (US-117, US-131; API-181..API-183, API-218): invite, change, reset and remove sub-admins. */
export function StaffTeam({
  members,
  rows,
  allPermissions,
  rolePermissions,
}: {
  members: TeamMember[];
  /** How many people a page shows. */
  rows: Rows;
  allPermissions: readonly Permission[];
  rolePermissions: Record<SubAdminRole, readonly Permission[]>;
}) {
  const t = useTranslations('admin.staff');
  const router = useRouter();
  const [form, setForm] = useState<TeamMember | 'new' | null>(null);
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [shown, pages] = usePages('staff', t('title'), members, rows);

  function finish(text: string) {
    setDone(text);
    router.refresh();
  }
  function open(next: TeamMember | 'new') {
    setDone(null);
    setForm(next);
  }
  function ask({ staffId, email }: TeamMember, action: 'reset' | 'remove') {
    setDone(null);
    const path = `/admin/staff/${staffId}`;
    setStep({
      title: t(`${action}Title`, { email }),
      help: t(`${action}Help`),
      confirm: t(action),
      danger: action === 'remove',
      reauth: action === 'reset',
      request: (reason) =>
        action === 'reset'
          ? { path: `${path}/authenticator-reset`, method: 'POST', body: { reason } }
          : { path: `${path}?reason=${encodeURIComponent(reason)}`, method: 'DELETE' },
      onDone: () => finish(t(`${action}Done`, { email })),
    });
  }

  return (
    <>
      <div className="mb-4">
        <Button onClick={() => open('new')} data-testid="staff-invite">
          {t('invite')}
        </Button>
      </div>
      {done ? <FormMessage kind="success">{done}</FormMessage> : null}
      <Table
        caption={t('title')}
        captionHidden
        testId="staff-team"
        rows={shown}
        rowKey={(m) => m.staffId ?? m.email}
        rowHeader
        columns={[
          {
            key: 'email',
            header: t('email'),
            cell: (m) => (
              <bdi dir="ltr" className="break-all">
                {m.email}
              </bdi>
            ),
          },
          { key: 'role', header: t('role'), cell: (m) => t(`role_${m.role}`) },
          {
            key: 'status',
            header: t('status'),
            cell: (m) => (
              <span className="grid justify-items-start gap-1">
                <Chip tone={TONES[m.status]}>{t(`status_${m.status}`)}</Chip>
                {m.linkUntil && (m.status === 'invited' || m.status === 'app_pending') ? (
                  <span className="text-xs text-mute">{t('linkUntil', { date: m.linkUntil })}</span>
                ) : null}
              </span>
            ),
          },
          {
            key: 'permissions',
            header: t('permissions'),
            cell: (m) =>
              m.role === 'platform_owner'
                ? t('everything')
                : m.permissions.length === 0
                  ? t('nothing')
                  : m.permissions.map((p) => t(keyOf(p))).join(t('separator')),
          },
          {
            key: 'actions',
            header: t('actions'),
            headerHidden: true,
            cell: (m) =>
              m.role === 'platform_owner' ? null : (
                <span className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="xs" onClick={() => open(m)}>
                    {t(m.staffId ? 'change' : 'sendAgain')}
                    <span className="sr-only"> {m.email}</span>
                  </Button>
                  {m.staffId ? (
                    <>
                      <Button variant="secondary" size="xs" onClick={() => ask(m, 'reset')}>
                        {t('reset')}
                        <span className="sr-only"> {m.email}</span>
                      </Button>
                      <Button variant="danger" size="xs" onClick={() => ask(m, 'remove')}>
                        {t('remove')}
                        <span className="sr-only"> {m.email}</span>
                      </Button>
                    </>
                  ) : null}
                </span>
              ),
          },
        ]}
      />
      {pages}
      {form ? (
        <MemberDialog
          member={form === 'new' ? null : form}
          allPermissions={allPermissions}
          rolePermissions={rolePermissions}
          onClose={() => setForm(null)}
          onDone={finish}
        />
      ) : null}
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </>
  );
}

/** Who, which role and which permissions; then the password and the app code. An invitation is sent again with the same form. */
function MemberDialog({
  member,
  allPermissions,
  rolePermissions,
  onClose,
  onDone,
}: {
  member: TeamMember | null;
  allPermissions: readonly Permission[];
  rolePermissions: Record<SubAdminRole, readonly Permission[]>;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const t = useTranslations('admin.staff');
  const common = useTranslations('admin.reason');
  const locale = useLocale() as Locale;
  const id = useId();
  const first: SubAdminRole = member && member.role !== 'platform_owner' ? member.role : 'account_manager';
  const [role, setRole] = useState(first);
  const [chosen, setChosen] = useState<readonly Permission[]>(member?.permissions ?? rolePermissions[first]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const staffId = member?.staffId;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setDraft({
      email: member?.email ?? String(form.get('invitee') ?? '').trim(),
      role,
      permissions: chosen,
      reason: reasonOf(form),
    });
  }

  async function send({ email, ...change }: Draft, token: string): Promise<string | undefined> {
    const res = await api(locale, staffId ? `/admin/staff/${staffId}` : '/admin/staff', {
      method: staffId ? 'PATCH' : 'POST',
      headers: { 'X-Reauth-Token': token },
      body: staffId ? change : { email, ...change },
    });
    if (!res.ok) return res.problem.code === 'CONFLICT' ? t('already') : res.problem.title;
    onClose();
    onDone(t(staffId ? 'changeDone' : 'inviteDone', { email }));
    return undefined;
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={
        draft
          ? common('confirmTitle')
          : member
            ? t(staffId ? 'changeTitle' : 'sendAgainTitle', { email: member.email })
            : t('invite')
      }
      description={draft ? common('confirmHelp') : t(staffId ? 'changeHelp' : 'inviteHelp')}
      size="sm"
      testId="staff-member-dialog"
      footer={
        draft ? undefined : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" form={`${id}-form`} data-testid="staff-member-next">
              {t('next')}
            </Button>
          </>
        )
      }
    >
      {draft ? (
        <StaffReauthForm onConfirmed={(token) => send(draft, token)} onCancel={onClose} />
      ) : (
        <form {...nonCredentialFormProps} id={`${id}-form`} onSubmit={onSubmit} className="grid gap-4">
          {member ? null : (
            <label className={LABEL}>
              {t('email')}
              <input
                {...nonCredentialInputProps}
                type="email"
                name="invitee"
                required
                maxLength={254}
                dir="ltr"
                className={`mt-1 ${INPUT}`}
              />
            </label>
          )}
          <label className={LABEL}>
            {t('role')}
            <select
              {...nonCredentialInputProps}
              name="role"
              value={role}
              onChange={(e) => {
                const next = e.target.value as SubAdminRole;
                setRole(next);
                setChosen(rolePermissions[next]);
              }}
              className={`mt-1 ${SELECT}`}
            >
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {t(`role_${value}`)}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend className={LABEL}>{t('permissions')}</legend>
            <p className={HINT}>{t('permissionsHelp')}</p>
            <div className="mt-2 grid gap-2">
              {allPermissions.map((p) => (
                <label key={p} className="flex items-start gap-2 text-sm">
                  <input
                    {...nonCredentialInputProps}
                    type="checkbox"
                    name={p}
                    className={`mt-0.5 ${CHECK}`}
                    checked={chosen.includes(p)}
                    onChange={(e) =>
                      setChosen(e.target.checked ? [...chosen, p] : chosen.filter((other) => other !== p))
                    }
                  />
                  {t(keyOf(p))}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <ReasonField />
          </div>
        </form>
      )}
    </Dialog>
  );
}

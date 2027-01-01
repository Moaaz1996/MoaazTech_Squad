'use client';

import { useRouter } from 'next/navigation';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import type { Rows } from '@/lib/rows';

import { api, type ApiResult } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { fullLoad } from './full-load';
import { ReauthForm, type ReauthGrant } from './reauth-form';
import { rememberAccountName } from './session-events';
import { Button, buttonClasses } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { Chip } from './ui/chip';
import { Dialog, useConfirm } from './ui/dialog';
import { HINT, INPUT, LABEL, LINK, SELECT, SELECT_INLINE } from './ui/field';
import { Table } from './ui/table';
import { useFormMessage } from './ui/toast';
import { usePages } from './ui/use-pages';

type InvitedRole = 'admin' | 'member';
/** Member, Invitation and OwnershipTransfer as the API returns them (openapi.yaml). */
interface MemberView {
  userId: string;
  email: string;
  displayName: string | null;
  role: 'owner' | InvitedRole;
  joinedAt: string;
}
interface InvitationItem {
  id: string;
  email: string;
  role: InvitedRole;
  expiresAt: string;
}
interface OfferView {
  id: string;
  fromUserId: string;
  toUserId: string;
  expiresAt: string;
}
/** API `Place` (RULE-157). A member gets only the own one. */
interface PlaceView {
  id: string;
  state: 'free' | 'invited' | 'member';
  userId: string | null;
  invitationId: string | null;
  tokenLimit: number | null;
  parts: Numbers;
  setByHand: { platformSearches: boolean; activeTasks: boolean };
  used: Numbers & { tokens: number };
  /** RULE-135: what add-ons of this place still give, on top of the part. */
  addOns: Numbers;
}
/** API `TeamTotals`: what the plan gives the whole team, for the owner and the admins. */
interface TotalsView {
  limits: Numbers;
  used: Numbers;
}
interface Numbers {
  platformSearches: number;
  activeTasks: number;
}
type Message = { kind: 'error' | 'success'; text: string };

export interface MembersPanelProps {
  me: { userId: string; role: MemberView['role'] };
  organization: string;
  /** Null for a member, who does not see the list (RULE-107). */
  team: {
    members: MemberView[];
    invitations: InvitationItem[];
    seats: { limit: number; used: number };
    transfer: OfferView | null;
    totals: TotalsView;
    /** How many members, and how many invitations, a page shows. */
    rows: Rows;
    invitationRows: Rows;
  } | null;
  places: PlaceView[];
  /** The account waits for its activation: nobody can be invited yet (RULE-132). */
  readOnly: boolean;
}

/** The message of a refusal: some name a number or an address in their detail. */
function refusal(res: Extract<ApiResult<unknown>, { ok: false }>): string {
  return res.problem.detail ?? res.problem.title;
}

/**
 * CR-020 C2b (US-107, US-108; RULE-107..RULE-110, RULE-124): Settings → Members and invitations. The owner and the admins
 * see the people, the open invitations and the offer of the ownership; everyone can leave from here. The server and the
 * database decide every step again; this screen only leaves out what would be refused anyway.
 */
export function MembersPanel({ me, organization, team, places, readOnly }: MembersPanelProps) {
  const router = useRouter();
  const refresh = () => router.refresh();
  return (
    <>
      {team?.transfer ? (
        <OwnershipOffer
          me={me}
          organization={organization}
          members={team.members}
          transfer={team.transfer}
          onDone={refresh}
        />
      ) : null}
      {team ? (
        <>
          <InviteForm seats={team.seats} places={places} readOnly={readOnly} onDone={refresh} />
          <MemberTable
            me={me}
            members={team.members}
            rows={team.rows}
            places={places}
            totals={team.totals}
            canOffer={!team.transfer}
            onDone={refresh}
          />
          <Invitations
            invitations={team.invitations}
            rows={team.invitationRows}
            readOnly={readOnly}
            onDone={refresh}
          />
        </>
      ) : (
        <MyPlace place={places.find((p) => p.userId === me.userId)} />
      )}
      <LeaveOrganization organization={organization} role={me.role} />
    </>
  );
}

const nameOf = (member: MemberView | undefined) => member?.displayName ?? member?.email ?? '—';

/** RULE-157: the part of one person and what was used of it. */
function PlaceUse({ place }: { place: PlaceView }) {
  const t = useTranslations('members');
  const { parts, used, tokenLimit, addOns } = place;
  return (
    <ul className="space-y-0.5 text-sm">
      <li>{t('searchesOf', { used: used.platformSearches, limit: parts.platformSearches })}</li>
      {addOns.platformSearches ? <li>{t('extraSearches', { left: addOns.platformSearches })}</li> : null}
      <li>{t('tasksOf', { used: used.activeTasks, limit: parts.activeTasks })}</li>
      {addOns.activeTasks ? <li>{t('extraTasks', { left: addOns.activeTasks })}</li> : null}
      <li className="text-xs text-mute">
        {tokenLimit === null
          ? t('tokensUsed', { used: used.tokens })
          : t('tokensOf', { used: used.tokens, limit: tokenLimit })}
      </li>
    </ul>
  );
}

function MyPlace({ place }: { place: PlaceView | undefined }) {
  const t = useTranslations('members');
  if (!place) return null;
  return (
    <section aria-labelledby="my-place" className={`${CARD} p-4 sm:p-5`} data-testid="my-place">
      <SectionTitle id="my-place">{t('myPlace')}</SectionTitle>
      <div className="mt-3">
        <PlaceUse place={place} />
      </div>
      <p className={`mt-3 ${HINT}`}>{t('myPlaceHelp')}</p>
    </section>
  );
}

function InviteForm({
  seats,
  places,
  readOnly,
  onDone,
}: {
  seats: { limit: number; used: number };
  places: PlaceView[];
  readOnly: boolean;
  onDone: () => void;
}) {
  const t = useTranslations('members');
  const tr = useTranslations('accounts.role');
  const locale = useLocale() as Locale;
  const id = useId();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InvitedRole>('member');
  // EC-309: the parts are given away, so the next person starts with nothing until the owner changes them.
  const free = places.filter((p) => p.state === 'free');
  const nothingLeft =
    free.length > 0 && free.every((p) => p.parts.platformSearches === 0 || p.parts.activeTasks === 0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useFormMessage<Message>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const res = await api<InvitationItem>(locale, '/account/invitations', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { email, role },
    });
    setBusy(false);
    if (!res.ok) {
      const invalid = res.problem.errors?.some((e) => e.field === 'email');
      return setMessage({ kind: 'error', text: invalid ? t('emailInvalid') : refusal(res) });
    }
    setEmail('');
    setMessage({ kind: 'success', text: t('invited', { email: res.data.email }) });
    onDone();
  }

  return (
    <section aria-labelledby={`${id}-title`} className={`${CARD} p-4 sm:p-5`}>
      <SectionTitle id={`${id}-title`}>{t('inviteTitle')}</SectionTitle>
      <p className="mt-1 text-sm text-mute" data-testid="seats-used">
        {t('seats', { used: seats.used, limit: seats.limit })}
      </p>
      {readOnly ? <FormMessage kind="info">{t('readOnly')}</FormMessage> : null}
      {nothingLeft && !readOnly ? <FormMessage kind="info">{t('nothingLeft')}</FormMessage> : null}
      <form
        {...nonCredentialFormProps}
        onSubmit={(e) => void onSubmit(e)}
        noValidate
        className="mt-4"
        data-testid="invite-form"
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <div>
            <label className={LABEL} htmlFor={`${id}-invitee`}>
              {t('email')}
            </label>
            <input
              {...nonCredentialInputProps}
              id={`${id}-invitee`}
              name="invitedAddress"
              type="email"
              inputMode="email"
              dir="ltr"
              required
              maxLength={320}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`mt-1 ${INPUT}`}
              aria-describedby={`${id}-hint`}
            />
            <p id={`${id}-hint`} className={HINT}>
              {t('inviteHint')}
            </p>
          </div>
          <div>
            <label className={LABEL} htmlFor={`${id}-role`}>
              {t('role')}
            </label>
            <select
              {...nonCredentialInputProps}
              id={`${id}-role`}
              name="invitedRole"
              value={role}
              onChange={(e) => setRole(e.target.value as InvitedRole)}
              className={`mt-1 ${SELECT}`}
              aria-describedby={`${id}-role-hint`}
            >
              <option value="member">{tr('member')}</option>
              <option value="admin">{tr('admin')}</option>
            </select>
          </div>
        </div>
        <p id={`${id}-role-hint`} className={`mt-2 ${HINT}`} aria-live="polite">
          {role === 'admin' ? t('roleAdminHint') : t('roleMemberHint')}
        </p>
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        <Button type="submit" className="mt-4" loading={busy} disabled={readOnly || email.trim() === ''}>
          {t('invite')}
        </Button>
      </form>
    </section>
  );
}

function MemberTable({
  me,
  members,
  rows,
  places,
  totals,
  canOffer,
  onDone,
}: {
  me: MembersPanelProps['me'];
  members: MemberView[];
  rows: Rows;
  places: PlaceView[];
  totals: TotalsView;
  /** Only one offer of the ownership can be open. */
  canOffer: boolean;
  onDone: () => void;
}) {
  const t = useTranslations('members');
  const tr = useTranslations('accounts.role');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const id = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, pages] = usePages('members', t('listTitle'), members, rows);
  const [offerTo, setOfferTo] = useState<MemberView | null>(null);
  const [limiting, setLimiting] = useState<{ member: MemberView; place: PlaceView } | null>(null);
  const [message, setMessage] = useFormMessage<Message>();
  const [confirm, confirmElement] = useConfirm();

  async function change(member: MemberView, run: () => Promise<ApiResult<unknown>>, done: string) {
    setBusy(member.userId);
    setMessage(null);
    const res = await run();
    setBusy(null);
    setMessage(res.ok ? { kind: 'success', text: done } : { kind: 'error', text: refusal(res) });
    onDone(); // also after a refusal: somebody else may have changed it a moment ago
  }

  async function remove(member: MemberView) {
    const name = nameOf(member);
    const yes = await confirm({
      title: t('removeTitle', { name }),
      description: t('removeText', { name }),
      confirmLabel: t('remove'),
      tone: 'danger',
    });
    if (!yes) return;
    await change(
      member,
      () => api(locale, `/account/members/${member.userId}`, { method: 'DELETE' }),
      t('removed', { name }),
    );
  }

  async function offer(member: MemberView, grant: ReauthGrant) {
    setOfferTo(null);
    await change(
      member,
      () =>
        api(locale, '/account/ownership-transfer', {
          method: 'POST',
          headers: { 'X-Reauth-Token': grant.token },
          body: { toUserId: member.userId },
        }),
      t('transferSent', { name: nameOf(member) }),
    );
  }

  return (
    <section aria-labelledby={`${id}-title`} className="mt-8">
      <SectionTitle id={`${id}-title`}>{t('listTitle')}</SectionTitle>
      <p className="mt-1 max-w-prose text-sm text-mute" data-testid="team-totals">
        {t('teamTotals', {
          searches: totals.limits.platformSearches,
          searchesUsed: totals.used.platformSearches,
          tasks: totals.limits.activeTasks,
          used: totals.used.activeTasks,
        })}{' '}
        {t(me.role === 'owner' ? 'teamTotalsOwner' : 'teamTotalsAdmin')}
      </p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <div className="mt-3">
        <Table
          caption={t('listTitle')}
          captionHidden
          testId="member-list"
          rows={shown}
          rowKey={(m) => m.userId}
          rowHeader
          columns={[
            {
              key: 'person',
              header: t('person'),
              cell: (m) => (
                <span className="block min-w-0">
                  <bdi dir="auto" className="font-semibold break-words">
                    {nameOf(m)}
                  </bdi>
                  {m.userId === me.userId ? <span className="text-mute"> ({t('you')})</span> : null}
                  {m.displayName ? (
                    <bdi dir="ltr" className="block text-xs font-normal break-all text-mute">
                      {m.email}
                    </bdi>
                  ) : null}
                </span>
              ),
            },
            {
              key: 'role',
              header: t('role'),
              cell: (m) =>
                m.role === 'owner' || m.userId === me.userId ? (
                  <Chip tone={m.role === 'member' ? 'neutral' : 'accent'}>{tr(m.role)}</Chip>
                ) : (
                  <select
                    {...nonCredentialInputProps}
                    aria-label={t('roleOf', { name: nameOf(m) })}
                    value={m.role}
                    disabled={busy !== null}
                    className={`text-sm ${SELECT_INLINE}`}
                    onChange={(e) => {
                      const role = e.target.value as InvitedRole;
                      void change(
                        m,
                        () =>
                          api(locale, `/account/members/${m.userId}`, { method: 'PATCH', body: { role } }),
                        t('roleSaved'),
                      );
                    }}
                  >
                    <option value="member">{tr('member')}</option>
                    <option value="admin">{tr('admin')}</option>
                  </select>
                ),
            },
            {
              key: 'limits',
              header: t('limits'),
              cell: (m) => {
                const place = places.find((p) => p.userId === m.userId);
                if (!place) return '-';
                return (
                  <>
                    <PlaceUse place={place} />
                    {me.role === 'owner' ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        className="mt-1"
                        disabled={busy !== null}
                        onClick={() => setLimiting({ member: m, place })}
                      >
                        {t('changeLimits')}
                        <span className="sr-only"> {nameOf(m)}</span>
                      </Button>
                    ) : null}
                  </>
                );
              },
            },
            {
              key: 'joined',
              header: t('joined'),
              className: 'whitespace-nowrap',
              cell: (m) => <bdi>{format.dateTime(new Date(m.joinedAt), { dateStyle: 'medium' })}</bdi>,
            },
            {
              key: 'actions',
              header: t('actions'),
              headerHidden: true,
              cell: (m) =>
                m.role === 'owner' || m.userId === me.userId ? null : (
                  <span className="flex flex-wrap gap-2">
                    {me.role === 'owner' && m.role === 'admin' && canOffer ? (
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => setOfferTo(m)}
                      >
                        {t('transferTo')}
                        <span className="sr-only"> {nameOf(m)}</span>
                      </Button>
                    ) : null}
                    <Button
                      size="xs"
                      variant="danger"
                      loading={busy === m.userId}
                      disabled={busy !== null}
                      onClick={() => void remove(m)}
                    >
                      {t('remove')}
                      <span className="sr-only"> {nameOf(m)}</span>
                    </Button>
                  </span>
                ),
            },
          ]}
        />
      </div>
      {pages}
      {offerTo ? (
        <ReauthForm
          testId="offer-ownership"
          labels={{
            title: t('transferTitle', { name: nameOf(offerTo) }),
            help: t('transferHelp', { name: nameOf(offerTo) }),
            password: t('password'),
            submit: t('transferSubmit'),
            cancel: t('cancel'),
          }}
          onGranted={(grant) => offer(offerTo, grant)}
          onCancel={() => setOfferTo(null)}
        />
      ) : null}
      {limiting ? (
        <LimitsDialog
          name={nameOf(limiting.member)}
          place={limiting.place}
          others={places.filter((p) => p.id !== limiting.place.id)}
          totals={totals.limits}
          onClose={() => setLimiting(null)}
          onSaved={() => {
            setLimiting(null);
            setMessage({ kind: 'success', text: t('limitsSaved') });
            onDone();
          }}
        />
      ) : null}
      {confirmElement}
    </section>
  );
}

/** API-231 (RULE-157): the owner gives one person a part of the totals. An empty field is an equal part. */
function LimitsDialog({
  name,
  place,
  others,
  totals,
  onClose,
  onSaved,
}: {
  name: string;
  place: PlaceView;
  others: PlaceView[];
  totals: Numbers;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('members');
  const locale = useLocale() as Locale;
  const id = useId();
  const [searches, setSearches] = useState(
    place.setByHand.platformSearches ? String(place.parts.platformSearches) : '',
  );
  const [tasks, setTasks] = useState(place.setByHand.activeTasks ? String(place.parts.activeTasks) : '');
  const [tokens, setTokens] = useState(place.tokenLimit === null ? '' : String(place.tokenLimit));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const value = (text: string) => (text.trim() === '' ? null : Number(text));
    setBusy(true);
    setError(null);
    const res = await api(locale, `/account/places/${place.id}`, {
      method: 'PATCH',
      body: { searchPart: value(searches), taskPart: value(tasks), tokenLimit: value(tokens) },
    });
    setBusy(false);
    if (!res.ok) return setError(refusal(res));
    onSaved();
  }

  /** What the typed number does to the others, before it is saved. */
  function effect(key: keyof Numbers, text: string): string {
    const byHand = others.filter((p) => p.setByHand[key]);
    const equal = others.length - byHand.length;
    const most = totals[key] - byHand.reduce((sum, p) => sum + p.parts[key], 0);
    if (text.trim() === '') return t('equalPart', { part: Math.floor(most / (equal + 1)), most });
    const left = most - Number(text);
    if (left < 0) return t('tooMuch', { most });
    return equal > 0
      ? t('othersGet', { count: equal, part: Math.floor(left / equal), most })
      : t('staysUnused', { left, most });
  }

  const field = (
    key: string,
    label: string,
    hint: string,
    value: string,
    set: (text: string) => void,
    min: number,
  ) => (
    <div>
      <label className={LABEL} htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <input
        {...nonCredentialInputProps}
        id={`${id}-${key}`}
        name={key}
        type="number"
        inputMode="numeric"
        min={min}
        step={1}
        value={value}
        onChange={(e) => set(e.target.value)}
        aria-describedby={`${id}-${key}-hint`}
        className={`mt-1 ${INPUT}`}
      />
      <p id={`${id}-${key}-hint`} className={HINT} aria-live="polite">
        {hint}
      </p>
    </div>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('limitsTitle', { name })}
      description={t('limitsHelp')}
      size="sm"
      testId="member-limits"
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" form={`${id}-form`} loading={busy}>
            {t('limitsSave')}
          </Button>
        </>
      }
    >
      <form
        {...nonCredentialFormProps}
        id={`${id}-form`}
        onSubmit={(e) => void onSubmit(e)}
        className="grid gap-4"
      >
        {field(
          'searchPart',
          t('searchesPerMonth'),
          effect('platformSearches', searches),
          searches,
          setSearches,
          0,
        )}
        {field('taskPart', t('tasksAtOnce'), effect('activeTasks', tasks), tasks, setTasks, 0)}
        {field('tokenLimit', t('tokensPerMonth'), t('tokensHint'), tokens, setTokens, 1)}
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      </form>
    </Dialog>
  );
}

function Invitations({
  invitations,
  rows,
  readOnly,
  onDone,
}: {
  invitations: InvitationItem[];
  rows: Rows;
  readOnly: boolean;
  onDone: () => void;
}) {
  const t = useTranslations('members');
  const tr = useTranslations('accounts.role');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const id = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, pages] = usePages('invitations', t('invitationsTitle'), invitations, rows, 'invitations');
  const [message, setMessage] = useFormMessage<Message>();
  const [confirm, confirmElement] = useConfirm();

  async function change(invitation: InvitationItem, init: { method: string; path: string }, done: string) {
    setBusy(invitation.id);
    setMessage(null);
    const res = await api(locale, `/account/invitations/${invitation.id}${init.path}`, {
      method: init.method,
    });
    setBusy(null);
    setMessage(res.ok ? { kind: 'success', text: done } : { kind: 'error', text: refusal(res) });
    onDone();
  }

  async function cancel(invitation: InvitationItem) {
    const yes = await confirm({
      title: t('cancelInvitationTitle', { email: invitation.email }),
      description: t('cancelInvitationText'),
      confirmLabel: t('cancelInvitationConfirm'),
      tone: 'danger',
    });
    if (yes) await change(invitation, { method: 'DELETE', path: '' }, t('invitationCancelled'));
  }

  return (
    <section aria-labelledby={`${id}-title`} className="mt-8">
      <SectionTitle id={`${id}-title`}>{t('invitationsTitle')}</SectionTitle>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <div className="mt-3">
        <Table
          caption={t('invitationsTitle')}
          captionHidden
          testId="invitation-list"
          rows={shown}
          rowKey={(i) => i.id}
          rowHeader
          empty={t('invitationsEmpty')}
          columns={[
            {
              key: 'email',
              header: t('email'),
              cell: (i) => (
                <bdi dir="ltr" className="break-all">
                  {i.email}
                </bdi>
              ),
            },
            { key: 'role', header: t('role'), cell: (i) => tr(i.role) },
            {
              key: 'until',
              header: t('until'),
              cell: (i) => (
                <bdi>
                  {format.dateTime(new Date(i.expiresAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    hourCycle: 'h23',
                  })}
                </bdi>
              ),
            },
            {
              key: 'actions',
              header: t('actions'),
              headerHidden: true,
              cell: (i) => (
                <span className="flex flex-wrap gap-2">
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy !== null || readOnly}
                    onClick={() =>
                      void change(i, { method: 'POST', path: '/resend' }, t('resent', { email: i.email }))
                    }
                  >
                    {t('resend')}
                    <span className="sr-only"> {i.email}</span>
                  </Button>
                  <Button size="xs" variant="danger" disabled={busy !== null} onClick={() => void cancel(i)}>
                    {t('cancelInvitation')}
                    <span className="sr-only"> {i.email}</span>
                  </Button>
                </span>
              ),
            },
          ]}
        />
      </div>
      {pages}
      {confirmElement}
    </section>
  );
}

/** RULE-110, UC-032, EC-194: the open offer, for the owner who made it, the admin it is for and the other admins. */
function OwnershipOffer({
  me,
  organization,
  members,
  transfer,
  onDone,
}: {
  me: MembersPanelProps['me'];
  organization: string;
  members: MemberView[];
  transfer: OfferView;
  onDone: () => void;
}) {
  const t = useTranslations('members');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useFormMessage<Message>();
  const [confirm, confirmElement] = useConfirm();
  const person = (userId: string) => nameOf(members.find((m) => m.userId === userId));
  const date = format.dateTime(new Date(transfer.expiresAt), { dateStyle: 'long', timeStyle: 'short' });
  const mine = transfer.toUserId === me.userId;

  async function answer(init: { method: string; path: string }, done: string) {
    setBusy(true);
    const res = await api(locale, `/account/ownership-transfer${init.path}`, { method: init.method });
    setBusy(false);
    setMessage(res.ok ? { kind: 'success', text: done } : { kind: 'error', text: refusal(res) });
    onDone();
  }

  async function accept() {
    const yes = await confirm({
      title: t('acceptTitle', { organization }),
      description: t('acceptText'),
      confirmLabel: t('accept'),
      tone: 'primary',
    });
    if (yes) await answer({ method: 'POST', path: '/accept' }, t('accepted'));
  }

  return (
    <section
      aria-labelledby="ownership-offer"
      className="mb-6 rounded-card border-2 border-accent bg-surface p-4 sm:p-5"
      data-testid="ownership-offer"
    >
      <SectionTitle id="ownership-offer">{t('offerTitle')}</SectionTitle>
      <p className="mt-2 max-w-prose">
        {mine
          ? t('offerToYou', { name: person(transfer.fromUserId), organization, date })
          : me.role === 'owner'
            ? t('offerByYou', { name: person(transfer.toUserId), date })
            : t('offerOther', { from: person(transfer.fromUserId), to: person(transfer.toUserId), date })}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {mine ? (
          <Button loading={busy} onClick={() => void accept()}>
            {t('accept')}
          </Button>
        ) : null}
        {mine || me.role === 'owner' ? (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void answer({ method: 'DELETE', path: '' }, t('offerEnded'))}
          >
            {mine ? t('decline') : t('takeBack')}
          </Button>
        ) : null}
      </div>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      {confirmElement}
    </section>
  );
}

/** API-151 (RULE-109, EC-193): the owner gets the reason why not; everyone else goes to another account of theirs. */
function LeaveOrganization({ organization, role }: { organization: string; role: MemberView['role'] }) {
  const t = useTranslations('members');
  const locale = useLocale() as Locale;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmElement] = useConfirm();

  async function leave() {
    setError(null);
    if (role !== 'owner') {
      const yes = await confirm({
        title: t('leaveConfirmTitle', { organization }),
        description: t('leaveText'),
        confirmLabel: t('leave'),
        tone: 'danger',
      });
      if (!yes) return;
    }
    setBusy(true);
    const res = await api<{ accountId: string | null }>(locale, '/account/leave', { method: 'POST' });
    if (!res.ok) {
      setBusy(false);
      return setError(refusal(res));
    }
    rememberAccountName(null); // left on purpose: the next page has nothing to explain
    const next = res.data.accountId;
    const opened =
      next !== null &&
      (await api(locale, '/me/active-account', { method: 'POST', body: { accountId: next } })).ok;
    fullLoad(opened ? `/${locale}` : `/${locale}/choose-account`);
  }

  return (
    <section aria-labelledby="leave-title" className={`${CARD} mt-8 p-4 sm:p-5`} data-testid="leave">
      <SectionTitle id="leave-title">{t('leaveTitle', { organization })}</SectionTitle>
      <p className="mt-1 max-w-prose text-sm text-mute">
        {t('leaveText')}{' '}
        <Link href="/settings/privacy" className={LINK}>
          {t('leaveExport')}
        </Link>
      </p>
      <button
        type="button"
        className={`mt-4 ${buttonClasses('danger')}`}
        disabled={busy}
        onClick={() => void leave()}
      >
        {t('leave')}
      </button>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {confirmElement}
    </section>
  );
}

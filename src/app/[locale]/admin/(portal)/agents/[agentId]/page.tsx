import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { staffPage } from '@/app/_server/staff-pages';
import { AgentTestChat } from '@/components/admin/agent-test-chat';
import {
  CatalogueAgentAccounts,
  CatalogueAgentActions,
  CatalogueVersionActions,
} from '@/components/admin/catalogue-agent-actions';
import { CatalogueAgentForm, type CatalogueText } from '@/components/admin/catalogue-agent-form';
import { CatalogueTraining } from '@/components/admin/catalogue-training';
import { LanguageCheck } from '@/components/admin/language-check';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { VersionChanges } from '@/components/admin/version-changes';
import { FormMessage } from '@/components/form-message';
import { CARD, PageHeader, SectionTitle } from '@/components/ui/card';
import { Chip, type ChipTone } from '@/components/ui/chip';
import { HINT, LINK } from '@/components/ui/field';
import { isAppError } from '@/lib/errors';
import { toLocale, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';
import {
  catalogueAgentIdSchema,
  catalogueDetailQuerySchema,
  type CatalogueAgentDetail,
} from '@/modules/catalogue';

const TONE: Record<CatalogueAgentDetail['selected']['state'], ChipTone> = {
  draft: 'info',
  pending_approval: 'warn',
  published: 'ok',
  rejected: 'err',
};

/** US-113, US-128 (API-240; RULE-114): one agent: its text, its versions, who gets it. */
export default async function StaffAgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; agentId: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const { locale: raw, agentId } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);
  const t = await getTranslations('admin.agents');
  const page = await staffPage(locale, 'catalogue.manage');
  if (!page) return <NoStaffPermission title={t('title')} />;
  const { isPlatformOwner, staffId } = page.user;
  const asked = catalogueDetailQuerySchema.safeParse({ version: (await searchParams).version });
  if (!catalogueAgentIdSchema.safeParse(agentId).success || !asked.success) notFound();
  const detail = await container()
    .catalogue.detail(staffId, agentId, asked.data.version)
    .catch((error: unknown) => {
      if (isAppError(error) && error.code === 'NOT_FOUND') notFound();
      throw error;
    });
  const { agent, selected, plans } = detail;
  const name = locale === 'ar' ? agent.nameAr : agent.nameEn;
  const isCurrent = selected.version === agent.version;
  const live =
    agent.version === null || isCurrent
      ? null
      : (await container().catalogue.detail(staffId, agentId, agent.version)).selected;
  const open = agent.draftVersion ?? agent.pendingVersion;
  // The open draft, or the published text as the start of the next draft.
  const editable = selected.state === 'draft' || (open === null && (isCurrent || agent.version === null));
  const after = await versionFacts(selected);
  return (
    <>
      <p className="mb-3 text-sm">
        <Link href="/admin/agents" prefetch={false} className={LINK}>
          {t('back')}
        </Link>
      </p>
      <PageHeader
        title={<bdi>{name}</bdi>}
        subtitle={locale === 'ar' ? agent.roleAr : agent.roleEn}
        action={
          <Chip tone={agent.enabled ? 'ok' : 'neutral'} data-testid="agent-state">
            {t(agent.version === null ? 'notPublished' : agent.enabled ? 'on' : 'off')}
          </Chip>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <div className="grid content-start gap-6">
          {selected.state === 'pending_approval' ? (
            <FormMessage kind="info">{t(isPlatformOwner ? 'waitsForYou' : 'waitsForOwner')}</FormMessage>
          ) : null}
          {isPlatformOwner && !isCurrent && selected.state !== 'rejected' ? (
            <CatalogueVersionActions
              agentId={agent.id}
              version={selected.version}
              revision={selected.revision}
              waiting={selected.state === 'pending_approval'}
              again={selected.state === 'published'}
              languages={checkOf(selected)}
            />
          ) : null}
          {live ? (
            <VersionChanges
              live={live.version}
              fields={(await versionFacts(live)).map((fact, i) => ({
                ...fact,
                before: fact.value,
                after: after[i]?.value ?? '',
              }))}
            />
          ) : null}
          {editable ? (
            <CatalogueAgentForm
              key={selected.version}
              agentId={agent.id}
              text={selected}
              isOwner={isPlatformOwner}
            />
          ) : (
            <VersionText selected={selected} />
          )}
          <CatalogueTraining
            key={`training-${selected.version}`}
            agentId={agent.id}
            version={selected.version}
            items={selected.knowledge}
            canChange={selected.state === 'draft'}
            openDraft={open === null ? null : { version: open, isDraft: open === agent.draftVersion }}
            text={editable ? draftText(selected) : null}
            isOwner={isPlatformOwner}
          />
          <AgentTestChat
            key={`test-${selected.version}`}
            agentId={agent.id}
            version={selected.version}
            name={name}
            skills={selected.skills.map((s) => ({ key: s.key, name: locale === 'ar' ? s.nameAr : s.nameEn }))}
          />
        </div>
        <div className="grid content-start gap-6">
          {isPlatformOwner && !agent.builtin ? (
            <CatalogueAgentActions
              agent={{
                id: agent.id,
                name,
                enabled: agent.enabled,
                published: agent.version !== null,
                visibility: agent.visibility,
              }}
            />
          ) : null}
          <section className={`${CARD} p-4 sm:p-5`} data-testid="agent-plans">
            <SectionTitle>{t('whoHasIt')}</SectionTitle>
            <p className={HINT}>{t('accountsUsing', { count: detail.accountsUsing })}</p>
            {agent.builtin ? <p className="mt-3 text-sm">{t('coordinatorHelp')}</p> : null}
            {plans.length === 0 ? (
              <p className="mt-3 text-sm text-mute">
                {t(agent.visibility === 'all' ? 'noPlans' : 'noPlansRestricted')}
              </p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-1">
                {plans.map((p) => (
                  <li key={p.id}>
                    <Chip>
                      <bdi>{locale === 'ar' ? p.nameAr : p.nameEn}</bdi>
                    </Chip>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <LanguageCheck
            key={`check-${selected.version}`}
            agentId={agent.id}
            version={selected.version}
            last={
              selected.languageCheck && {
                ...selected.languageCheck,
                when: formatDateTime(new Date(selected.languageCheck.checkedAt), locale, DEFAULT_TIME_ZONE),
              }
            }
          />
          {detail.accounts && agent.visibility === 'restricted' ? (
            <CatalogueAgentAccounts agentId={agent.id} accounts={detail.accounts} />
          ) : null}
          <Versions detail={detail} locale={locale} />
        </div>
      </div>
    </>
  );
}

/** RULE-166: shown before the owner publishes. */
function checkOf({ languageCheck: check }: CatalogueAgentDetail['selected']) {
  if (!check?.current) return 'unchecked';
  return check.ar && check.en ? 'passed' : 'failed';
}

/** What a new draft with the same text sends (API-190). */
const draftText = (v: CatalogueAgentDetail['selected']): CatalogueText => ({
  nameEn: v.nameEn,
  nameAr: v.nameAr,
  roleEn: v.roleEn,
  roleAr: v.roleAr,
  aliases: v.aliases,
  disclaimer: v.disclaimer,
  instructions: v.instructions,
  skills: v.skills,
});

/** Every text of a version, in the order of the page; then the names of its training (RULE-147). */
async function versionFacts(v: CatalogueAgentDetail['selected']) {
  const t = await getTranslations('admin.agents');
  const facts = [
    ['nameEn', v.nameEn],
    ['nameAr', v.nameAr],
    ['roleEn', v.roleEn],
    ['roleAr', v.roleAr],
    ['aliases', v.aliases.join(' ')],
    ['disclaimer', t(`disclaimer_${v.disclaimer ?? 'none'}`)],
    ['instructions', v.instructions],
    [
      'skills',
      v.skills
        .map((s) =>
          [s.nameEn, s.nameAr, s.descriptionEn, s.descriptionAr, s.hintEn, s.hintAr, s.method].join('\n'),
        )
        .join('\n\n'),
    ],
    // EC-281: files that are refused are not part of the version.
    [
      'knowledge',
      v.knowledge
        .filter((k) => k.status !== 'refused')
        .map((k) => k.title)
        .join('\n'),
    ],
  ] as const;
  return facts.map(([key, value]) => ({ key, label: t(key), value }));
}

const isLong = (key: string) => key === 'instructions' || key === 'skills' || key === 'knowledge';

async function VersionText({ selected }: { selected: CatalogueAgentDetail['selected'] }) {
  const t = await getTranslations('admin.agents');
  const facts = await versionFacts(selected);
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="version-text">
      <SectionTitle>{t('versionTitle', { version: selected.version })}</SectionTitle>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {facts.map(({ key, label, value }) => (
          <div key={key} className={isLong(key) ? 'sm:col-span-2' : undefined}>
            <dt className="text-mute">{label}</dt>
            <dd className={isLong(key) ? 'mt-1 break-words whitespace-pre-wrap' : 'font-medium'} dir="auto">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

async function Versions({ detail, locale }: { detail: CatalogueAgentDetail; locale: Locale }) {
  const t = await getTranslations('admin.agents');
  const { agent, selected, versions } = detail;
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="agent-versions">
      <SectionTitle>{t('versions')}</SectionTitle>
      <ul className="mt-3 divide-y divide-line">
        {versions.map((v) => (
          <li key={v.version} className="py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/admin/agents/${agent.id}?version=${v.version}`}
                prefetch={false}
                className={LINK}
                aria-current={v.version === selected.version ? 'true' : undefined}
              >
                {t('versionTitle', { version: v.version })}
              </Link>
              <Chip tone={v.isCurrent ? 'ok' : v.state === 'published' ? 'neutral' : TONE[v.state]}>
                {t(v.isCurrent ? 'current' : `state_${v.state}`)}
              </Chip>
            </div>
            <p className="mt-1 text-xs text-mute">
              <bdi>{formatDateTime(new Date(v.createdAt), locale, DEFAULT_TIME_ZONE)}</bdi>
              {v.author ? (
                <>
                  {' · '}
                  <bdi className="break-all">{v.author}</bdi>
                </>
              ) : null}
            </p>
            {v.decisionReason ? (
              <p className="mt-1 text-xs text-mute">
                {t('decisionReason')} <bdi>{v.decisionReason}</bdi>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

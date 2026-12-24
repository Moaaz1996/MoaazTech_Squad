'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api, type Problem } from '../api-client';
import { MAX_FILE_BYTES, mimeFor, sha256Hex } from '../file-upload';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button, buttonClasses } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { Chip, type ChipTone } from '../ui/chip';
import { CHECK, HINT, INPUT, LABEL, LINK } from '../ui/field';
import { Icon } from '../ui/icons';
import type { CatalogueText } from './catalogue-agent-form';
import { ReasonDialog, type StaffStep } from './reason-dialog';
import { useSingleRun } from './use-single-run';

export interface TrainingItem {
  id: string;
  kind: 'file' | 'text';
  title: string;
  sizeBytes: number;
  status: 'uploading' | 'processing' | 'ready' | 'refused' | 'withdrawn';
  refusedReason: string | null;
  addedBy: string | null;
}

const ACCEPT = '.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv';
const MAX_TEXT = 20_000;
const TONE: Record<TrainingItem['status'], ChipTone> = {
  uploading: 'warn',
  processing: 'info',
  ready: 'ok',
  refused: 'err',
  withdrawn: 'neutral',
};
const problemText = ({ title, detail }: Problem) => (detail ? `${title} ${detail}` : title);

/**
 * US-144 (API-241..244; RULE-147): what a version of an agent learns from. Only a draft changes; the platform owner can
 * withdraw an item from every version at once.
 */
export function CatalogueTraining({
  agentId,
  version,
  items,
  canChange,
  openDraft,
  text,
  isOwner,
}: {
  agentId: string;
  version: number;
  items: TrainingItem[];
  /** The version is a draft. */
  canChange: boolean;
  /** Another version is the draft, or waits for approval. */
  openDraft: { version: number; isDraft: boolean } | null;
  /** The text of a new draft that starts from this version; null: it cannot start here. */
  text: CatalogueText | null;
  isOwner: boolean;
}) {
  const t = useTranslations('admin.agents');
  const te = useTranslations('errors');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [rights, setRights] = useState(false);
  const [writing, setWriting] = useState(false);
  const [length, setLength] = useState(0);
  const [reading, setReading] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState<string | null>(null);
  const [step, setStep] = useState<StaffStep | null>(null);
  const [busy, run] = useSingleRun();
  const number = new Intl.NumberFormat(intlLocaleOf(locale), { maximumFractionDigits: 1 });
  const agentPath = `/admin/catalogue/agents/${agentId}`;
  const path = `${agentPath}/versions/${version}/knowledge`;

  const start = (work: () => Promise<void>) =>
    void run(async () => {
      setErrors([]);
      setDone(null);
      await work();
      setReading(null);
      router.refresh();
    });

  /** Why the item cannot be used, or null. */
  const refusal = (item: TrainingItem) =>
    item.status === 'refused'
      ? t('fileRefused', { name: item.title, reason: t(`refused_${item.refusedReason ?? 'damaged'}`) })
      : null;

  async function check(item: TrainingItem): Promise<string | null> {
    const res = await api<TrainingItem>(locale, `${agentPath}/knowledge/${item.id}/complete`, {
      method: 'POST',
    });
    return res.ok
      ? refusal(res.data)
      : t('uploadFailed', { name: item.title, reason: problemText(res.problem) });
  }

  async function upload(file: File): Promise<string | null> {
    const failed = (reason: string) => t('uploadFailed', { name: file.name, reason });
    const mimeType = mimeFor(file.name);
    if (!mimeType || mimeType.startsWith('image/')) return failed(te('FILE_TYPE_NOT_ALLOWED'));
    if (file.size === 0) return failed(t('refused_no_text'));
    if (file.size > MAX_FILE_BYTES) return failed(te('FILE_TOO_LARGE'));
    const res = await api<{
      item: TrainingItem;
      upload: { url: string; headers: Record<string, string> } | null;
    }>(locale, path, {
      method: 'POST',
      body: {
        kind: 'file',
        title: file.name,
        mimeType,
        sizeBytes: file.size,
        sha256: await sha256Hex(file),
        rightsConfirmed: true,
      },
    });
    if (!res.ok) return failed(problemText(res.problem));
    const { item, upload: target } = res.data;
    if (target) {
      const put = await fetch(target.url, { method: 'PUT', headers: target.headers, body: file }).catch(
        () => null,
      );
      if (!put?.ok) return failed(t('uploadInterrupted'));
    }
    return check(item);
  }

  function onFiles(list: FileList | null) {
    const files = [...(list ?? [])];
    if (files.length === 0) return;
    start(async () => {
      if (!rights) return setErrors([t('rightsNeeded')]);
      const failed: string[] = [];
      for (const file of files) {
        setReading(file.name);
        const error = await upload(file);
        if (error) failed.push(error);
      }
      setErrors(failed);
      if (failed.length < files.length) setDone(t('trainingAdded', { count: files.length - failed.length }));
    });
  }

  function onText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      if (!rights) return setErrors([t('rightsNeeded')]);
      const value = (name: string) => String(form.get(name) ?? '').trim();
      const res = await api(locale, path, {
        method: 'POST',
        body: { kind: 'text', title: value('title'), text: value('text'), rightsConfirmed: true },
      });
      if (!res.ok) return setErrors([problemText(res.problem)]);
      setWriting(false);
      setLength(0);
      setDone(t('trainingAdded', { count: 1 }));
    });
  }

  return (
    <section
      className={`${CARD} p-4 sm:p-5`}
      aria-labelledby={`${id}-title`}
      data-testid="catalogue-training"
    >
      <SectionTitle id={`${id}-title`}>{t('knowledge')}</SectionTitle>
      <p className={HINT}>{t('trainingHelp')}</p>
      {items.length === 0 ? <p className="mt-3 text-sm text-mute">{t('trainingEmpty')}</p> : null}
      <ul className="mt-3 divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <bdi className="font-medium break-all">{item.title}</bdi>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
                <Chip tone={TONE[item.status]}>{t(`knowledge_${item.status}`)}</Chip>
                {item.kind === 'file' ? (
                  <span>
                    {t('fileSize', { size: number.format(Math.max(0.1, item.sizeBytes / 1024 / 1024)) })}
                  </span>
                ) : null}
                {item.addedBy ? <bdi className="break-all">{item.addedBy}</bdi> : null}
              </p>
              {item.status === 'refused' ? (
                <p className="mt-1 text-xs text-err">{t(`refused_${item.refusedReason ?? 'damaged'}`)}</p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-1">
              {item.status === 'uploading' || item.status === 'processing' ? (
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  onClick={() =>
                    start(async () => {
                      setReading(item.title);
                      const error = await check(item);
                      setErrors(error ? [error] : []);
                    })
                  }
                >
                  {t('checkAgain')}
                </Button>
              ) : null}
              {canChange ? (
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  aria-label={t('removeItem', { name: item.title })}
                  onClick={() =>
                    start(async () => {
                      const res = await api(locale, `${path}/${item.id}`, { method: 'DELETE' });
                      if (!res.ok) setErrors([problemText(res.problem)]);
                    })
                  }
                >
                  {t('remove')}
                </Button>
              ) : null}
              {isOwner && item.status === 'ready' ? (
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  aria-label={t('withdrawItem', { name: item.title })}
                  onClick={() =>
                    setStep({
                      title: t('withdrawTitle', { name: item.title }),
                      help: t('withdrawHelp'),
                      confirm: t('withdraw'),
                      danger: true,
                      reauth: true,
                      request: (reason) => ({
                        path: `${agentPath}/knowledge/${item.id}/withdraw`,
                        method: 'POST',
                        body: { reason },
                      }),
                      onDone: () => router.refresh(),
                    })
                  }
                >
                  {t('withdraw')}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {canChange ? (
        <div className="mt-3 grid gap-3">
          <label className="flex items-start gap-2 text-sm">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              className={`mt-0.5 ${CHECK}`}
              checked={rights}
              onChange={(e) => setRights(e.target.checked)}
            />
            {t('rights')}
          </label>
          <div className="flex flex-wrap gap-2">
            <label
              className={`${buttonClasses('primary', 'sm')} cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${busy ? 'pointer-events-none opacity-60' : ''}`}
            >
              <Icon name="plus" size={16} />
              {t('addFiles')}
              <input
                {...nonCredentialInputProps}
                type="file"
                multiple
                accept={ACCEPT}
                className="sr-only"
                disabled={busy}
                aria-describedby={`${id}-types`}
                data-testid="training-files"
                onChange={(e) => {
                  onFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            {writing ? null : (
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => setWriting(true)}>
                {t('addText')}
              </Button>
            )}
          </div>
          <p id={`${id}-types`} className={HINT}>
            {t('trainingFileTypes')}
          </p>
          {writing ? (
            <form
              {...nonCredentialFormProps}
              onSubmit={onText}
              className="grid gap-3"
              data-testid="training-text"
            >
              <label className={LABEL}>
                {t('textTitle')}
                <input
                  {...nonCredentialInputProps}
                  name="title"
                  required
                  maxLength={200}
                  dir="auto"
                  className={`mt-1 ${INPUT}`}
                />
              </label>
              <div>
                <label className={LABEL} htmlFor={`${id}-text`}>
                  {t('textContent')}
                </label>
                <textarea
                  {...nonCredentialInputProps}
                  id={`${id}-text`}
                  name="text"
                  required
                  rows={8}
                  dir="auto"
                  onChange={(e) => setLength([...e.target.value].length)}
                  aria-describedby={`${id}-count`}
                  className={`mt-1 ${INPUT}`}
                />
                <p id={`${id}-count`} className={length > MAX_TEXT ? 'mt-1 text-xs text-err' : HINT}>
                  {t('textCount', { count: number.format(length), max: number.format(MAX_TEXT) })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" loading={busy}>
                  {t('add')}
                </Button>
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => setWriting(false)}>
                  {t('cancel')}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      ) : openDraft ? (
        openDraft.isDraft ? (
          <p className="mt-3 text-sm">
            <Link
              href={`/admin/agents/${agentId}?version=${openDraft.version}`}
              prefetch={false}
              className={LINK}
            >
              {t('draftExists', { version: openDraft.version })}
            </Link>
          </p>
        ) : null
      ) : text ? (
        <div className="mt-3">
          <p className="text-sm text-mute">{t('trainingNeedsDraft')}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            onClick={() =>
              setStep({
                title: t('startDraftTitle'),
                help: t('startDraftHelp'),
                confirm: t('startDraft'),
                request: (reason) => ({
                  path: `${agentPath}/versions`,
                  method: 'POST',
                  body: { ...text, submit: false, reason },
                }),
                onDone: () => {
                  router.push(`/${locale}/admin/agents/${agentId}`);
                  router.refresh();
                },
              })
            }
          >
            {t('startDraft')}
          </Button>
        </div>
      ) : null}
      <div role="status" className="mt-3 text-sm text-mute empty:hidden">
        {reading ? t('uploadBusy', { name: reading }) : null}
      </div>
      {done ? <FormMessage kind="success">{done}</FormMessage> : null}
      {errors.map((error) => (
        <FormMessage key={error} kind="error">
          {error}
        </FormMessage>
      ))}
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}

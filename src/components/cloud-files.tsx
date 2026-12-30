'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useId, useState, type ReactNode } from 'react';

import { Link } from '@/lib/i18n/navigation';
import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { importFile, MAX_FILES, type UploadResult, type UploadTarget } from './file-upload';
import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { CHECK, HINT, LABEL, LINK } from './ui/field';
import { Icon } from './ui/icons';
import { SkeletonList } from './ui/skeleton';

export interface FileSource {
  id: string;
  provider: 'microsoft' | 'google';
  address: string;
}
/** What the page knows about connected files (server side: `cloudFilesFor`). */
export interface CloudFiles {
  sources: FileSource[];
  /** An app for files is open for this account, but nothing is connected. */
  offer: boolean;
  /** The person comes back from Google's window. */
  picked: { source: FileSource; ids: string[] } | null;
}
/** A chosen file; `send` copies it on the server. */
export interface CloudFile {
  name: string;
  send: (target: UploadTarget) => Promise<UploadResult>;
}
interface Entry {
  id: string;
  name: string;
  folder: boolean;
  allowed: boolean;
}

/**
 * CR-035 (US-148, RULE-150): files from OneDrive (our own page of folders) or Google Drive (Google's window, then back here). Only the
 * chosen files are read.
 */
export function useCloudFiles({
  cloud,
  place,
  limit = MAX_FILES,
  disabled,
  size,
  onChosen,
  onLeave,
}: {
  cloud: CloudFiles;
  /** `knowledge` or the conversation. */
  place: string;
  limit?: number;
  disabled?: boolean;
  size: 'sm' | 'md';
  onChosen: (files: CloudFile[]) => void;
  /** Before the browser goes to Google. */
  onLeave?: () => void;
}): { button: ReactNode; dialog: ReactNode } {
  const t = useTranslations('cloudFiles');
  const locale = useLocale() as Locale;
  const id = useId();
  const [picked, setPicked] = useState(cloud.picked);
  const [open, setOpen] = useState(cloud.picked !== null);
  const [sourceId, setSourceId] = useState(cloud.sources[0]?.id ?? '');
  const [chosen, setChosen] = useState<Entry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const source = cloud.sources.find((s) => s.id === sourceId);
  const count = picked ? Math.min(picked.ids.length, limit) : chosen.length;

  function close() {
    setOpen(false);
    setChosen([]);
    setError(null);
    if (!picked) return;
    setPicked(null);
    window.history.replaceState(null, '', window.location.pathname); // a reload must not ask again
  }
  function add() {
    const files: CloudFile[] = picked
      ? picked.ids.slice(0, limit).map((fileId, i) => ({
          name: t('fileNumber', { number: i + 1 }),
          send: (target) => importFile(locale, picked.source.id, fileId, target),
        }))
      : chosen.map((entry) => ({
          name: entry.name,
          send: (target) => importFile(locale, sourceId, entry.id, target),
        }));
    close();
    onChosen(files);
  }
  async function toGoogle() {
    setLeaving(true);
    const res = await api<{ url: string }>(locale, `/apps/${sourceId}/files/window`, {
      method: 'POST',
      body: { place },
    });
    if (!res.ok) {
      setLeaving(false);
      return setError(res.problem.title);
    }
    onLeave?.();
    window.location.assign(res.data.url);
  }

  const button =
    cloud.sources.length > 0 ? (
      <Button
        variant="secondary"
        size={size}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        data-testid="cloud-files"
      >
        <Icon name="file" size={16} />
        {t('button')}
      </Button>
    ) : cloud.offer && place === 'knowledge' ? (
      <Link href="/settings/apps" className={`text-sm ${LINK}`}>
        {t('connectFirst')}
      </Link>
    ) : null;

  const dialog = (
    <Dialog
      open={open}
      onClose={close}
      title={t('title')}
      description={picked ? undefined : t('help')}
      testId="cloud-files-dialog"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t('cancel')}
          </Button>
          {picked || source?.provider === 'microsoft' ? (
            <Button disabled={count === 0} onClick={add} data-testid="cloud-files-add">
              {t('add', { count })}
            </Button>
          ) : (
            <Button disabled={leaving || !source} onClick={() => void toGoogle()}>
              {t('openGoogle')}
            </Button>
          )}
        </>
      }
    >
      {picked ? (
        <p className="text-sm">
          {count === 0 ? t('nonePicked') : t('picked', { count })}{' '}
          {picked.ids.length > limit ? t('tooMany', { max: limit }) : null}
        </p>
      ) : (
        <>
          {cloud.sources.length > 1 ? (
            <fieldset className="mb-4">
              <legend className={LABEL}>{t('account')}</legend>
              {cloud.sources.map((s) => (
                <label key={s.id} className="mt-2 flex items-center gap-2 text-sm">
                  <input
                    {...nonCredentialInputProps}
                    type="radio"
                    name={`${id}-source`}
                    checked={s.id === sourceId}
                    onChange={() => {
                      setSourceId(s.id);
                      setChosen([]);
                    }}
                  />
                  <span>
                    {t(s.provider)} · <bdi dir="ltr">{s.address}</bdi>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}
          {open && source?.provider === 'microsoft' ? (
            <Folders
              key={source.id}
              connectionId={source.id}
              chosen={chosen}
              limit={limit}
              onChange={setChosen}
            />
          ) : (
            <p className="text-sm">{t('googleHelp')}</p>
          )}
        </>
      )}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </Dialog>
  );
  return { button, dialog };
}

function Folders({
  connectionId,
  chosen,
  limit,
  onChange,
}: {
  connectionId: string;
  chosen: Entry[];
  limit: number;
  onChange: (files: Entry[]) => void;
}) {
  const t = useTranslations('cloudFiles');
  const locale = useLocale() as Locale;
  const [path, setPath] = useState<Entry[]>([]);
  const [list, setList] = useState<{ entries: Entry[]; more: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Only the answer for the folder that was opened last counts. */
  const asked = useRef(0);
  const load = useCallback(
    (folder?: Entry) => {
      const turn = ++asked.current;
      return api<{ entries: Entry[]; more: boolean }>(
        locale,
        `/apps/${connectionId}/files${folder ? `?folder=${encodeURIComponent(folder.id)}` : ''}`,
      ).then((res) => {
        if (turn !== asked.current) return;
        if (res.ok) setList(res.data);
        else setError(res.problem.title);
      });
    },
    [connectionId, locale],
  );
  useEffect(() => {
    void load();
  }, [load]);

  function go(next: Entry[]) {
    setPath(next);
    setList(null);
    setError(null);
    void load(next.at(-1));
  }
  const isChosen = (e: Entry) => chosen.some((c) => c.id === e.id);
  return (
    <div>
      <nav aria-label={t('path')} className="flex flex-wrap items-center gap-1 text-sm">
        <button type="button" className={LINK} onClick={() => go([])}>
          {t('top')}
        </button>
        {path.map((folder, i) => (
          <span key={folder.id} className="flex items-center gap-1">
            <Icon name="chevron" size={14} className="text-mute rtl:-scale-x-100" />
            <button type="button" className={LINK} onClick={() => go(path.slice(0, i + 1))}>
              <bdi>{folder.name}</bdi>
            </button>
          </span>
        ))}
      </nav>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {!list && !error ? (
        <div className="mt-3">
          <SkeletonList rows={3} />
        </div>
      ) : null}
      {list?.entries.length === 0 ? <p className={HINT}>{t('emptyFolder')}</p> : null}
      <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto" data-testid="cloud-entries">
        {list?.entries.map((entry) => (
          <li key={entry.id}>
            {entry.folder ? (
              <button
                type="button"
                onClick={() => go([...path, entry])}
                className="flex w-full items-center gap-2 rounded-control px-2 py-2 text-start text-sm hover:bg-surface-2"
              >
                <Icon name="chevron" size={16} className="text-mute rtl:-scale-x-100" />
                <bdi className="min-w-0 font-medium break-all">{entry.name}</bdi>
              </button>
            ) : (
              <label
                className={`flex items-center gap-2 rounded-control px-2 py-2 text-sm ${entry.allowed ? 'hover:bg-surface-2' : 'text-mute'}`}
              >
                <input
                  {...nonCredentialInputProps}
                  type="checkbox"
                  className={CHECK}
                  checked={isChosen(entry)}
                  disabled={!entry.allowed || (!isChosen(entry) && chosen.length >= limit)}
                  onChange={(e) =>
                    onChange(e.target.checked ? [...chosen, entry] : chosen.filter((c) => c.id !== entry.id))
                  }
                />
                <span className="min-w-0">
                  <bdi className="break-all">{entry.name}</bdi>
                  {entry.allowed ? null : <span className="block text-xs">{t('notAllowed')}</span>}
                </span>
              </label>
            )}
          </li>
        ))}
      </ul>
      {list?.more ? <p className={HINT}>{t('more')}</p> : null}
    </div>
  );
}

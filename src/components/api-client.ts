'use client';

import { withReference } from '@/lib/error-reference';
import type { Locale } from '@/lib/i18n/config';

import { countsAsActivity } from '@/lib/session-activity';

import { accountHeader } from './account-header';
import {
  ACCOUNT_SWITCHED_EVENT,
  MEMBERSHIP_ENDED_EVENT,
  noteActivity,
  SESSION_ENDED_EVENT,
} from './session-events';

/**
 * Browser → /api/v1 helper: CSRF header, JSON, error language (api-documentation.md §1) and, on signed-in pages,
 * the account the page was rendered for (`X-Account-Id`, CR-020 C1).
 */
export interface Problem {
  code: string;
  title: string;
  detail?: string;
  status: number;
  /** Field errors (VALIDATION_FAILED, AGENT_NAME_TAKEN). */
  errors?: { field: string; message: string }[];
  /** Agents involved (AGENT_NAME_TAKEN: the agents that already use the name). */
  agents?: { agentId: string; name: string }[];
  /** CONFIRMATION_REQUIRED (RULE-003). */
  confirmToken?: string;
  count?: number;
  /** NO_VALID_ADDRESSEE (RULE-005): unknown or disabled mentions with suggestions. */
  notices?: { code: string; mention: string; suggestions?: { agentId: string; name: string }[] }[];
  /** KB_DUPLICATE_OR_CONFLICT (RULE-020): the existing items the new one duplicates or contradicts. */
  candidates?: { kbItemId: string; flag: 'duplicate' | 'conflict'; excerpt: string }[];
  /** DOCUMENT_NAME_EXISTS (ENH-005): the live document that already has the file name. */
  existingDocument?: { id: string; filename: string };
  /** CR-017 PASSWORD_TOO_WEAK (RULE-092): every rule the new password broke. */
  reasons?: string[];
}

export type ApiResult<T> =
  { ok: true; status: number; data: T } | { ok: false; status: number; problem: Problem };

export async function api<T>(
  locale: Locale,
  path: string,
  init: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    /** CR-012 (ADR-021): a pending delete sent while the page is left (body ≤ 64 KiB). */
    keepalive?: boolean;
  } = {},
): Promise<ApiResult<T>> {
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? 'GET',
    headers: {
      'X-Requested-With': 'msq',
      'Accept-Language': locale,
      ...accountHeader(),
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: 'same-origin',
    cache: 'no-store',
    ...(init.keepalive ? { keepalive: true } : {}),
  });
  // CR-020 C2 (ADR-038 §2): the server moved its idle deadline; the page's own clock follows.
  if (res.ok && countsAsActivity(init.method ?? 'GET', new URL(`/api/v1${path}`, 'http://app')))
    noteActivity();
  if (res.status === 204) return { ok: true, status: 204, data: undefined as T };
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) return { ok: true, status: res.status, data: json as T };
  return refused(locale, res, json);
}

/** A file that the API makes now (API-282): the same rules and errors as `api`, the answer as a file. */
export async function apiFile(
  locale: Locale,
  path: string,
): Promise<ApiResult<{ blob: Blob; name: string; headers: Headers }>> {
  const res = await fetch(`/api/v1${path}`, {
    headers: { 'X-Requested-With': 'msq', 'Accept-Language': locale, ...accountHeader() },
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!res.ok) return refused(locale, res, await res.json().catch(() => null));
  noteActivity();
  const name = /filename="([^"]+)"/u.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'file';
  return { ok: true, status: res.status, data: { blob: await res.blob(), name, headers: res.headers } };
}

function refused(
  locale: Locale,
  res: Response,
  json: unknown,
): { ok: false; status: number; problem: Problem } {
  const problem = (json ?? {}) as Partial<Problem> & { reference?: string };
  if (problem.code === 'ACCOUNT_SWITCHED') window.dispatchEvent(new Event(ACCOUNT_SWITCHED_EVENT));
  if (problem.code === 'MEMBERSHIP_ENDED') window.dispatchEvent(new Event(MEMBERSHIP_ENDED_EVENT));
  if (problem.code === 'SESSION_IDLE_TIMEOUT') window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
  return {
    ok: false,
    status: res.status,
    problem: {
      code: problem.code ?? 'INTERNAL_ERROR',
      title:
        problem.title && problem.reference
          ? withReference(problem.title, problem.reference, locale)
          : (problem.title ?? res.statusText),
      detail: problem.detail,
      status: res.status,
      errors: problem.errors,
      agents: problem.agents,
      confirmToken: problem.confirmToken,
      count: problem.count,
      notices: problem.notices,
      candidates: problem.candidates,
      existingDocument: problem.existingDocument,
      reasons: problem.reasons,
    },
  };
}

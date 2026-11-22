/**
 * @mention parsing (RULE-001, RULE-003, RULE-005, RULE-006, EC-002, EC-003, EC-005, EC-052).
 *
 * Names and aliases are matched after the same normalisation as the database unique index
 * (`app.normalize_alias`: case, accents, Arabic letter forms, diacritics, tatweel, spaces). The parser itself
 * is pure: it lists candidate spellings for every "@"; the caller normalises them with the database function
 * and passes the results back to {@link resolveMentions}.
 */

/** Words after "@" tried for multi-word names ("@Business Analyst", "@محلل الأعمال"). */
export const MAX_NAME_WORDS = 4;

/** `@team` (and Arabic forms) addresses all enabled agents and always needs confirmation (RULE-003). */
export const TEAM_WORDS = ['team', 'الفريق', 'فريق'] as const;

const TRAILING_PUNCTUATION = /[.,!?;:،؛؟)\]}"'»”’…]+$/u;
const LEADING_BOUNDARY = /[\p{L}\p{N}_.+-]/u;

export interface MentionCandidate {
  /** Number of words after "@" this spelling covers. */
  words: number;
  /** Spelling as written (trailing punctuation removed). */
  text: string;
  /** Character range of "@" + the covered words in the message. */
  start: number;
  end: number;
}

export interface MentionSite {
  start: number;
  /** Candidate spellings, longest first; underscores also tried as spaces ("@Business_Analyst"). */
  candidates: MentionCandidate[];
  /** First word as written, used for "Agent not found" notices. */
  firstWord: MentionCandidate;
}

/** Finds every "@" that starts a mention (not inside an e-mail address) and its candidate spellings. */
export function findMentionSites(text: string): MentionSite[] {
  const sites: MentionSite[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '@') continue;
    const before = i > 0 ? (text[i - 1] ?? ' ') : ' ';
    if (LEADING_BOUNDARY.test(before)) continue; // e.g. name@example.com
    const lineEnd = text.indexOf('\n', i);
    const rest = text.slice(i + 1, lineEnd === -1 ? undefined : lineEnd);
    const wordRe = /\S+/gu;
    const words: { text: string; end: number }[] = [];
    for (const m of rest.matchAll(wordRe)) {
      if (words.length === 0 && m.index !== 0) break; // "@ BA": not a mention
      if (words.length >= MAX_NAME_WORDS || m[0].startsWith('@')) break;
      words.push({ text: m[0], end: i + 1 + m.index + m[0].length });
    }
    if (words.length === 0) continue;
    const candidates: MentionCandidate[] = [];
    for (let n = words.length; n >= 1; n--) {
      const raw = rest.slice(0, (words[n - 1]?.end ?? i + 1) - i - 1);
      const trimmed = raw.replace(TRAILING_PUNCTUATION, '');
      if (!trimmed) continue;
      const end = i + 1 + trimmed.length;
      candidates.push({ words: n, text: trimmed, start: i, end });
    }
    const firstWord = candidates.find((c) => c.words === 1);
    if (!firstWord) continue;
    sites.push({ start: i, candidates, firstWord });
  }
  return sites;
}

/** All spellings to normalise for a set of sites (underscore variants included). */
export function spellings(sites: MentionSite[]): string[] {
  const out = new Set<string>();
  for (const site of sites) {
    for (const c of site.candidates) {
      out.add(c.text);
      if (c.text.includes('_')) out.add(c.text.replaceAll('_', ' '));
    }
  }
  return [...out];
}

export interface AgentEntry {
  id: string;
  enabled: boolean;
  /** Normalised names and aliases of the agent (agent_alias.alias_norm). */
  norms: string[];
}

export interface ResolvedMention {
  kind: 'agent' | 'team' | 'unknown';
  agentId?: string;
  /** Text as written, without "@". */
  mention: string;
  start: number;
  end: number;
}

/**
 * Resolves each site to the longest name or alias that matches, `@team`, or an unknown mention.
 * `normalized` maps every spelling from {@link spellings} to its database normalisation.
 */
export function resolveMentions(
  sites: MentionSite[],
  normalized: Map<string, string>,
  agents: AgentEntry[],
): ResolvedMention[] {
  const byNorm = new Map<string, string>();
  for (const agent of agents) for (const norm of agent.norms) byNorm.set(norm, agent.id);
  const team = new Set<string>(TEAM_WORDS.map((w) => w.toLowerCase()));
  const out: ResolvedMention[] = [];
  let consumedUntil = -1;
  for (const site of sites) {
    if (site.start < consumedUntil) continue; // "@" inside an already matched multi-word name
    let match: ResolvedMention | undefined;
    for (const c of site.candidates) {
      const forms = [c.text, c.text.replaceAll('_', ' ')].map((s) => normalized.get(s) ?? '');
      const agentId = forms.map((f) => byNorm.get(f)).find(Boolean);
      if (agentId) {
        match = { kind: 'agent', agentId, mention: c.text, start: c.start, end: c.end };
        break;
      }
      if (c.words === 1 && forms.some((f) => team.has(f))) {
        match = { kind: 'team', mention: c.text, start: c.start, end: c.end };
        break;
      }
    }
    match ??= {
      kind: 'unknown',
      mention: site.firstWord.text,
      start: site.firstWord.start,
      end: site.firstWord.end,
    };
    consumedUntil = match.end;
    out.push(match);
  }
  return out;
}

/** The message without its mentions (RULE-009, EC-052: a message of mentions only is empty). */
export function withoutMentions(text: string, mentions: ResolvedMention[]): string {
  let out = '';
  let last = 0;
  for (const m of [...mentions].sort((a, b) => a.start - b.start)) {
    out += text.slice(last, m.start);
    last = m.end;
  }
  return out + text.slice(last);
}

/** Edit distance (Levenshtein) for suggestions. */
export function editDistance(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (x[i - 1] === y[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[y.length] ?? 0;
}

/** Similarity 0..1 between a mention and a name: edit distance, a bonus for prefix matches. */
export function similarity(mention: string, name: string): number {
  if (!mention || !name) return 0;
  const m = Array.from(mention);
  const n = Array.from(name);
  const base = 1 - editDistance(mention, name) / Math.max(m.length, n.length);
  const prefix = name.startsWith(mention) || mention.startsWith(name) ? 0.4 : m[0] === n[0] ? 0.15 : 0;
  return Math.min(1, base + prefix);
}

export const SUGGESTION_THRESHOLD = 0.3;

/** RULE-005: up to 3 closest enabled agents for an unknown mention, best first. */
export function suggest(mentionNorm: string, agents: AgentEntry[], max = 3): string[] {
  return agents
    .filter((a) => a.enabled)
    .map((a) => ({ id: a.id, score: Math.max(0, ...a.norms.map((n) => similarity(mentionNorm, n))) }))
    .filter((s) => s.score >= SUGGESTION_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((s) => s.id);
}

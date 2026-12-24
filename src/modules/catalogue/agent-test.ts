import type { StaffDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { answerLanguage, type Language } from '@/lib/text-direction';
import {
  AnswerGuard,
  CONFIDENTIALITY_DECLINE,
  buildSystemPrompt,
  confidentialTextFor,
  withDisclaimer,
} from '@/modules/agents';
import { NFR012_INPUT_TOKENS, estimateTokens } from '@/modules/ai';
import { orQuery } from '@/modules/kb';
import { EXPERTISE_TOKEN_BUDGET, EXPERTISE_TOP_K, expertiseBlock, fitExpertise } from '@/modules/retrieval';

import type { AgentTestInput } from './schemas';
import * as repo from './training-repo';

/** RULE-143 (P): test messages of the whole platform per UTC day. */
export const TESTS_PER_DAY = 200;

/** API `AgentTestResult`. */
export interface AgentTestResult {
  text: string;
  version: number;
  modelId: string;
  tokensIn: number;
  tokensOut: number;
  testsLeftToday: number;
}

/** The platform's own AI connections (`PlatformAiService`); handed in, since only the admin host may use them (RULE-113). */
export interface PlatformAnswers {
  assertConnected(staffId: string): Promise<void>;
  answer(
    staffId: string,
    call: { system: string; messages: ChatMessage[]; modelId?: string },
  ): Promise<{ text: string; modelId: string; tokensIn: number; tokensOut: number; costMicros: number }>;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentTestDeps {
  /** Undefined while the staff connection is not configured: the page answers 503. */
  db: StaffDb | undefined;
  platformAi: PlatformAnswers;
  testsPerDay?: number;
}

/**
 * CR-022 (US-140; FR-158; RULE-143; ADR-043 §4): one message of a test chat with a version of an agent. The same prompt,
 * expertise and answer check as for a customer, on the platform's own connection, without tools and without any customer
 * data. The text is neither stored nor logged; only the numbers are kept.
 */
export class AgentTestService {
  constructor(private readonly deps: AgentTestDeps) {}

  async run(
    staffId: string,
    agentId: string,
    version: number,
    input: AgentTestInput,
    fallback: Language,
  ): Promise<AgentTestResult> {
    const { db, platformAi } = this.deps;
    if (!db) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'STAFF_DATABASE_URL is not configured.' });
    await platformAi.assertConnected(staffId); // EC-267: before a place of the day is used
    const start = await repo.startTest(db, staffId, agentId, version, this.deps.testsPerDay ?? TESTS_PER_DAY);
    const question = input.messages.at(-1)?.text ?? '';
    const language = answerLanguage('auto', question, fallback);
    const query = orQuery(question);
    const found = query
      ? await repo.searchTestExpertise(db, staffId, agentId, version, query, EXPERTISE_TOP_K)
      : [];
    const block = expertiseBlock(fitExpertise(found, EXPERTISE_TOKEN_BUDGET));
    const system = buildSystemPrompt(start, start.instructions, language);
    const answer = await platformAi.answer(staffId, {
      system,
      messages: fitChat(
        input.messages,
        [question, ...(block.length ? ['', ...block] : [])].join('\n'),
        system,
      ),
      modelId: input.modelId,
    });
    const { modelId, tokensIn, tokensOut, costMicros } = answer;
    await repo.finishTest(db, staffId, start.usageId, { modelId, tokensIn, tokensOut, costMicros });
    const guard = new AnswerGuard(confidentialTextFor(start, start.instructions));
    guard.push(answer.text);
    const text = guard.finish() ? CONFIDENTIALITY_DECLINE[language] : answer.text;
    return {
      text: withDisclaimer(text, start.disclaimer, language),
      version,
      modelId,
      tokensIn,
      tokensOut,
      testsLeftToday: start.left,
    };
  }
}

/** The newest messages that fit in the input budget of an answer (NFR-012); the last one is `prompt`. */
function fitChat(messages: AgentTestInput['messages'], prompt: string, system: string): ChatMessage[] {
  const chat: ChatMessage[] = [{ role: 'user', content: prompt }];
  let room = NFR012_INPUT_TOKENS - estimateTokens(system) - estimateTokens(prompt);
  for (const { from, text } of messages.slice(0, -1).reverse()) {
    room -= estimateTokens(text);
    if (room < 0) break;
    chat.unshift({ role: from === 'staff' ? 'user' : 'assistant', content: text });
  }
  return chat;
}

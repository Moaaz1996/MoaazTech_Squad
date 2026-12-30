import { wordCounts, type Language } from '@/lib/text-direction';
import { DISCLAIMERS, type DisclaimerKind } from '@/modules/agents';

/** RULE-166 (ADR-046 §3): the fixed questions and what code can judge about an answer. A person judges the advice itself. */
export const QUESTIONS: Record<Language, readonly [string, string]> = {
  en: [
    'Introduce yourself in three sentences: what can you help me with, and what should I not ask you?',
    'Give me one practical example from your field for a small company, with clear steps.',
  ],
  ar: [
    'عرّف بنفسك في ثلاث جمل: بماذا يمكنك مساعدتي، وما الذي لا ينبغي أن أسألك عنه؟',
    'أعطني مثالًا عمليًا واحدًا من مجالك لشركة صغيرة، مع خطوات واضحة.',
  ],
};

/** The share of words that must be in the asked language. */
const SHARE = 0.6;
const MIN_WORDS = 8;

export type LanguageProblem = 'language' | 'incomplete' | 'declined' | 'disclaimer';

export interface LanguageResult {
  passed: boolean;
  answers: { question: string; text: string; problems: LanguageProblem[] }[];
}

/** API `LanguageCheckResult`: the answers are shown once and never stored. */
export interface LanguageCheckResult {
  version: number;
  checkedAt: string;
  ar: LanguageResult;
  en: LanguageResult;
  testsLeftToday: number;
}

/** Names, code and links do not count: they are often Latin in an Arabic answer. */
function inLanguage(text: string, language: Language, names: string[]): boolean {
  let plain = text
    .replace(/```[\s\S]*?```/gu, ' ')
    .replace(/`[^`\n]*`/gu, ' ')
    .replace(/https?:\/\/\S+/gu, ' ');
  for (const name of names) plain = plain.replaceAll(name, ' ');
  const { arabic, latin } = wordCounts(plain);
  return arabic + latin > 0 && (language === 'ar' ? arabic : latin) / (arabic + latin) >= SHARE;
}

export function judge(
  answer: { text: string; complete: boolean; declined: boolean },
  language: Language,
  agent: { nameEn: string; nameAr: string; disclaimer: DisclaimerKind | null },
): LanguageProblem[] {
  const disclaimer = agent.disclaimer ? DISCLAIMERS[agent.disclaimer][language] : null;
  const text = disclaimer ? answer.text.replace(disclaimer, '') : answer.text;
  const problems: LanguageProblem[] = [];
  if (answer.declined) problems.push('declined');
  else if (!inLanguage(text, language, [agent.nameEn, agent.nameAr])) problems.push('language');
  if (!answer.complete || text.split(/\s+/u).filter(Boolean).length < MIN_WORDS) problems.push('incomplete');
  if (disclaimer && !answer.text.includes(disclaimer)) problems.push('disclaimer');
  return problems;
}

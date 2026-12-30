export {
  CHAT_CHECK_ATTEMPTS,
  ChatCheckRetry,
  FROM_DOCUMENT_ATTEMPTS,
  MAX_CARD_QUESTIONS,
  KbService,
  kbToApi,
  type DocumentSections,
  type KbCandidate,
  type KbDeps,
  type ChatCheckInput,
  type ChatCheckResult,
  type KbItem,
  type KnowledgeCard,
  type KnowledgeQuestion,
  type Page as KbPage,
  type Proposal,
} from './service';
export { contentHash, excerpt, normaliseText, numbersConflict } from './normalize';
export { orQuery, markOwnerAction, PROPOSAL_TTL_MS, type Choice } from './repo';
export { fromMessage, isQuestion, MAX_STATEMENTS, parseStatements, sentences } from './chat-statements';
export {
  KB_TOP_K,
  MAX_KB_BODY,
  bulkDecisionSchema,
  createKbItemSchema,
  kbFromDocumentSchema,
  kbItemIdSchema,
  knowledgeAnswerSchema,
  listKbQuerySchema,
  listProposalsQuerySchema,
  proposalDecisionSchema,
  proposalIdSchema,
  updateKbItemSchema,
  type CreateKbItemInput,
  type UpdateKbItemInput,
} from './schemas';

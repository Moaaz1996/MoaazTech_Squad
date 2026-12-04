export {
  FROM_DOCUMENT_ATTEMPTS,
  KbService,
  kbToApi,
  type DocumentSections,
  type KbCandidate,
  type KbDeps,
  type KbItem,
  type Page as KbPage,
  type Proposal,
} from './service';
export { contentHash, excerpt, normaliseText, numbersConflict } from './normalize';
export { orQuery, markOwnerAction, PROPOSAL_TTL_MS } from './repo';
export {
  KB_TOP_K,
  MAX_KB_BODY,
  bulkDecisionSchema,
  createKbItemSchema,
  kbFromDocumentSchema,
  kbItemIdSchema,
  listKbQuerySchema,
  listProposalsQuerySchema,
  proposalDecisionSchema,
  proposalIdSchema,
  updateKbItemSchema,
  type CreateKbItemInput,
  type UpdateKbItemInput,
} from './schemas';

export {
  AiConnectionService,
  keyTestError,
  lastFour,
  type AiConnection,
  type AiDeps,
  type ConnectionTestResult,
  MODEL_CACHE_TTL_MS,
} from './service';
export { fetchModels, modelsEndpoint, parseModels, type ModelInfo, type ModelListResult } from './models';
export {
  testApiKey,
  providerMessage,
  endpointFor,
  classifyFailure,
  type KeyTestResult,
  type TestErrorCode,
} from './provider-test';
export {
  connectionIdSchema,
  listModelsQuerySchema,
  createConnectionSchema,
  openRouterCallbackSchema,
  openRouterStartSchema,
  updateConnectionSchema,
  type CreateConnectionInput,
} from './schemas';
export { platformKeyFor } from './call-connections';
export {
  contextBudget,
  NFR012_INPUT_TOKENS,
  SHORT_ANSWER_OUTPUT_TOKENS,
  type ContextBudget,
} from './context-budget';
export { chatModels, defaultModels, isChatModel, pickDefaultModel, toolSupport } from './model-catalog';
export {
  classifyProviderError,
  type ClassifiedError,
  type ProviderErrorInput,
  type ProviderFailure,
} from './provider-errors';
export {
  DEFAULT_LIMITS,
  ModelGateway,
  classifyError,
  codeFor,
  estimateTokens,
  reportedCostMicros,
  type GatewayCode,
  type GatewayDeps,
  type GatewayLimits,
  type GatewayRequest,
  type GatewayResult,
  type GatewayStatus,
  type PreferredModel,
  type ResolvedModel,
} from './gateway';
export {
  baseUrlFor,
  createLanguageModel,
  type ModelFactory,
  type ModelHttp,
  type ModelTarget,
} from './language-models';
export { canReadImages } from './vision';
export { ProviderSearch, supportsProviderSearch, type ProviderSource } from './provider-search';
export {
  SPEECH_MODELS,
  SpeechGateway,
  type SpeechDeps,
  type SpeechFailure,
  type SpeechOutcome,
  type SpeechSegment,
  type SpeechRequest,
} from './speech';

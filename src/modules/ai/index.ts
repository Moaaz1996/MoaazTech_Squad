export {
  AiConnectionService,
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

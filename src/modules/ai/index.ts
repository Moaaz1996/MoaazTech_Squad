export {
  AiConnectionService,
  lastFour,
  type AiConnection,
  type AiDeps,
  type ConnectionTestResult,
} from './service';
export {
  testApiKey,
  providerMessage,
  endpointFor,
  type KeyTestResult,
  type TestErrorCode,
} from './provider-test';
export {
  connectionIdSchema,
  createConnectionSchema,
  openRouterCallbackSchema,
  openRouterStartSchema,
  updateConnectionSchema,
  type CreateConnectionInput,
} from './schemas';

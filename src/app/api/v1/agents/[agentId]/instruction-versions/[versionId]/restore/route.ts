import { catalogueOnly } from '@/app/_server/catalogue-only';

// API-033: closed for customers (RULE-114, EC-202); the platform owner publishes an older version again (API-212)
export const dynamic = 'force-dynamic';

export const POST = catalogueOnly('POST /api/v1/agents/{agentId}/instruction-versions/{versionId}/restore');

import { catalogueOnly } from '@/app/_server/catalogue-only';

// API-031 / API-032: closed for customers (RULE-114, RULE-085, EC-202); staff use API-190 and API-240
export const dynamic = 'force-dynamic';

export const GET = catalogueOnly('GET /api/v1/agents/{agentId}/instruction-versions');
export const POST = catalogueOnly('POST /api/v1/agents/{agentId}/instruction-versions');

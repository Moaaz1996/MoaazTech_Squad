# API Documentation — <Product name>

The machine-readable contract is `docs/04-design/openapi.yaml`. This document explains conventions
and gives one section per endpoint for humans.

## 1. Conventions
| Topic | Convention |
|---|---|
| Base URL | `/api/v1` |
| Format | JSON, UTF-8, `camelCase` fields |
| Auth | `Authorization: Bearer <JWT>`; token lifetime …; refresh via … |
| Errors | RFC 9457 `application/problem+json` with stable `code` |
| Pagination | Cursor-based: `?cursor=&limit=` (max 100) |
| Idempotency | `Idempotency-Key` header on POST that create resources / payments |
| Dates | ISO-8601 UTC |
| Money | Integer minor units + ISO-4217 currency |
| Versioning | URL major version; additive changes only within a version |
| Rate limits | e.g. 100 req/min per user; `429` with `Retry-After` |

## 2. Error codes
| HTTP | code | Meaning | Rule |
|---|---|---|---|
| 400 | VALIDATION_FAILED | Request schema invalid | |
| 401 | UNAUTHENTICATED | Missing/invalid token | |
| 403 | FORBIDDEN | Role lacks permission | |
| 404 | NOT_FOUND | Resource missing or not owned by caller | |
| 409 | CONFLICT | Duplicate / state conflict | |
| 422 | ORDER_MIN_TOTAL | Business rule violated | RULE-001 |
| 429 | RATE_LIMITED | Too many requests | |

## 3. Endpoints

### API-002 — Create order — `POST /orders`
| Field | Value |
|---|---|
| Stories | US-005 |
| Roles | customer |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 10/min |

**Request**
```json
{ "items": [ { "productId": "…", "quantity": 2 } ] }
```
**Validation & business rules:** quantity 1–99; RULE-001 minimum total; …  
**Responses:** `201` Order · `422 ORDER_MIN_TOTAL` · `409` duplicate idempotency key with different body  
**Side effects:** emits `order.created` event; sends confirmation email  
**Sequence diagram:** see `api-sequence-diagrams.md#create-order`

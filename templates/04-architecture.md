# Architecture — <Product name>

## 1. Summary of decisions
| Concern | Choice | ADR |
|---|---|---|
| Frontend | | |
| Backend / API | | |
| Database | | |
| Auth | | |
| Hosting | | |
| File storage | | |
| Background jobs / queues | | |
| Notifications (email/SMS/push) | | |
| Payments | | |
| Observability | | |

## 2. System context (C4 level 1)
```mermaid
flowchart LR
  user([User]) --> app[<Product>]
  admin([Admin]) --> app
  app --> pay[(Payment provider)]
  app --> mail[(Email provider)]
```

## 3. Containers (C4 level 2)
```mermaid
flowchart LR
  browser[Web app] -->|HTTPS/JSON| api[API]
  api --> db[(Database)]
  api --> storage[(Object storage)]
  api --> queue[[Job queue]] --> worker[Worker]
```

## 4. Environments
| Env | Purpose | URL | Data | Deploy trigger |
|---|---|---|---|---|
| dev | local | localhost | seed | — |
| staging | QA/UAT | | anonymised | merge to main |
| production | live | | real | tag + owner approval |

## 5. Cross-cutting concerns
- Authentication & authorisation model (roles, permissions matrix)
- Validation & error format (e.g. RFC 9457 problem+json)
- Logging, tracing, metrics (no PII)
- Caching
- Rate limiting
- Internationalisation / RTL
- Time zones (store UTC)
- Money (integer minor units / decimal)
- Feature flags
- Backups, RPO/RTO

## 6. Security architecture
Trust boundaries, secrets management, encryption, ASVS target level.

## 7. Estimated running cost
| Item | Staging / month | Production / month |
|---|---|---|

## 8. Risks & open questions

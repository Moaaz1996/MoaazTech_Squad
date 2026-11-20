# Security Review — <Product name>

| Reviewed commit | Date | Reviewer | ASVS target |
|---|---|---|---|
| <sha> | YYYY-MM-DD | security-reviewer | L2 |

## 1. Summary
| Severity | Found | Fixed | Accepted risk (owner) | Open |
|---|---|---|---|---|
| Critical | | | | |
| High | | | | |
| Medium | | | | |
| Low | | | | |

Verdict: **Ready / Ready with conditions / Not ready**

## 2. Threat model (STRIDE)
```mermaid
flowchart LR
  user([User]) -- HTTPS --> web[Web app]
  web -- HTTPS + JWT --> api[API]
  api -- TLS --> db[(Database: PII)]
  subgraph Trust boundary: cloud
    api
    db
  end
```
| Asset / flow | Threat (STRIDE) | Mitigation | Status |
|---|---|---|---|

## 3. Checklist
| Area | Result | Notes |
|---|---|---|
| Access control (IDOR, role checks per endpoint) | | |
| Authentication, sessions, MFA, password policy | | |
| Injection (SQL/NoSQL/command/template) | | |
| XSS / output encoding / CSP | | |
| CSRF / CORS / cookie flags | | |
| SSRF / file upload / deserialisation | | |
| Rate limiting / brute force / business-logic abuse | | |
| Secrets (repo + history), config, debug off | | |
| Security headers (HSTS, CSP, X-Content-Type-Options…) | | |
| Encryption in transit / at rest | | |
| PII minimisation, logging without PII, retention | | |
| Dependencies (CVEs), lockfiles, CI permissions, pinned actions | | |
| Infrastructure, IAM, network exposure, backups | | |
| Compliance (GDPR / local data-protection law / PCI) | | |

## 4. Findings
| ID | Severity | OWASP / CWE | Location | Description | Evidence | Remediation | Status |
|---|---|---|---|---|---|---|---|
| SEC-001 | | | | | | | |

## 5. Accepted risks (signed by owner in PR)

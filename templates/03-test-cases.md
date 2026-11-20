# Test Cases — <Product name>

Types: Functional (F), Negative (N), Boundary (B), Edge case (E), Security (S), Performance (P),
Accessibility (A), Localisation (L). Automation: Unit / Integration / E2E / Manual.

| TC ID | Title | Story / Rule / EC | Type | Priority | Preconditions | Test data | Steps | Expected result | Automation | Status | Actual / notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| TC-001 | Register with valid email | US-001 | F | High | Not logged in | new@example.com | 1. Open /register 2. Fill form 3. Submit | Account created, verification email sent | E2E | Not run | |
| TC-002 | Reject order below minimum | US-005, RULE-001 | B | High | Cart total 9.99 | | 1. Checkout | Error "Minimum order is 10.00" | Integration | Not run | |

Status values: Not run / Pass / Fail / Blocked / Skipped (with reason).

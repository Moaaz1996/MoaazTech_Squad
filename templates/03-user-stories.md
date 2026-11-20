# User Stories — <Product name>

Definition of Ready: clear value, acceptance criteria in Gherkin, linked FR/RULE/EC, estimated,
no blocking open questions.
Definition of Done: code + tests merged, acceptance criteria pass, docs updated, traceability updated.

## Epic E-01 — <Epic name>

### US-001 — <Short title>
**As a** <role>  
**I want** <capability>  
**So that** <benefit>

| Priority | Estimate | Linked |
|---|---|---|
| Must | S / M / L | FR-001, RULE-001, EC-001, UC-001 |

**Acceptance criteria**
```gherkin
Scenario: Successful <action>
  Given <context>
  When <action>
  Then <outcome>

Scenario: Rejected when <rule violated> (RULE-001)
  Given <context>
  When <action>
  Then <error message / behaviour>

Scenario: Edge case <EC-001>
  Given ...
  When ...
  Then ...
```

**Notes / UI:** <link to wireframe>

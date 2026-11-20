# Use Cases — <Product name>

## 1. Actors
| Actor | Type (primary/secondary/system) | Description |
|---|---|---|

## 2. Use case overview
```mermaid
flowchart LR
  customer([Customer])
  admin([Admin])
  subgraph System
    UC001((UC-001 Register))
    UC002((UC-002 Place order))
  end
  customer --- UC001
  customer --- UC002
  admin --- UC002
```

## 3. Use case specifications

### UC-001 — <Name>
| Field | Value |
|---|---|
| Primary actor | |
| Stakeholders & interests | |
| Preconditions | |
| Trigger | |
| Postconditions (success) | |
| Postconditions (failure) | |
| Related | FR-…, RULE-…, EC-…, US-… |
| Priority / frequency | |

**Main success flow**
1. Actor …
2. System …

**Alternative flows**
- 2a. If … then …

**Exception flows**
- E1. <Error condition> → system shows … and …

**Business rules applied:** RULE-…

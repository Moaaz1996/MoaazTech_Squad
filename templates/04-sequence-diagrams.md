# API Sequence Diagrams — <Product name>

One diagram per main flow plus its important failure paths. Label each with API and story IDs.

## Login
```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant W as Web app
  participant A as API
  participant Auth as Auth provider
  participant DB as Database
  U->>W: Enter email + password
  W->>A: POST /auth/login
  A->>Auth: Verify credentials
  alt valid
    Auth-->>A: user id
    A->>DB: Load roles
    A-->>W: 200 {accessToken, refreshToken}
  else invalid (5th attempt → lock 15 min, RULE-0xx)
    A-->>W: 401 UNAUTHENTICATED
  end
```

## Create order
```mermaid
sequenceDiagram
  autonumber
  actor C as Customer
  participant W as Web app
  participant A as API (API-002, US-005)
  participant DB as Database
  participant P as Payment provider
  C->>W: Confirm cart
  W->>A: POST /orders (Idempotency-Key)
  A->>DB: Find idempotency key
  alt key already used
    A-->>W: 201 previous result
  else new
    A->>A: Validate RULE-001 (min total)
    alt rule violated
      A-->>W: 422 ORDER_MIN_TOTAL
    else ok
      A->>DB: BEGIN; insert order (pending); save key; COMMIT
      A->>P: Create payment intent (timeout 10 s)
      alt provider timeout
        A-->>W: 202 order pending, retry payment
      else success
        P-->>A: intent id
        A-->>W: 201 Order
      end
    end
  end
```

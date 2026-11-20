# Process Diagrams — <Product name>

Use Mermaid flowcharts. Use one `subgraph` per swimlane (actor/system). Show every decision and
every exception path. Reference rule IDs on decision edges.

## P-01 <Process name> — As-is
```mermaid
flowchart TD
  subgraph Customer
    A[Start] --> B[Today's manual step]
  end
```

## P-01 <Process name> — To-be
```mermaid
flowchart TD
  subgraph Customer
    S([Start]) --> A[Submit request]
  end
  subgraph System
    A --> V{Valid? RULE-001}
    V -- No --> E[Show validation error] --> A
    V -- Yes --> P[Create record]
  end
  subgraph Admin
    P --> R{Approve?}
    R -- Yes --> D([Done - notify customer])
    R -- No --> X([Rejected - notify with reason])
  end
```

| Step | Actor | Description | Rule / EC | SLA |
|---|---|---|---|---|

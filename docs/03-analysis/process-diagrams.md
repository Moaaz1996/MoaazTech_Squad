# Process Diagrams — MoaazTech Squad (v1)

Mermaid flowcharts. Each `subgraph` is a swimlane (actor or system). Decision edges reference rule IDs from
[BRD §6](BRD.md#6-business-rules). Diagrams show business steps only; no technology is implied.
**(P)** = proposed default, **confirmed by the owner on 2026-11-21**.

| ID | Process | As-is | To-be |
|---|---|---|---|
| P-01 | Ask experts and get a cross-checked answer | ✅ | ✅ |
| P-02 | Keep important knowledge (daily report and KB curation) | ✅ | ✅ |
| P-03 | Track news and regulation | ✅ | ✅ |
| P-04 | Reminders | ✅ | ✅ |
| P-05 | Meeting recording and Minutes of Meeting | ✅ | ✅ |
| P-06 | Inbound message on Telegram (WhatsApp/Teams: v2) | — (new capability) | ✅ |
| P-07 | AI call with provider error handling | — (new capability) | ✅ |
| P-08 | Training by rating and correction | — (new capability) | ✅ |
| P-09 | Delete everything (CR-017: the owner chooses the categories) | — (new capability) | ✅ |
| P-10 | Add or replace a knowledge file (CR-009) | — (changed capability) | ✅ |
| P-11 | Chat attachment lifecycle (CR-009) | — (changed capability) | ✅ |
| P-12 | Knowledge question in chat, web and Telegram (CR-009) | — (new capability) | ✅ |
| P-13 | Data export with cancel and readable copies (CR-016) | — (changed capability) | ✅ |
| P-14 | Turn the authenticator app on or off (CR-016, rewritten by CR-017: a simple switch) | — (new capability) | ✅ |
| P-15 | Sign in with a second step (CR-017) | ✅ | ✅ |
| P-16 | Change password (CR-017: checks first, then the code; CR-018: RULE-097 rules shown live, certain save result) | — (new capability) | ✅ |
| P-17 | Reset a forgotten password (CR-017; CR-018: RULE-097 rules shown live, certain save result) | — (new capability) | ✅ |
| P-18 | Confirm whether a new password was saved (CR-018) | — (new capability) | ✅ |
| P-19 | Sign up with the account type and data region (CR-019, Wave C) | — (new capability) | ✅ |
| P-20 | Invite a person to an organization (CR-019, Wave C) | — (new capability) | ✅ |
| P-21 | Switch between accounts (CR-019, Wave C) | — (new capability) | ✅ |
| P-22 | Delete an account with 30 days to undo (CR-019, Wave C) | — (new capability) | ✅ |
| P-23 | Leave an organization and transfer ownership (CR-019, Wave C) | — (new capability) | ✅ |
| P-24 | Platform owner opens a customer's knowledge item (CR-019, Wave C, owner decision Q-16) | — (new capability) | ✅ |

---

## P-01 Ask experts and get a cross-checked answer — As-is
```mermaid
flowchart TD
  subgraph Owner
    A([Question arises]) --> B[Open a general AI chatbot]
    B --> C[Re-explain context and paste documents]
    C --> D{Answer good enough?}
    D -- No --> E[Open another chatbot or search the web manually]
    E --> C
    D -- Yes --> F{Regulated topic: legal, finance, HR?}
    F -- Yes --> G[Search sources manually or ask a consultant]
    F -- No --> H([Use answer; knowledge lost in chat history])
    G --> H
  end
  subgraph Chatbot["General chatbot"]
    C --> R[Single generic answer, no roles, no cross-check]
    R --> D
  end
```

## P-01 Ask experts and get a cross-checked answer — To-be
```mermaid
flowchart TD
  subgraph Owner
    S([Write message in a thread]) --> V0[Send]
    PK[Choose agent from picker] --> V0
    CF{Confirm more than 4 agents?}
  end
  subgraph Platform
    V0 --> V{"Valid message? RULE-009"}
    V -- No --> VE[Show reason: empty or too long] --> S
    V -- Yes --> M{"Any @mention? RULE-002"}
    M -- No --> PR{Previous addressee in thread?}
    PR -- Yes --> R1[Route to previous addressee]
    PR -- "No, new web thread" --> PK
    M -- Yes --> RES["Resolve names and aliases RULE-006"]
    RES --> UNK{"Unknown or disabled mentions? RULE-005"}
    UNK -- Yes --> N1[Notice with suggestions; no AI call for them]
    UNK -- No --> CNT
    N1 --> CNT{"More than 4 agents or @team? RULE-003"}
    CNT -- Yes --> CF
    CF -- Cancel --> X([Nothing sent])
    CF -- Confirm --> R1
    CNT -- No --> R1
    R1 --> CTX["Build context: instructions + baseline, scoped KB, last 20 messages + summary RULE-017, RULE-070"]
  end
  subgraph Agents
    CTX --> A1[Each addressed agent answers in mention order RULE-001]
    A1 --> WEB{Needs current info?}
    WEB -- Yes --> WL["Web lookup with citations, see UC-008 RULE-014"]
    WEB -- No --> LANG
    WL --> LANG["Answer in message language RULE-055"]
    LANG --> SAFE{"Legal, Finance or HR? RULE-058"}
    SAFE -- Yes --> DIS[Add disclaimer; Finance: no securities picks RULE-059]
    SAFE -- No --> DISC
    DIS --> DISC{"Discuss mode and 2+ agents? RULE-004"}
    DISC -- Yes --> RV["Review rounds, max 3 rounds total (P)"]
    RV --> CON[First-mentioned agent posts consolidated answer with all disagreements]
    DISC -- No --> OUT
    CON --> OUT([Replies shown with agent label and time RULE-007])
  end
```

| Step | Actor | Description | Rule / EC | SLA |
|---|---|---|---|---|
| Validate | Platform | Not empty, ≤ 20,000 chars (P) | RULE-009, EC-052, EC-053 | Immediate |
| Route | Platform | Mentions, aliases, no-mention rule, limit 4 (P) | RULE-001..RULE-006, EC-002..EC-006 | ≤ 1 s platform time (NFR-001) |
| Context | Platform | Scoped KB + last 20 messages (P) | RULE-017, RULE-070, EC-056 | — |
| Answer | Agents | Language, disclaimers, citations | RULE-055, RULE-058..RULE-060, EC-001, EC-042 | Provider-dependent |
| Discuss | Agents | ≤ 3 rounds (P), consolidated answer | RULE-004, EC-008 | — |

---

## P-02 Keep important knowledge — As-is
```mermaid
flowchart TD
  subgraph Owner
    A([Useful answer or decision in a chat]) --> B{Remember to save it?}
    B -- No --> L([Lost in chat history])
    B -- Yes --> C[Copy into a notes app]
    C --> D[Next time: search notes and paste into a new chat]
  end
```

## P-02 Daily report and Knowledge Base curation — To-be
```mermaid
flowchart TD
  subgraph Scheduler
    T(["Owner report time, default 21:00 Asia/Riyadh (P) RULE-021"]) --> G0
    OD([Owner asks: send today's report]) --> G0
  end
  subgraph Platform
    G0{"Any chat activity since last report? RULE-023"}
    G0 -- No --> G1{"Tasks, reminders or scheduled results to report?"}
    G1 -- No --> NONE([No report sent])
    G1 -- Yes --> SHORT[Short report without AI call]
    G0 -- Yes --> SUM["Light model summarises threads per agent RULE-053"]
    SUM --> PROP["Select up to 10 proposals (P) RULE-022"]
    PROP --> DUP{"Duplicate or conflict? RULE-020"}
    DUP -- Yes --> FLAG[Flag proposal: possible duplicate or conflict]
    DUP -- No --> ADD
    FLAG --> ADD["Add stale KB items, overdue tasks, tomorrow's reminders, scheduled results"]
    SHORT --> SEND
    ADD --> SEND["Deliver on chosen channels; in-app always RULE-038"]
    EXP{"Undecided after 7 days (P)? RULE-024"}
    EXP -- Yes --> DISC([Proposal expired and discarded])
    DEC{"Already decided? RULE-025"}
    DEC -- Yes --> AD[Reply: already decided]
    DEC -- No --> KB[(Store accepted item in KB with scope RULE-016, RULE-017)]
  end
  subgraph Owner
    SEND --> RD[Read report]
    RD --> CH{Decision per proposal}
    CH -- "Accept / edit then accept" --> DEC
    CH -- Reject --> RJ([Proposal rejected])
    CH -- No decision --> EXP
  end
```

| Step | Actor | Description | Rule / EC | SLA |
|---|---|---|---|---|
| Trigger | Scheduler | Once a day at owner time; changing time never sends twice | RULE-021, EC-030 | Start ≤ 5 min after time (NFR-002) |
| No activity | Platform | No AI call | RULE-023, EC-029 | — |
| Proposals | Platform | ≤ 10 (P), duplicate/conflict flags | RULE-020, RULE-022, EC-031, EC-032 | — |
| Decide | Owner | Accept/edit/reject; first decision wins; expiry 7 days (P) | RULE-024, RULE-025, EC-034, EC-045 | — |

---

## P-03 Track news and regulation — As-is
```mermaid
flowchart TD
  subgraph Owner
    A([Remember to check news]) --> B[Visit SAMA, CMA, news sites one by one]
    B --> C{Anything new?}
    C -- No --> D([Time spent, nothing found])
    C -- Yes --> E[Read and judge relevance manually]
    E --> F([Maybe save a note])
  end
```

## P-03 Scheduled tracking task — To-be
```mermaid
flowchart TD
  subgraph Owner
    S([Create task: agent, topic, schedule, channels]) --> L
  end
  subgraph Platform
    L{"Within limits? 20 active, max once a day RULE-026"}
    L -- No --> LE([Refused with reason])
    L -- Yes --> SV[Save; show next run in owner local time]
  end
  subgraph Scheduler
    SV --> T(["Local run time reached RULE-027"])
    T --> BS{"Budget hard stop active? RULE-054"}
    BS -- Yes --> PAUSE([Run paused; owner informed])
  end
  subgraph Agent
    BS -- No --> WL["Web lookups, max 5 x 20 s (P) RULE-015"]
    WL --> OK{Run succeeded?}
    OK -- No --> RT{"Retries left? 3 x 10 min (P) RULE-028"}
    RT -- Yes --> WL
    RT -- No --> AL([Owner alerted with reason])
    OK -- Yes --> NEW{"New items vs earlier runs? RULE-029"}
    NEW -- No --> NO[One line: No new items since date]
    NEW -- Yes --> REP["Report with citations and disclaimers RULE-014, RULE-058"]
  end
  subgraph Channels
    NO --> D([Delivered on task channels; stored for daily report])
    REP --> D
  end
```

| Step | Actor | Description | Rule / EC | SLA |
|---|---|---|---|---|
| Schedule | Scheduler | Local wall-clock; DST gap → next valid minute; overlap → once | RULE-027, EC-027, EC-028 | Start ≤ 5 min late |
| Retry | Agent | 3 retries, 10 min apart (P); no catch-up after 24 h | RULE-028, EC-047 | — |
| Dedupe | Agent | Only new items | RULE-029, EC-048 | — |

---

## P-04 Reminders — As-is
```mermaid
flowchart TD
  subgraph Owner
    A([Need a reminder]) --> B[Open phone calendar or alarm]
    B --> C[Type title and time]
    C --> D([Alarm on phone only])
  end
```

## P-04 Reminders — To-be
```mermaid
flowchart TD
  subgraph Owner
    S(["Ask Coordinator: web, voice, Telegram"]) --> P
    CF{Interpretation correct?}
    ACK{Done or snooze?}
  end
  subgraph Coordinator
    P[Parse what and when in owner time zone] --> AMB{"Ambiguous? RULE-032"}
    AMB -- Yes --> Q[State interpretation and ask] --> CF
    CF -- No --> S
    CF -- Yes --> PAST
    AMB -- No --> PAST{"Due time in the past? RULE-030"}
    PAST -- Yes --> RJ([Rejected with reason])
    PAST -- No --> SAVE["Save with advance notices (P)"]
  end
  subgraph Scheduler
    SAVE --> DUE([Due time reached])
  end
  subgraph Channels
    DUE --> CH["Send on chosen channels; in-app always RULE-038"]
    CH --> F{"Delivered? RULE-044"}
    F -- "No after 3 retries in 15 min (P)" --> FB[Fallback: in-app + email]
    F -- Yes --> ACK
    FB --> ACK
  end
  ACK -- Done --> END([Closed])
  ACK -- "Snooze 10 min / 1 h / tomorrow 09:00 (P)" --> DUE
  ACK -- "No response" --> RS["Re-send once after 1 h (P) RULE-031"]
```

---

## P-05 Meeting recording and MoM — As-is
```mermaid
flowchart TD
  subgraph Owner
    A([Meeting starts]) --> B[Take notes by hand while talking]
    B --> C[After meeting: rewrite notes into minutes]
    C --> D[Copy action items into a to-do app]
    D --> E([Minutes sent late or not at all])
  end
```

## P-05 Meeting recording and MoM — To-be
```mermaid
flowchart TD
  subgraph Owner
    S([Open Meetings: title, participants]) --> CS{"All participants informed and agreed? RULE-033"}
    CS -- No --> NOREC([Record stays disabled])
    CS -- Yes --> REC[Record; pause or resume]
    REC --> STOP([Stop])
    ED[Edit and save MoM]
    TK{Create tasks from action items?}
  end
  subgraph Platform
    CS -- Yes --> LOG[Store consent with time]
    REC --> LIM{"3 h reached or interrupted? RULE-034"}
    LIM -- Yes --> KEEP[Keep everything captured]
    STOP --> TR
    KEEP --> TR["Transcribe Arabic, English or both"]
    TR --> TOK{Transcription succeeded?}
    TOK -- No --> RTY([Owner offered retry; audio kept])
    TOK -- Yes --> MOM["Summary + MoM draft: title, date, participants, topics, decisions, action items, open issues RULE-035"]
    MOM --> ED
    ED --> TK
    TK -- Yes --> T2([Tasks created RULE-037])
    TK -- No --> DONE([MoM saved])
    RET["Delete audio 30 days after transcript unless Keep audio (P) RULE-036"]
    DONE --> RET
    T2 --> RET
  end
```

---

## P-06 Inbound message on Telegram — To-be
> v1 channel: Telegram only. WhatsApp (Coordinator only, RULE-039..RULE-041) and Microsoft Teams follow the same
> pattern in **Release: v2** (owner decision 2026-11-21).

```mermaid
flowchart TD
  subgraph Sender
    S([Message to the Telegram bot])
  end
  subgraph Platform
    S --> LNK{"Sender linked to owner? RULE-042"}
    LNK -- No --> G{Generic reply sent in last 24 h?}
    G -- No --> GR([One generic reply; no processing])
    G -- Yes --> IGN([Ignored])
    LNK -- Yes --> CMDQ{Quick command?}
    CMDQ -- Yes --> CMD["Coordinator handles command: reminder, note, task, report, accept/reject RULE-025, RULE-032"]
    CMDQ -- No --> EXP{"Expert access on for Telegram? RULE-043"}
    EXP -- No --> CO{Expert question or expert mention?}
    CO -- Yes --> REDIR([Coordinator: please ask in the web app + link])
    CO -- No --> CMD
    EXP -- Yes --> RT["Route as in P-01 RULE-001, RULE-002"]
  end
  subgraph Delivery
    CMD --> LEN
    RT --> LEN{"Longer than Telegram limit? RULE-045"}
    LEN -- Yes --> SUMM["Summary max 1,000 chars (P) + link, disclaimer kept"]
    LEN -- No --> FULL[Send full reply]
    SUMM --> OKD{"Delivered? RULE-044"}
    FULL --> OKD
    OKD -- "No after retries" --> FB([In-app + email fallback])
    OKD -- Yes --> FIN([Delivered; copy saved in web thread])
  end
```

---

## P-07 AI call with provider error handling — To-be
CR-008 (2026-12-03): rate limits and too-large requests are separate outcomes (RULE-052, EC-016, EC-064), and a connection marked out of credit gets one attempt when no other connection can answer (EC-015).

```mermaid
flowchart TD
  subgraph Platform
    S([Agent needs an AI response]) --> CALL[Call provider with owner's connection]
  end
  subgraph AI_Provider["AI provider / OpenRouter"]
    CALL --> RES{Result}
  end
  subgraph Platform_Handling["Platform error handling RULE-052"]
    RES -- Success --> OK([Reply delivered])
    RES -- "Invalid or revoked key" --> STOPK[Stop calls on this connection; alert owner]
    RES -- "Out of credit (explicit billing error)" --> CR[Alert owner once; no retry; mark out of credit]
    RES -- "Rate limit" --> RL{"Retries left within 60 s and provider wait fits?"}
    RL -- Yes --> CALL
    RL -- No --> RLM[Tell owner: rate limited; connection stays active, no alert]
    RES -- "Request too large" --> BIG[Tell owner: request too large; not resent unchanged]
    RES -- "Timeout or overload" --> RTR{"Retries left? 3 within 60 s (P)"}
    RTR -- Yes --> CALL
    RTR -- No --> BUSY[Tell owner agent is busy]
    RES -- "Stopped part-way" --> PART([Keep partial text marked incomplete + Retry])
    STOPK --> BK{"Backup connection configured? (P)"}
    CR --> BK
    BUSY --> BK
    RLM --> BK
    BIG --> BK
    BK -- Yes --> CALL2[Retry once on backup connection]
    BK -- No --> FAIL([Owner sees reason and how to fix])
    CALL2 --> OK
  end
```

---

## P-08 Training by rating and correction — To-be
```mermaid
flowchart TD
  subgraph Owner
    S([Read agent answer]) --> R{Rate answer}
    R -- Good --> G([Rating stored for dashboard])
    R -- Needs correction --> C["Write correction; choose knowledge or instruction; choose scope"]
    CF{Confirm proposal?}
  end
  subgraph Platform
    C --> P["Create proposal RULE-048"]
    P --> CF
    CF -- No --> D([Discarded])
    CF -- "Yes, knowledge" --> DUP{"Duplicate or conflict? RULE-020"}
    DUP -- Yes --> CH[Owner chooses keep both, replace or discard]
    DUP -- No --> KB([KB item stored RULE-016])
    CH --> KB
    CF -- "Yes, instruction" --> V["New instruction version; baseline protected RULE-047"]
    V --> NV([Later answers use new version])
  end
```

---

## P-09 Delete everything — To-be
CR-017 (owner decisions 2026-12-15): the owner chooses the categories; no session is signed out (RULE-093).
```mermaid
flowchart TD
  subgraph Owner
    S([Settings: Delete everything]) --> TICK[Tick categories or Select all]
    RD[Read the summary: removed, effects, stays] --> TY[Type confirmation phrase]
    TY --> RA[Sign in again: password and a code]
  end
  subgraph Platform
    TICK --> ANY{"At least one category ticked? EC-146"}
    ANY -- No --> DIS([Delete button disabled])
    ANY -- Yes --> SUM[Show summary: ticked categories and their effects EC-147; what stays: unticked categories, account, e-mail, password, sign-in settings]
    SUM --> RD
    RA --> OKP{"Phrase and re-authentication correct? RULE-062"}
    OKP -- No --> NO([Nothing deleted])
    OKP -- Yes --> CAN[Cancel jobs and deliveries of the ticked categories and any pending export EC-150]
    CAN --> DEL[Remove the ticked categories, as they are at this moment EC-148]
    DEL --> DEP[Apply the dependencies: custom agents' tracking tasks, knowledge only they used to the Trash, links cleared EC-147]
    DEP --> KEEP[Keep the rest; never touch account, e-mail, password, sign-in settings; sign out no session RULE-093]
    KEEP --> LOG[Receipt and one activity entry naming the categories EC-151]
    LOG --> BKP["Schedule stored-file removal; backups purged within 30 days (P)"]
    BKP --> DONE([Confirmation shown; other sessions see the emptied data on refresh EC-149])
  end
```

---
## P-10 Add or replace a knowledge file — To-be (CR-009)
Owner decisions of 2026-12-04 (RULE-074, RULE-076, RULE-077, RULE-020, RULE-064; ENH-005, DEV-103, DEV-104).
CR-014 (owner decision 2026-12-11, DEF-032): the name is checked **before** the identical-content check, so a taken name always
asks Replace or Cancel, even for an identical file.

```mermaid
flowchart TD
  subgraph Owner
    S(["Knowledge → Files: Add knowledge file"]) --> PICK["Pick files and agent access: all agents or chosen agents (RULE-076)"]
    ASK{"Replace or Cancel?"}
  end
  subgraph Platform
    PICK --> CHK{"Type, size and count OK? RULE-011"}
    CHK -- No --> REJ(["Refused with the reason"])
    CHK -- Yes --> NAME{"Name held by a live knowledge file? NFC, ignore case, RULE-077 (checked first, CR-014)"}
    NAME -- No --> SAME{"Identical to a live knowledge file? EC-023"}
    SAME -- Yes --> REUSE(["Existing file reused under its own name; owner told it is already in the knowledge"])
    SAME -- No --> UP["Upload and extract text"]
    NAME -- "Yes (also when identical, EC-087)" --> ASK
    ASK -- Cancel --> NOCH(["Nothing changes"])
    ASK -- Replace --> IDC{"Content identical to a stored knowledge file? CR-014"}
    IDC -- "Same as the file holding the name (EC-087)" --> DONEI(["Done at once: nothing uploaded or re-processed; file, items and access stay; name takes the new spelling; owner told"])
    IDC -- "Same as another live file (EC-088)" --> OTHER(["Nothing changes; owner told which file holds the content"])
    IDC -- "Same as a file in the Trash (EC-089)" --> BACK["That file comes back under the new name"]
    BACK --> SWAP
    IDC -- No --> UPR["Upload and extract the new version; old file keeps the name meanwhile"]
    UPR --> OKR{"New version ready or no text within 1 hour?"}
    OKR -- "No: rejected, failed or expired (EC-069)" --> KEEP(["Old file and its knowledge unchanged"])
    OKR -- "Yes (also no text, EC-070)" --> SWAP["In one step: old FILE to Trash; its items stay, linked to the new version, same access (D-4)"]
    SWAP --> SEC
    UP --> TXT{"Text found?"}
    TXT -- No --> NT(["Stored as no text; owner told; no items"])
    TXT -- Yes --> SEC["For each section, one job per file, handing over between sections"]
    SEC --> SKIP{"Same text already an item from this file? DEV-103"}
    SKIP -- Yes --> SK(["Skipped silently"])
    SKIP -- No --> DUP{"Repeat or contradiction? RULE-020"}
    DUP -- Yes --> SUG(["Suggestion waits on the Suggestions tab"])
    DUP -- No --> ITEM(["Knowledge item with the file's agent access"])
  end
```

Changing a file's agents later applies to every item from the file, live or in the Trash, and to its pending suggestions
(RULE-076). Deleting the file moves only the file to the Trash; its items stay (RULE-064).

---

## P-11 Chat attachment lifecycle — To-be (CR-009)
RULE-074, RULE-075, RULE-008, RULE-018.

```mermaid
flowchart TD
  subgraph Owner
    A(["Attach a file in a chat"]) --> SEND["Send the message"]
    DEL{"Delete the conversation?"}
    RES{"Restore it within 30 days?"}
  end
  subgraph Platform
    A --> CH{"Checks RULE-011; identical file already in THIS conversation?"}
    CH -- "Identical here" --> RU["Reuse that attachment"]
    CH -- "New here (any name, EC-065)" --> ST["Store as an attachment of this conversation; never knowledge, not on the Files tab"]
    SEND --> CTX["Addressed agents use it as context in this conversation only"]
    CTX --> DEL
    DEL -- No --> RET{"Retention period over? RULE-018"}
    RET -- Yes --> GONE
    RET -- No --> CTX
    DEL -- Yes --> TR["Conversation and its attachments to the Trash together"]
    TR --> RES
    RES -- Yes --> BACK["Conversation and attachments restored together"]
    BACK --> CTX
    RES -- "No: 30 days passed" --> GONE(["Conversation, attachments and their text deleted from the database and file storage"])
  end
```

---

## P-12 Knowledge question in chat (web and Telegram) — To-be (CR-009)
RULE-078, RULE-016, RULE-020, RULE-024, RULE-025, RULE-043; ENH-007.

```mermaid
flowchart TD
  subgraph Owner
    M(["Writes in a chat, e.g. VAT is now 5% for us"])
    CHOOSE{"Keep old, Use new or Keep both?"}
  end
  subgraph Agent
    M --> REP["Replies as usual; marks the owner's statement as knowledge"]
  end
  subgraph Platform
    REP --> CHK{"Check possible? light model RULE-053"}
    CHK -- "No (EC-079)" --> PEND
    CHK -- Yes --> FOUND{"Repeats or contradicts an item this agent may use? RULE-020"}
    FOUND -- No --> DR(["No question; daily-report candidate as today, D-6"])
    FOUND -- Yes --> FIRST{"First question in this reply?"}
    FIRST -- No --> PEND
    FIRST -- Yes --> Q["Question card under the reply; on Telegram a message with 3 buttons"]
    Q --> CHOOSE
    Q -- "Not answered" --> PEND["Pending on the Suggestions tab"]
    PEND --> EXP{"Decided within 7 days? RULE-024"}
    EXP -- No --> EXPD(["Expired; nothing stored; old item unchanged"])
    EXP -- Yes --> CHOOSE
    CHOOSE --> WIN{"First decision? RULE-025"}
    WIN -- No --> AD(["Already decided"])
    WIN -- "Keep old" --> KO(["Nothing stored"])
    WIN -- "Use new" --> UN(["New statement stored with the old item's access; old item to Trash"])
    WIN -- "Keep both" --> KB(["New statement stored beside the old item"])
  end
```

---

## P-13 Data export with cancel and readable copies — To-be (CR-016)
```mermaid
flowchart TD
  subgraph Owner
    S([Settings: Request export]) --> RA[Re-authenticate]
    RA --> W[Wait; page shows Preparing]
    W --> T{"Still preparing after 3 minutes? RULE-086"}
    T -- No --> W
    T -- Yes --> CB[Press Cancel and confirm]
    DL[Download from the link]
  end
  subgraph Platform
    RA --> Q[Start the export job]
    Q --> B[Build JSON files, original files, readable copies RULE-087]
    B --> C1{"Cancelled meanwhile? RULE-086"}
    C1 -- Yes --> X[Discard any stored file]
    C1 -- No --> OK1{"Over the size cap? TD-046"}
    OK1 -- Yes --> F[Failed alert]
    OK1 -- No --> R[Store ZIP, mark ready, alert]
    R --> DL
    CB --> CX{"Still queued or building?"}
    CX -- Yes --> CC[Mark cancelled, stop retries, free Request export]
    CX -- No --> NP[Refused: not pending EC-100]
    CC --> X
  end
```

---

## P-14 Turn the authenticator app on or off — To-be (CR-016, rewritten by CR-017)
CR-017 supersedes the CR-016 diagram (turning the second factor off for a password-only sign-in, recovery codes, other sessions signed
out). The second step is never off; only the authenticator app is optional (RULE-091). Owner decisions of 2026-12-15: a simple switch,
no password, no code, no warning, no alert; an activity entry only.
```mermaid
flowchart TD
  subgraph Owner
    S([Settings: Security, authenticator switch]) --> CH{"Switch on or off?"}
    SCAN[Scan the new QR code, type the first app code once]
  end
  subgraph Platform
    CH -- On --> CLR[Remove any old factor; create a new factor and a new QR code]
    CLR --> SCAN
    SCAN --> OK2{"First app code correct? EC-143"}
    OK2 -- "No, under 5 tries" --> SCAN
    OK2 -- "No, 5 tries or left" --> ST([Stays off; next switch-on shows a new QR code EC-106])
    OK2 -- Yes --> ON[Store app on; no recovery codes]
    CH -- Off --> OFF[Remove every app factor at the identity provider; store app off]
    ON --> AL[Activity entry only: no alert e-mail, no in-app alert]
    OFF --> AL
    AL --> KEEP([Every session stays signed in EC-105; sign-in still needs a code RULE-089])
  end
```

---
## P-15 Sign in with a second step — As-is (CR-016 as approved, PR #88)
```mermaid
flowchart TD
  subgraph Owner
    S([Open the app]) --> PW[Enter e-mail and password]
    CODE[Enter the app code or a recovery code]
  end
  subgraph Platform
    PW --> OKP{"Password correct? RULE-066"}
    OKP -- No --> F([Generic error; failure counted])
    OKP -- Yes --> SET{"Second factor on? RULE-088"}
    SET -- "Off" --> IN1([Signed in with the password alone])
    SET -- "On" --> CODE
    CODE --> OKC{"Code correct?"}
    OKC -- No --> F
    OKC -- Yes --> IN2([Signed in])
  end
```

## P-15 Sign in with a second step — To-be (CR-017)
```mermaid
flowchart TD
  subgraph Owner
    S([Open the app]) --> PW[Enter e-mail and password]
    CHO{"Choose: E-mail me a code, or Use my app"}
    ENT[Enter the 6-digit code]
    RES[Send a new code after 60 s]
    NEWPW[Choose a new password: UC-026]
  end
  subgraph Platform
    PW --> LK{"Locked? RULE-066"}
    LK -- Yes --> LOCK([Locked: no code sent or accepted EC-115])
    LK -- No --> OKP{"Password correct?"}
    OKP -- No --> F([Generic error; failure counted])
    OKP -- Yes --> LEN[Count the password's characters in memory; keep only a yes/no flag RULE-096]
    LEN --> APP{"Authenticator app on? RULE-091"}
    APP -- "Off (default)" --> SEND[E-mail a code: 6 digits, 10 min, once RULE-090]
    APP -- "On" --> CHO
    CHO -- App --> ENT
    CHO -- E-mail --> SEND
    SEND --> SENT{"E-mail accepted by the mail service?"}
    SENT -- No --> NS([Could not send: try again or use the app; never the password alone EC-110])
    SENT -- Yes --> ENT
    RES --> LIM{"Within limits? 60 s, 5 per hour EC-113"}
    LIM -- Yes --> SEND
    LIM -- No --> WAIT([Told when to try again])
    ENT --> OKC{"Code right, newest, unused, not expired, same purpose and attempt? EC-111, EC-112, EC-114"}
    OKC -- No --> F
    OKC -- Yes --> SHORT{"Password under 8 characters?"}
    SHORT -- No --> IN([Signed in; activity entry with the method, never the code RULE-094])
    SHORT -- Yes --> FLAG[Signed in, session marked password change required EC-140]
    FLAG --> NEWPW
  end
```

---
## P-16 Change password — To-be (CR-017)
Owner's order of 2026-12-15: current, new, confirm → checks → then the code → confirm. **CR-018:** the rules list under the new-password
field shows each RULE-097 rule live and keeps the button disabled until all pass (RULE-098); "store the new password" follows P-18.
```mermaid
flowchart TD
  subgraph Owner
    S([Settings: Security, Change password]) --> FORM[Current password, new password, confirm; rules list updates live RULE-098]
    FORM --> SAME{"Both new passwords equal?"}
    SAME -- No --> FIX([Form says so; nothing sent])
    CHO{"App on: E-mail me a code, or Use my app"}
    CODE[Enter the code]
    RELOG[Sign in again with the new password]
  end
  subgraph Platform
    SAME -- Yes --> OK1{"Current password correct? RULE-066"}
    OK1 -- No --> NO([Refused; failure counted; no code sent EC-122])
    OK1 -- Yes --> POL{"RULE-097: 8 to 20, A-Z, a-z, 0-9, special, English characters only, not the current one, not leaked?"}
    POL -- No --> WEAK([Refused with every reason; no code sent EC-120])
    POL -- "Leaked list unreachable" --> WARN[Accept with a warning EC-121]
    POL -- Yes --> OPEN[Open the change attempt; keep only a keyed hash of the new password]
    WARN --> OPEN
    OPEN --> APP{"Authenticator app on?"}
    APP -- No --> SEND[E-mail a change-password code RULE-090]
    APP -- Yes --> CHO
    CHO -- E-mail --> SEND
    CHO -- App --> CODE
    SEND --> CODE
    SEND -. cannot send .-> NS([Could not send; nothing changes EC-152])
    CODE --> OK2{"Code right and same new password? EC-142"}
    OK2 -- No --> NO2([Refused; wrong code counted; nothing changes])
    OK2 -- Yes --> STORE[Store the new password at the identity provider; result certain, see P-18 RULE-099]
    STORE --> END1[End every session, including this one; re-authentication tokens gone]
    END1 --> AL[Alert e-mail, in-app alert, activity entry password_changed]
    END1 -. fails .-> JOB[Retried job ends the sessions within 1 minute EC-124]
    AL --> OUT([Sign-in page: Password changed])
    OUT --> RELOG
  end
```

---

## P-17 Reset a forgotten password — To-be (CR-017)
Owner decision of 2026-12-15 (RULE-095). The answer to step 1 is always the same, so nobody learns whether an account exists.
**CR-018:** the new password follows RULE-097 with the live rules list (RULE-098); "store the new password" follows P-18.
```mermaid
flowchart TD
  subgraph Owner
    S([Sign-in page: Forgot password]) --> EM[Enter the e-mail address]
    CODE[Enter the reset code]
    APPC[Enter an app code]
    NEWPW[New password twice; rules list updates live RULE-098]
    RELOG[Sign in with the new password and a code]
  end
  subgraph Platform
    EM --> SAMEANS[Answer always: If this address belongs to an account, we sent a code EC-133]
    EM --> MATCH{"Account's verified address, not locked, within limits? EC-134, EC-135"}
    MATCH -- No --> NOTHING([Nothing sent, nothing stored])
    MATCH -- Yes --> SEND[E-mail a reset code: 6 digits, 10 min, once RULE-090]
    SEND -. cannot send .-> LOGF([Logged without the code; answer unchanged EC-152])
    SEND --> CODE
    CODE --> OKC{"Code right, newest, unused, not expired?"}
    OKC -- No --> BAD([Same error for every case; counted for the account EC-135, EC-137])
    OKC -- Yes --> APP{"Authenticator app on? RULE-091"}
    APP -- Yes --> APPC
    APPC --> OKA{"App code right?"}
    OKA -- No --> BADA([Refused; counted; phone lost: sign in and switch off, or runbook EC-136])
    OKA -- Yes --> NEWPW
    APP -- No --> NEWPW
    NEWPW --> POL{"RULE-097 rules, not leaked, not the current one, within 10 minutes? EC-137, EC-138"}
    POL -- No --> WEAK([Refused with the reason, or start again])
    POL -- Yes --> STORE[Store the new password; result certain, see P-18 RULE-099]
    STORE --> END1[End every session; close grants and open attempts EC-139]
    END1 --> AL[Alert e-mail: Your password was reset; in-app alert; activity password_reset]
    AL --> RELOG
  end
```

---

## P-18 Confirm whether a new password was saved — To-be (CR-018)
Owner decision of 2026-12-16 (RULE-099): the result of saving a new password is never left unknown. Used by P-16 and P-17.
```mermaid
flowchart TD
  subgraph Owner
    WAITS[Sees: We couldn't confirm the change yet]
    OKMSG([Sees: Password changed; signs in again])
    NOMSG([Sees: Your password was not changed. Try again])
  end
  subgraph Platform
    START([New password passed every check]) --> SET[Ask the identity provider to store it]
    SET --> ANS{"Answer?"}
    ANS -- Stored --> SAVED[Saved]
    ANS -- Refused --> NOTSAVED[Not saved]
    ANS -- No answer --> AGAIN[Ask again with the same password, up to 2 times within 30 s P]
    AGAIN --> ANS2{"Answer?"}
    ANS2 -- Stored --> SAVED
    ANS2 -- "Refused for a reason the first try would also have hit" --> NOTSAVED
    ANS2 -- "Still no answer" --> PEND[Pending: keep only an encrypted copy, deleted with the result, at most 24 h P]
    PEND --> WAITS
    PEND --> BG[Background check asks again every 30 s, then every 2 min P]
    BG --> ANS3{"Answer?"}
    ANS3 -- Stored --> SAVED
    ANS3 -- Refused --> NOTSAVED
    ANS3 -- "No answer, window not over" --> BG
    ANS3 -- "No answer for 24 h" --> WIN[Window end: decision CR-018 Q-7]
    SAVED --> ONCE[Exactly once: every session ends, alert e-mail and in-app alert, activity entry; encrypted copy deleted]
    ONCE --> OKMSG
    NOTSAVED --> NOTHING[Nothing else changes; encrypted copy deleted]
    NOTHING --> NOMSG
  end
```

---

## P-19 Sign up with the account type and data region — To-be (CR-019)

> **CR-020 (owner decision 2026-12-18):** in Wave C the "Choose data region" step and the Google / Microsoft branch are removed: every account is created in the EU and sign-up is e-mail and password with an e-mailed code (RULE-101, RULE-102, RULE-103 deferred). The flow is drawn as revised in [api-sequence-diagrams.md#wave-c-sign-up](../04-design/api-sequence-diagrams.md#wave-c-sign-up).

Owner decisions Q-1, Q-7, Q-11, Q-12 of 2026-12-16 (RULE-100..RULE-103, RULE-119, RULE-120). The answer to "Sign up" is the same for every
address, so nobody learns who has a login. Google and Microsoft follow RULE-103: no e-mailed code and no authenticator code after the provider (owner decision Q-13); only e-mail sign-up is confirmed with a code.
```mermaid
flowchart TD
  subgraph Visitor
    S([Sign up]) --> M{"E-mail and password, or Google / Microsoft?"}
    TYPE["Choose account type: individual, or organization with its name"]
    REG["Choose data region: Saudi Arabia or EU. Hint: cannot be changed later"]
    LANG["Choose language, accept terms and privacy policy"]
    CODE["Enter the e-mailed code"]
    WAIT(["Sees: Your account is waiting for activation"])
  end
  subgraph Platform
    M -- "E-mail" --> RULES["Password rules shown live RULE-097, RULE-098"]
    M -- "Google / Microsoft" --> VER{"Provider reports a verified e-mail? RULE-103"}
    VER -- No --> REFV(["Refused, no login created EC-177"])
    VER -- Yes --> TYPE
    RULES --> TYPE
    TYPE --> REG --> LANG --> LIM{"Within sign-up limits and bot check? EC-173"}
    LIM -- No --> REFL(["Refused for now"])
    LIM -- Yes --> EXIST{"Address already has a login? RULE-100"}
    EXIST -- Yes --> SAME["Same answer on screen; e-mail to the existing user: someone tried to sign up EC-170"]
    EXIST -- No --> VIA{"Sign-up method? RULE-101"}
    VIA -- "Google / Microsoft" --> CREATE
    VIA -- "E-mail" --> SEND["E-mail a 6-digit code, RULE-090 rules"]
    SEND --> CODE
    CODE --> OK{"Code right and in time? EC-172"}
    OK -- No --> AGAIN(["Try again or new code; unconfirmed sign-up removed after 24 h P"])
    OK -- Yes --> CREATE["Create login and account in the chosen region, state read-only RULE-102, RULE-119"]
    CREATE --> WAIT
  end
  subgraph Platform_staff["Platform staff"]
    ACT["Activate the account by hand RULE-120"] --> MAIL(["Owner e-mailed: account active"])
  end
  CREATE --> ACT
```

---

## P-20 Invite a person to an organization — To-be (CR-019)
Owner decision Q-1 (RULE-108, RULE-100, RULE-124). Only the invited e-mail address can accept.
```mermaid
flowchart TD
  subgraph Admin["Organization owner or admin"]
    I(["Invite: e-mail and role"]) --> CHK
  end
  subgraph Platform
    CHK{"Address already a member or invited? EC-186"}
    CHK -- "Member" --> R1(["Refused"])
    CHK -- "Invited" --> RESEND["Send again; the old link stops working"]
    CHK -- No --> SEAT{"Members plus pending invitations below the seat limit, and under 50 today? EC-189, EC-190"}
    SEAT -- No --> R2(["Refused with the limit"])
    SEAT -- Yes --> MAIL["E-mail the invitation, link valid 3 days"]
    RESEND --> MAIL
    VALID{"Link valid: not expired, cancelled or used; organization not deactivated or deleting? EC-187, EC-191"}
    VALID -- No --> R3(["This invitation is no longer valid"])
    VALID -- Yes --> WHO{"Signed in with the invited address?"}
    WHO -- "Other address" --> R4(["This invitation is for a•••@y.com EC-188"])
    WHO -- "No login yet" --> NEWL["Create a login: password or Google / Microsoft; no account type asked"]
    WHO -- Yes --> ACC
    NEWL --> ACC["Accept: membership with the invited role; read-only if the organization is read-only"]
    ACC --> NOTE["In-app notice to the inviter"]
  end
  subgraph Person["Invited person"]
    MAIL --> OPEN([Opens the link]) --> VALID
    NOTE --> IN(["Works in the organization, chosen in the account menu"])
  end
```

---

## P-21 Switch between accounts — To-be (CR-019)
Owner decision Q-1 (RULE-105, RULE-118, RULE-119). One active account at a time; data never mixes. No authenticator check at the switch: the app is optional for everyone (Q-14). A channel link such as Telegram stays with the account it was made for; switching on the web does not move it (Q-17).
```mermaid
flowchart TD
  subgraph User
    MENU(["Account menu: My account and organizations with region and role"]) --> PICK[Choose an account]
    WORK(["Works in the chosen account; its name always visible"])
  end
  subgraph Platform
    PICK --> MEM{"Still an active member? EC-185"}
    MEM -- No --> GONE(["You no longer have access to the account; other accounts offered"])
    MEM -- Yes --> ST{"Account state? RULE-119"}
    ST -- "Deactivated or deleting" --> GONE
    ST -- "Active or read-only" --> ACT["Make it the active account; only its data from now on RULE-118"]
    ACT --> BAN{"Read-only?"}
    BAN -- Yes --> RO["Read-only banner; changes and agent calls refused"]
    BAN -- No --> WORK
    RO --> WORK
    OLD["Request from a tab that still shows the previous account"] --> REF(["Refused: You switched account in another tab. Reload the page EC-184"])
  end
```

---

## P-22 Delete an account with 30 days to undo — To-be (CR-019)
Owner decision Q-9 (RULE-121; RULE-122 for a login). Invoices and legal records are kept as the law requires.
```mermaid
flowchart TD
  subgraph Owner["Account owner"]
    D([Delete account])
    LIST[Reads the list of effects] --> RA["Signs in again: password and code; types the phrase"]
    RESTORE[Restore account]
  end
  subgraph Platform
    D --> EMPTY{"Never activated and no content? EC-174"}
    EMPTY -- Yes --> NOW(["Deleted at once P"])
    EMPTY -- No --> LIST
    RA --> DEL["State deleting: members lose access and are e-mailed; sessions in the account end"]
    DEL --> STOP["Reminders, tasks and notifications stop; channel links (for example Telegram) disconnected; pending export cancelled; ready export kept P EC-213"]
    STOP --> MAIL["E-mail to the owner with the final date; reminders 7 days and 1 day before P"]
    MAIL --> WAIT{"Restored within 30 days?"}
    RESTORE --> WAIT
    WAIT -- Yes --> BACK(["Everything back; paused tasks stay paused until resumed EC-212"])
    WAIT -- "No, 30 days passed" --> GONE["Customer data deleted for good, files included"]
    GONE --> BK["Backups purged within the next 30 days RULE-062"]
    GONE --> KEEP(["Invoices, legal records and staff audit entries kept EC-215"])
  end
  subgraph Members["Organization members"]
    DEL --> MSG(["E-mail: the organization is being deleted; their other accounts unaffected"])
  end
```

---

## P-23 Leave an organization and transfer ownership — To-be (CR-019)
Owner decision Q-10 (RULE-109, RULE-110). The owner leaves only after a transfer or after deleting the organization; the last admin can
never leave.
```mermaid
flowchart TD
  subgraph Person["Member, admin or owner"]
    L([Leave the organization]) --> ROLE{"Is the person the owner?"}
  end
  subgraph Platform
    ROLE -- No --> OUT["Access ends at once; live updates and the channel link (for example Telegram) to the organization end RULE-109"]
    OUT --> CONTENT["Shared items stay with the organization; private chats and knowledge deleted after 30 days, export offered first, Q-16"]
    ROLE -- Yes --> CHOICE(["Transfer ownership or delete the organization first EC-193"])
    CHOICE --> T["Owner chooses an admin, confirms with password and code"]
    CHOICE --> DORG["Delete the organization: see P-22"]
    T --> WAITA{"Admin accepts within 7 days and is still an admin? EC-194"}
    WAITA -- No --> CANCEL(["Transfer cancelled; owner told"])
    WAITA -- Yes --> SWAP["Admin becomes owner; former owner becomes admin; both e-mailed"]
    SWAP --> FREE(["The former owner may now leave"])
  end
  subgraph New_owner["Chosen admin"]
    T --> ASK(["Asked to accept ownership"]) --> WAITA
  end
```

---

## P-24 Platform owner opens a customer's knowledge item — To-be (CR-019)
Owner decision Q-16 (RULE-130; the only exception to RULE-116). Knowledge items only; the platform owner only; every access logged.
```mermaid
flowchart TD
  subgraph Owner["Platform owner"]
    A(["Opens an account's knowledge list in the admin portal"]) --> PICK["Chooses an item and types a reason"]
    READ(["Reads the knowledge item"])
  end
  subgraph Platform
    PICK --> WHO{"Is the person the platform owner? RULE-130, NFR-039"}
    WHO -- No --> R1(["Refused and logged EC-227"])
    WHO -- Yes --> WHAT{"Is it a knowledge item (not a chat, an attached file, a meeting or other content)? EC-228"}
    WHAT -- No --> R2(["Refused and logged"])
    WHAT -- Yes --> WHY{"Reason entered? EC-229"}
    WHY -- No --> R3(["Enter a reason; nothing shown"])
    WHY -- Yes --> LOG["Write the staff audit log: who, when, account, items, reason RULE-117"]
    LOG --> READ
  end
  subgraph Customer["Customers"]
    TERMS["Terms and privacy policy tell customers this access exists BR-053, FR-144"]
  end
```

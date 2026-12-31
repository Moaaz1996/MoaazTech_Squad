# ADR-049 — App links: Microsoft Graph and Google's service for agents behind one adapter, a fixed list of operations, confirm cards

| Field | Value |
|---|---|
| Status | **Proposed** (CR-035, 2026-12-30); accepted when CR-035 is merged |
| Date | 2026-12-30 |
| Deciders | The owner (decisions of 2026-12-24 and 2026-12-29), solution-architect, security-reviewer |
| Related | BR-054; RULE-149..RULE-156, RULE-012, RULE-061, RULE-069; FR-166..FR-172; EC-290..EC-306, EC-348..EC-351; US-147..US-153; API-257..API-268; R-45, R-46, R-54; SEC-101..SEC-104; OQ-34..OQ-36, OQ-39; ADR-009, ADR-014, ADR-022, ADR-041 |

## Context

Customers connect their own files, calendars and mail; agents read and prepare, the customer confirms (CR-025). Rules of the providers, read on 2026-12-30:

- **Google.** "AI agents or similar access tools must use Workspace MCP servers or the Workspace CLI"; this is enforced from **1 February 2027**
  ([Google Workspace Updates](https://workspaceupdates.googleblog.com/2026/11/mcp-servers-cli-standardized-usage-tiers-now-available.html)). The
  [AI Tools Addendum](https://workspace.google.com/terms/ai-tools) (21 December 2026) forbids training with the data, keeping technical information for more
  than 30 days, and keeping user data after the link has ended. The free tier has a daily quota for the whole project
  ([reported](https://xenospectrum.com/en/google-workspace-ai-agent-retention/) as 5,000 requests for each product; to be checked in Google's console).
  MCP servers for Drive, Calendar and Gmail are generally available
  ([list](https://developers.google.com/workspace/guides/configure-mcp-servers)); their lists of operations were read directly on 2026-12-30.
- **Microsoft.** The default setting for companies does not let users allow `Calendars.*` and `Mail.*` themselves; an administrator must
  ([Microsoft](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/manage-app-consent-policies)). `Files.Read` is not on that list.
  Microsoft's window to choose files needs an access key in the browser
  ([Microsoft](https://learn.microsoft.com/onedrive/developer/controls/file-pickers)).

## Options

| Question | Option | For | Against |
|---|---|---|---|
| Google | **A. Google's MCP servers, called by our code like an API** | Allowed for agents after 1 February 2027; same content | A second protocol (JSON-RPC over HTTPS) |
| | B. The REST interfaces | Known | Not allowed for agents soon |
| Who chooses the operation | **A. Our own few tools for the model; code calls a fixed list at the provider** | The model never sees "send", "delete" or "share"; the same tools for both providers | We map the answers ourselves |
| | B. Give the provider's whole list to the model | No mapping | A mail with hidden instructions could make it delete or send (R-46) |
| OneDrive files | **A. Own page that lists one folder at a time through our server** | No access key in the browser; security policy stays | Our page looks different from OneDrive |
| | B. Microsoft's window | Familiar | Access key for all files in the browser; wider security policy |
| Ready-made connector service | Not chosen | — | No EU cloud, another company sees mails (CR-025) |

## Decision

Option A for each question.

### 1. Connections
1. `public.app_connection`: `account_id`, `owner_user_id`, `provider` (`microsoft`, `google`), `external_id`, `address`, `parts` (`files`, `calendar`, `mail`), `agent_ids`, `state` (`active`,
   `reconnect`, `removing`), `consent_version`, `consent_at`, `last_used_at`, `secret_id`. Row rules: **only this person in this account**, no exception for the team
   owner, no staff function reads it. Staff see counts by type through one function (RULE-116).
2. The refresh key is in `secure.secret` (ADR-014). Access keys live in memory for one request and are never stored, logged or sent to the browser.
3. Sign-in at the provider: authorization code with PKCE and a one-time state bound to the session (the table of ADR-010, with a new purpose). A fresh
   confirmation of the own login comes first (RULE-149). Only the permissions of the chosen parts are asked; a part added later asks only for itself.

| Part | Microsoft | Google |
|---|---|---|
| Always | `openid email offline_access` | `openid email` |
| Files | `Files.Read` | `drive.file` (only picked files) |
| Calendar | `Calendars.ReadWrite` | `calendar.events`, `calendar.calendarlist.readonly`, `calendar.events.freebusy` |
| Mail | `Mail.Read`, `Mail.Send` | `gmail.readonly`, `gmail.compose` (step 3) |

4. **Disconnect:** state `removing` at once, so nothing uses it any more; a job withdraws the access at Google, deletes the secret, the open cards and, for Google,
   the copied files (EC-348). Microsoft has no way to withdraw a single app from here; the page links to the person's own page at Microsoft.

### 2. Reading
1. `AppProvider` (one interface, two adapters in `src/apps/microsoft` and `src/apps/google`): `listEvents`, `freeTimes`, `createEvent`, `updateEvent`, `cancelEvent`, `searchMail`, `readMail`, `sendMail`,
   `listFolder` or `pickerUrl`, `downloadFile`. Nothing else exists in the code.
2. The Google adapter calls these operations only: `list_calendars`, `list_events`, `get_event`, `suggest_time`, `create_event`, `update_event`, `delete_event`; `get_file_metadata`,
   `download_file_content`; `search_threads`, `get_message`, `send_message`, `reply`. A test compares the calls with this list (TC-570).
3. The model gets our tools, only for agents the person has chosen: `calendar_read`, `calendar_free`, `mail_search`, `mail_read`, `prepare_event`, `prepare_mail`. Results are wrapped as
   untrusted data (RULE-069), cut to a budget of 3,000 tokens, at most 20 mails. The mail tools exist only in an answer to a message from the web app.
4. **Web or apps, never both (RULE-156 b).** With platform search the search tool closes at the first look into calendar or mail. The AI provider's own
   search cannot be closed in the middle of an answer; so the first step runs without it and offers a tool `search_the_web`. When the model calls it before any
   look into the apps, the answer starts again with that search and without the app tools.
5. Today and the daily report read events with the same adapter, without a model.
6. Nothing read is stored, apart from what the agent writes, and from the card (§3).

### 3. Confirm cards
1. `public.app_action`: `connection_id`, `thread_id`, `message_id`, `kind` (`mail`, `reply`, `event_create`, `event_update`, `event_cancel`), `payload`, `before`, `state` (`open`, `sending`, `done`, `failed`, `unclear`,
   `discarded`, `expired`), `expires_at` (24 hours), `idempotency_key`, `result_ref`. Same row rules as a connection. `prepare_event` and `prepare_mail` only write such a row.
2. **Confirm** is a request of the browser with the version of the card the person saw. The server moves the row from `open` to `sending` in one statement, so a
   second press finds nothing to do (EC-297). Then one call to the provider. No clear answer: `unclear`, never a second call (EC-298). For events the version mark of
   the provider is sent along, so a change made elsewhere wins (EC-299).
   Google may ask the person itself first (DEF-055, 2026-12-31): the row goes back to `open` with Google's question, and the person's choice goes with the next Confirm.
   Our code never answers that question.
3. Before the call code checks again: plan, switches, connection, limits (10 recipients, 20 mails a day), age.
4. "New recipient": the address is not in the person's list of confirmed recipients (`public.app_recipient`, a keyed hash).
5. Finished and expired cards lose their content after 30 days; the fact stays in the activity log (without content).

### 4. Plans and switches
`platform.plan` gets `app_files_calendars` (default on for paid plans) and `app_mail` (default off). `platform.settings` gets one switch for each app, off at first. `public.account` gets
`app_links_enabled` for the team. One function decides; app, tools, jobs and Confirm use the same one. A nightly job deletes connections that are unused for 30
days after the plan ended.

### 5. Interfaces

| ID | Method and path | What |
|---|---|---|
| API-257 | `GET /apps` | Own connections, what the plan and the platform allow |
| API-258 | `POST /apps/{provider}/start` | Parts and agents, agreement; returns the address at the provider |
| API-259 | `GET /apps/{provider}/callback` | The provider sends the browser back |
| API-260 | `PATCH /apps/{connectionId}` | Agents, switches for Today and the daily report |
| API-261 | `DELETE /apps/{connectionId}` | Disconnect |
| API-262 | `GET /apps/{connectionId}/files` | One folder of OneDrive |
| API-263 | `POST /apps/{connectionId}/files/import` | Picked files into Knowledge or a chat |
| API-264 | `POST /documents/{documentId}/refresh` | "Get newest version" |
| API-265 | `GET /app-actions/{id}`, `PATCH`, `DELETE` | Read, change, discard a card |
| API-266 | `POST /app-actions/{id}/confirm` | Confirm |
| API-267 | `PATCH /admin/settings/apps` | Switch for each app (platform owner) |
| API-268 | `PATCH /account/apps` | Switch for the team (owner, admin) |

### 6. Security review of the design

| ID | Severity if it happened | Danger | Answer |
|---|---|---|---|
| SEC-101 | High | A mail or an invitation gives the agent orders (delete, forward, search with private text) | The model has no tool that changes anything; web and apps exclude each other; new recipients are marked; a person confirms each action (TC-532, TC-570, TC-571) |
| SEC-102 | High | An access key leaks (database, log, browser) | Refresh key encrypted with its own key, access keys only in memory, never in the browser; the log filter knows both patterns |
| SEC-103 | High | A connection is attached to the wrong person (stolen or swapped sign-in answer) | PKCE, one-time state bound to session, person and account, 10 minutes, exact return address; the page shows the connected address and sends a security notice |
| SEC-104 | Medium | A card is changed between reading and confirming | Confirm carries the version of the card; the server sends only what the row holds |

### 7. Tests without real accounts
The owner has no Microsoft 365 work account yet. Two test doubles (`tests/support/fake-microsoft.ts`, `fake-google.ts`) answer like the providers, with the errors of EC-290..EC-305. Before an
app is opened: a test with a real account of each kind (personal, company), and the points marked "to check" below.

## Consequences
- Good: ready for Google's rule of February 2027; one place for each provider; the most dangerous operations do not exist in our code.
- Bad: two protocols; every new operation needs a change of code.
- To check with real accounts: (1) Google's window for choosing files by redirect (`trigger_onepick`) is described for desktop and phone apps; if it refuses a web app, its window runs
  on an own page with an own security policy; (2) the quota of Google's free tier; (3) how long Microsoft keeps an unused refresh key.
- What the owner needs before opening: an app registration at Microsoft and one at Google (free), the company data for their reviews (OQ-35), the lawyer's answers (OQ-34, OQ-39).
- Order of the build: (1) connections, files, calendars; (2) Outlook mail; (3) Gmail after OQ-36.

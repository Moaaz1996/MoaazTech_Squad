# ADR-050 — Microsoft Teams as a second chat channel with an own small client; WhatsApp is not built

| Field | Value |
|---|---|
| Status | **Proposed** (CR-036, 2026-12-30); accepted when CR-036 is merged. Extends [ADR-015](ADR-015-channel-layer.md) and [ADR-012](ADR-012-telegram.md) |
| Date | 2026-12-30 |
| Deciders | The owner (decisions of 2026-12-14 and 2026-12-29), solution-architect, security-reviewer |
| Related | BR-035; RULE-040, RULE-042..RULE-045, RULE-105, RULE-173, RULE-174; FR-192; EC-352..EC-356; US-171, US-172; API-269..API-271; R-55; SEC-105, SEC-106; OQ-40 |

## Context
The channel layer was made for more than Telegram (ADR-015). The rules of the two companies, read on 2026-12-30:

- **Microsoft Teams** delivers messages to a web address with a signed key and takes answers at the address that comes with the message
  ([Microsoft](https://learn.microsoft.com/en-us/azure/bot-service/rest-api/bot-framework-rest-connector-authentication)). Apps with AI need a disclaimer, a way to report
  answers and one welcome message, and may not ask for payments
  ([store rules](https://learn.microsoft.com/en-us/microsoftteams/platform/publishing/office-store-approval)). A message can have about 100 KB.
- **WhatsApp:** Meta ends accounts of AI assistants outside the EEA, Türkiye and Brazil
  ([report of December 2026](https://ppc.land/meta-gives-ai-startup-twin-30-days-to-stop-whatsapp-chats-in-most-markets/)); the United Kingdom ordered the same on 14 December 2026, decided by
  the **phone number** ([report](https://ppc.land/cma-forces-meta-to-treat-rival-ai-agents-like-any-other-whatsapp-business/)). Meta's own page could not be opened from here; it has to be read before any decision to build.

## Options

| Question | Option | For | Against |
|---|---|---|---|
| Client for Teams | **A. Own small client (`src/channels/teams`), like the one for Telegram** | Fits our routes, jobs and tests; few lines; no second server | We follow changes of the interface ourselves |
| | B. Microsoft's Teams SDK | Everything ready | Made for an own server with its own routes, state and login; most of it unused |
| Installing | **A. App package for the company's administrator, store later** | Works without waiting for a review | One more step for the customer |
| | B. Store only | One click | Weeks of review; needs a verified company account |
| WhatsApp | **A. Wait** | No risk of losing the number and the chats | Customers miss it |
| | B. Build for the allowed countries | Europe, United Kingdom, Türkiye, Brazil | Not for our first market; needs a verified company at Meta |
| | C. Build for everybody | — | Against Meta's terms; not offered as a choice |

## Decision
Option A for each question.

1. **One core for both channels.** `ChannelService` keeps the rules (codes, places, commands, routing, long answers, buttons). What is special to Telegram moves behind a port with
   `send`, `edit`, `clearButtons` and the limits of the channel. `channel_link.channel` and the lists of channels accept `teams`. The external id of a Teams person is
   company id and account id together, stored as a keyed hash; the address for answers is stored encrypted.
2. **Incoming (API-269 `POST /channels/teams/webhook`).** Checked in this order, before anything is read from the database: size (256 KB), the signature (RS256 with Microsoft's
   published keys, kept 24 hours), issuer, our app id, time (5 minutes), and that the answer address in the key equals the one in the message. Then it is stored once by its
   message id, answered with 200, and a job does the work, as with Telegram. Library: `jose` (new, small, no dependencies) for the signature.
3. **Outgoing.** A key from Microsoft for our own app, kept in memory until shortly before its end. We send only to addresses of Microsoft on a fixed list
   (`smba.trafficmanager.net`), so a forged address leads nowhere. Text in the Markdown that Teams knows; Arabic right to left; the mark "AI generated"; buttons as a card. 429 and 5xx
   are tried again (RULE-044); 403 and 404 mark the link as blocked.
4. **App package (API-270 `GET /channels/teams/package`).** Made by the server from a manifest (name, icons, private chat only, our app id, links to privacy and terms), the same
   for everybody. API-271 `POST /channels/teams/link-codes` as for Telegram.
5. **Switches.** The platform owner has one for Teams in the settings, off until the app is registered; expert agents in Teams have their own switch in the account.
6. **WhatsApp:** nothing is built. The page Channels has one sentence about it.

## Security review of the design

| ID | Severity if it happened | Danger | Answer |
|---|---|---|---|
| SEC-105 | High | Somebody else calls the webhook, or makes us send an answer with our key to a foreign address | Signature, issuer, app id, time and answer address are checked; fixed list of addresses (TC-573) |
| SEC-106 | Medium | An administrator of a company or a colleague reads answers in Teams | Private chat only; the page says that the company's administrator can keep and read chats in Teams; no mails and calendars there (RULE-152) |

## Consequences
- Good: customers with companies get their channel; every rule is written once for both channels.
- Bad: chats in Teams are also stored by the customer's company at Microsoft; the page says so before linking.
- Tests run against a test double. **To check with a real company account:** our app is registered for one company (new apps for many companies are no longer possible at Microsoft's bot
  service); that it can be installed in other companies has to be proved once before customers get it.
- What the owner needs before opening: a free app and bot registration at Microsoft Azure, and one company account for the test.

# ADR-040 — Plans and trials: no account acts without a subscription; trial on activation; limits from plan settings

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020 revision 3, 2026-12-18); accepted when CR-020 is merged. Replaces the D-W3 proposal of the security review (SEC-074) and the `platform.limit_default` design of ADR-023 / ADR-027 |
| Date | 2026-12-18 |
| Deciders | The owner (decision 5 of 2026-12-18; Q-7 and Q-8 answered 2026-12-18, revision 3b), solution-architect |
| Related | RULE-111, RULE-119, RULE-120, RULE-124 (changed by CR-020 rev 3), RULE-108, RULE-067, RULE-026, RULE-135 (add-ons, rev 3b), RULE-138..RULE-140 (CR-021); FR-130, FR-149, FR-152..FR-154 (CR-021), FR-131, FR-139; EC-191, EC-217; SEC-058, SEC-074; ADR-022, ADR-023, ADR-027, ADR-032, ADR-036, ADR-041 |

## Context

Owner decision 5 (2026-12-18): **no individual or organization account can act on the platform without a subscription.** After the
platform owner activates a new account, it gets a **trial plan**. The trial's length and features (for example invitations, number of
agents, searches) are configured by the platform owner in **plan settings**. Until Wave D brings payments, activation and plan changes are
manual. Invitation abuse (SEC-074) is controlled through plan limits.

CR-019 had "read-only until activated" (RULE-120) and limits as account settings with pilot defaults (RULE-124). This ADR keeps both and
adds the plan and the subscription between them.

## Options considered

| Criterion (weight) | A. **Plans in the platform schema; one current subscription per account; limits = plan value unless a per-account override; checked by the state guard at request time** | B. Limits copied into each account at activation | C. A billing provider's plan objects now |
|---|---|---|---|
| Owner changes a plan once for all accounts on it (×3) | 5 | 1: every account to update | 4 |
| Expiry exact without a job (×2) | 5: `ends_at` compared at request time | 3 | 4 |
| Ready for Wave D payments (×2) | 4: a subscription row a payment can extend | 2 | 5 |
| Effort now (×2) | 4 | 5 | 1: payments are Wave D |
| **Weighted score** | **4.6** | 2.6 | 3.6 |

## Decision

We will use **Option A**.

### 1. Plan settings (platform owner only)

`platform.plan`: `id`, `code` (unique, `[a-z0-9-]{2,40}`), `name_en`, `name_ar`, `kind` (`trial` | `paid` | `internal`), `account_type`
(`individual` | `organization`), `trial_days` (1..365, required when `kind = 'trial'`, null otherwise), `is_default_trial` (partial unique
per `account_type` among live trial plans), and the **limits** (all `not null`, checked ranges):

| Limit | Meaning | Range | Day-1 value of the trial plans (owner accepted Q-7 on 2026-12-18; changeable in plan settings) |
|---|---|---|---|
| `seat_limit` | Active members incl. owner and open invitations | individual: exactly 1; organization: 2..10,000 | organization trial: 5 |
| `enabled_agent_limit` | Enabled catalogue agents in the account (RULE-067, RULE-124) | 1..100 | 10 |
| `invitations_per_day` | Invitations sent per organization per UTC day (RULE-108) | 0..50 | 5 |
| `storage_quota_bytes` | Files of the account | ≥ 0 | 1 GB |
| `active_task_limit` | Active scheduled and tracking tasks (RULE-026); task add-ons raise it for the plan period (§5) | 0..1,000 | 5 |
| `platform_search_monthly_limit` | Platform searches per account per calendar month (ADR-041) | 0..100,000 | 300 (owner's pilot cap) |

Plus `archived_at` (an archived plan cannot be given to new accounts; accounts on it keep it), `created_at`, `updated_at`. Only the platform
owner creates and edits plans (API-204..API-206); every change is in the staff audit log with before/after values (ADR-027). Trial and
paid plans' prices are **not** stored in Wave C (Wave D). Day-1 rows (accepted with Q-7): "Trial – individual" (14 days), "Trial – organization" (14
days), and "Internal" (`kind = 'internal'`, highest limits, for account 1).

### 2. Subscription of an account

`account_subscription` (account table area, written only by definer functions, readable by `msq_app` for the active account): `id`,
`account_id`, `plan_id`, `status` (`trial` | `active` | `expired` | `cancelled`), `starts_at`, `ends_at` (trial: `starts_at + trial_days`;
paid in Wave C: chosen by staff or none), `set_by_user_id`, `reason`, `created_at`. Partial unique `(account_id) where status in ('trial',
'active')`: **at most one current subscription**. History rows stay (expired, cancelled).

An account has a **live subscription** when its current row has `status in ('trial','active')` and (`ends_at is null` or `ends_at > now()`).
The check is made **at request time** (and in the job claim), so a trial ends exactly on time; `maintenance.hourly` only marks rows
`expired` and sends the e-mails of §4.

**No path around the check (SEC-084):** the comparison uses the database clock (`now()`), never the app server's; the subscription and
`app.account_entitlements()` are read in the request's own transaction and **never cached across requests** (a cache, if one is ever
added, expires at the earliest of 60 s and `ends_at`); every `security definer` function that writes for an account (the search
reservation of ADR-041, seat and invitation functions, task and agent triggers) checks `app.account_writable(account_id)` itself, because
RLS policies, including the restrictive second wall, do not apply inside a definer function; system steps on `msq_system` (which bypasses
RLS) call the same guard before acting for an account. Covered by the two-account harness with one account whose trial ended a second ago.

### 3. What "cannot act" means

The state guard of ADR-032 (`assertAccountAllows(action)`) treats an account **without a live subscription exactly like `read_only`**:
viewing, export, profile, sign-in security, sign-out, leaving and the owner's delete still work; agent calls (web and Telegram),
creating or changing content, invitations, enabling agents and scheduled tasks are refused with `403 SUBSCRIPTION_INACTIVE` ("Your trial
has ended" / "This account has no plan yet. The platform team will activate it."), and agents answer with the system text (no AI call).
The restrictive `account_writable` RLS policy (ADR-022 §4) checks the same condition as its second wall. Jobs of such an account wait in
the queue (ADR-034); recurring steps skip it.

### 4. Life of an account

```mermaid
stateDiagram-v2
  [*] --> waiting: sign-up / new organization / upgrade (state read_only, no subscription)
  waiting --> trial: staff activate (API-172): state active + default trial plan of the account type, or a chosen plan
  trial --> paid: staff give a paid plan (API-207, manual until Wave D)
  trial --> expired: trial end passed (checked at each request)
  expired --> paid: staff give a plan (API-207)
  expired --> trial: platform owner extends or restarts a trial (API-207, reason)
  paid --> expired: ends_at passed (if set)
```

- **Activation (RULE-120, API-172 `activate`)** in one definer call: `account.state = 'active'` and a subscription on the default trial
  plan of the account's type (or the `planId` given by the staff member), with a reason; audit entry; e-mail and in-app notice to the owner
  with the trial end date in the owner's time zone.
- **Who may give which plan (SEC-079):** activation starts a subscription **only when the account has never had one** for its current account type (no
  subscription row since `upgraded_at`; an upgraded organization gets one organization trial); activating an
  account again after `read_only` restores the state and leaves the subscription as it is (an expired trial stays expired), so setting an
  account read-only and back can never restart a trial. Extending or restarting a trial (API-207), giving an `internal` plan, giving a paid
  plan **without** `ends_at` or with `ends_at` more than 12 months ahead (P), a per-account `platform_search_monthly_limit` override above
  the plan's value (API-173) and a search add-on above 1,000 searches or a task add-on above 50 (API-208, P; revision 3b) are **platform owner only**; a sub-admin with
  `accounts.state` may choose at activation only a `trial` plan of the account's type, and a sub-admin with `accounts.limits` only `trial`
  or time-limited `paid` plans. Every subscription change, override and pack given by a sub-admin is in the staff audit log and in a daily
  e-mail summary to the platform owner (P).
- **Trial reminders (P):** e-mail to the account owner 3 days and 1 day before the trial ends, and when it has ended.
- **Upgrade (RULE-111; withdrawn by CR-021, not built):** the individual account's subscription is `cancelled`; the organization waits for activation (state
  `read_only`), then gets an organization plan.
- **Account 1 (RULE-128):** the release migration gives it the "Internal" plan without end (ADR-036 amendment).

### 5. Limits: plan value, optional per-account override

`account_limit` keeps one row per account but its columns become **nullable overrides** (`null` = use the plan). The effective value is
`coalesce(override, plan value)`, served by one definer function `app.account_entitlements()` (for the active account) that every limit
check uses: seats and invitations (ADR-023), the enabled-agent trigger (RULE-067), the storage quota, the active-task trigger (RULE-026)
and the platform-search counter (ADR-041). **Revision 3b (Q-8):** the effective `active_task_limit` is `coalesce(override, plan value)`
**plus** the `quantity` of every live **task add-on** of the account (`account_addon` with `kind = 'tasks'`, [ADR-041](ADR-041-web-search-modes-and-limits.md)
§3); search add-ons are consumed by the search counter instead. Overrides are set by staff with `accounts.limits` and a reason (API-173). Lowering a plan or an
override **never deletes or disables** anything that exists; new items are refused until the account is under the limit (P).

### 5a. Add-ons and the plan period (revision 3b, owner answer Q-8)

- Add-ons are of type **`searches`** (extra platform searches) or **`tasks`** (extra active tasks). Staff with `accounts.limits` set the
  **size and the price** when they give one (API-208); the price is recorded for the manual invoice (no payment in Wave C, Wave D connects
  payments). Limits on what a sub-admin may give stay as in §4 (searches above 1,000 and tasks above 50 (P) are platform owner only).
- An add-on is given only to an account with a live subscription and **belongs to that subscription's current period**: `expires_at` = the
  subscription's `ends_at`, or, for a subscription without an end, the end of the current UTC calendar month (P). **When the plan period
  ends, unused add-ons expire with it**; they are not carried into a new subscription (a plan change before the end also ends them, P);
  when the platform owner extends a trial, the add-ons of that subscription follow the new end.
- A task add-on that expires lowers the effective limit; as in §5 nothing that exists is disabled, new tasks are refused until the account
  is under the limit (EC-243).

### 6. Invitation abuse (SEC-074)

An account without a live subscription **cannot send invitations at all** (§3), so fresh, unactivated organizations send no e-mail. A
trial organization sends at most `invitations_per_day` (trial default 5, P) and stays within `seat_limit`; organization names are shown as
plain text in e-mails, never as a link. Creating organizations stays rate limited (10 per hour per session; since CR-021 API-229).

### 7. Automatic trial for new people, with a switch (CR-021, owner decisions 2026-12-24)

The owner asked why he must accept every new account and chose "Automatic, with an on/off switch". He then decided that people sign up as
users only, that the trial is for the personal account of a new person, and that an organization is always paid.

- **Setting:** `platform.setting`, one row: `automatic_trial_start` (boolean, default `true`), `automatic_trials_per_day` (integer 0..10,000,
  default 50, P), `updated_at`, `updated_by_staff_id`. Read by every staff member (API-226), changed by the platform owner only (API-227) with a
  reason; audit `setting.change` with before and after.
- **Start:** `app.start_automatic_trial(p_account)` (definer, `msq_system` only) is called **only by API-131 for a sign-up without an
  invitation**, in the same transaction that creates the login and the personal account. It activates the account and inserts the
  subscription on the default individual trial plan when all of these hold: the switch is on; the account is an individual account that was never
  activated; the login has no row in `platform.automatic_trial`; fewer automatic starts than the daily limit in this UTC day; a default trial plan
  exists. Otherwise it changes nothing and the account waits.
- **One per login:** `platform.automatic_trial` (`user_id` primary key, `account_id`, `started_at`). The row stays when the account is deleted and
  goes with the login. The daily limit counts these rows under an advisory transaction lock.
- **No trial:** a personal account created later (API-136), a sign-up from an invitation (it creates no account) and every organization.
- **By hand stays:** API-172 is unchanged for personal accounts and shares the subscription step with the function. A state set by staff is never
  changed by the function (SEC-079 holds).
- **Notice:** the e-mail and the in-app notice of the activation, sent after the commit, with the end date in the owner's time zone.
- **Not chosen:** a trial for organizations (owner decision), and asking for a payment card (payments are Wave D).

### 8. Teams are always paid; places with an own plan (CR-021, RULE-138..RULE-140)

> **CR-026:** the member plans of this section are replaced by §9 (amendment below).

**Plans.** `platform.plan` gets: `account_type = 'member'` as a third value (a **member plan**), `member_plan_id` (organization plans only,
required there: the member plan every place starts with), `monthly_token_limit` (`bigint`, `null` = no limit; individual and member plans) and
`is_offered` (customers may choose it; paid, not archived). A trial or internal plan of an organization cannot be created any more; the day-1
row "Trial – organization" is archived, an organization already on it keeps it until its end. In a member plan only `monthly_token_limit`,
`platform_search_monthly_limit` and `active_task_limit` count; in an organization plan only `seat_limit` (the number of places), `storage_quota_bytes`,
`enabled_agent_limit` and `invitations_per_day`. Prices are Wave D; until then `nameEn` / `nameAr` and the limits describe the offer.

**Order and payment.** A team is created by its payment and nobody approves it (owner decision 14:12 UTC). `plan_order` (login area, one row per
attempt): `id`, `user_id`, `account_id` (null = a new team), `team_name`, `team_description`, `plan_id`, `status` (`open` | `paid` | `cancelled` |
`expired` | `refund_due`), `provider_reference`, `created_account_id`, `created_at`, `closed_at`; at most one open order per person for a team and one per
account. API-229 writes the order and returns the address of the provider's payment page. **An open order creates no account, membership or
subscription.** The signed confirmation of the provider calls `app.complete_plan_order(order)` (definer, `msq_system` only), which does everything in one
transaction under a lock on the order: organization (state `active`), description, owner membership, subscription `active` with the paid period,
places, the owner's place, order `paid`. For a personal account it starts the subscription only. A second confirmation finds the order closed and
changes nothing; an order whose person owns a team by then becomes `refund_due` (EC-262).
- **One team per person:** a partial unique index on `membership (user_id)` for the owner role in organizations, the same way as for the personal account
  (EC-171); API-229 and API-157 answer `409 TEAM_ALREADY_OWNED` first. An organization in state `deleting` counts until it is gone (P). If a person owns
  several organizations when this is released, the migration stops and the owner decides.
- **Staff** never create or approve a team. API-172 and API-207 still work for organizations that exist (deactivate, activate again, give or extend a
  plan by hand); a plan given to an organization is a paid plan.
- **Without online payment** API-229 answers `503 SERVICE_UNAVAILABLE` and the app does not show "Create a team" or "Buy a plan". The provider, prices,
  invoices, renewals, refunds and the endpoint for the confirmations are designed in the change request of online payment (its own ADR and API ids).

**Places.** `account_place`: `id`, `account_id`, `member_plan_id`, `user_id` (null = free), `invitation_id` (null), `token_limit` (null = plan value;
otherwise not above it), `closed_at`; a place has a member, an open invitation or nothing; unique `(account_id, user_id)` among open places. Their
number is the effective `seat_limit`; rows are added or closed (free ones first) when it changes. A deferred trigger keeps "every active member of
an organization has exactly one open place" as a second wall. An invitation takes a free place of the chosen member plan under the existing seat lock;
accepting moves the place to the person; cancelling, expiring, leaving and removal free it in the same transaction.

**Use.** `account_place_usage`: `(place_id, period_start)` primary key, `tokens`, `platform_searches`; keyed by the **place**, so it stays when the person
changes. The calendar month is UTC, as for searches (ADR-041).
- **Searches:** `app.reserve_platform_search()` counts on the caller's place in an organization, on the account otherwise. Add-ons: first the
  member's own, then the place's, then the organization's.
- **Tokens:** checked before each AI call (`tokens >= limit` → `403 TOKEN_LIMIT_REACHED`, agents answer with the limit message) and added after it
  with the numbers of the provider, in the transaction that writes `ai_usage`. A running answer is finished, so the last answer can pass the limit by
  its own size. Calls with a member's own key are not counted (P). The account's own budget (RULE-054) stays and the first limit reached applies.
- **Tasks:** the active-task trigger counts the tasks of the member in an organization. A task of a person without a place never runs.
- Background work of a person (reports, tracking, reminders with AI) counts on that person's place.

**Who sees and changes what.** A member reads the own place only; the owner and admins read all places as numbers (API-230). Only the owner sets a
lower token limit (API-231) and asks for more places or a better member plan; staff make that change (API-207, API-232). All writes go through definer
functions that read the caller's role again; `msq_app` has `select` with a restrictive policy.

**Wave D.** The payment provider's signed confirmation calls the same subscription function, idempotent by the provider's event id (RULE-140); a payment
for a deleted team starts nothing and is listed for staff. Members buying add-ons is designed there (FR-154).

**Options for the limits (P):** one shared pool for the organization was rejected by the owner (one member could use up everything); counting per
person was rejected because changing people would give new limits.

## Consequences

- Positive: one place for the owner to set trials and limits; expiry is exact; invitation spam from unactivated organizations is
  impossible; Wave D adds payments to an existing subscription row.
- Negative / trade-offs: one more check in the guard and the RLS second wall; staff must activate and extend by hand until Wave D.
- CR-021: the owner has no daily work with sign-ups; trials can be misused within the limits of §7 (R-40, SEC-090). Teams cost nothing before they
  pay. Per-place limits need a second counter and one more check before each AI call. Teams and plan changes stay manual work until Wave D.
- Follow-ups: C3 builds plan settings and activation with a trial (API-172, API-204..API-207) and add-ons (API-208, revision 3b); C7 the guard condition and the reminders;
  Wave D connects payments.

## Amendment (CR-023, 2026-12-24, proposed)

Plan settings also have the agents of the plan: `all_agents` or a list in `platform.plan_agent`, with `enabled_agent_limit` as the number, not counting the Coordinator (P). When an account moves to another plan, agents outside the new list or number are switched off and nothing is deleted. Changing a list or number inside a plan switches nothing off (§5 stays) ([ADR-044](ADR-044-agents-per-plan-and-expertise.md) §1, §2).

## Amendment (CR-024, 2026-12-24, proposed)

The Coordinator is part of the plan's list and counts in `enabled_agent_limit` ([ADR-044](ADR-044-agents-per-plan-and-expertise.md), amendment). The trial plan
stays as it is: the default trial plan cannot be switched off or archived (owner, 2026-12-24 21:05 UTC).

## Amendment (CR-026, 2026-12-25, proposed): §9 The team owner divides the plan's limits (RULE-157)

This replaces the member plans of §8. Places, their monthly use and one team per person stay.

- **Plans:** in an organization plan `platform_search_monthly_limit` and `active_task_limit` are the **totals of the team**; an override of the
  account (API-173) replaces the total. `account_type = 'member'`, `member_plan_id` and the member plan of a place are withdrawn. An organization
  plan has no `monthly_token_limit`.
- **Parts:** `account_place` gets `search_part` and `task_part` (`integer`, `null` = equal part, otherwise ≥ 0). One database function works out the
  parts of all open places: the total minus the parts set by hand, divided by the places without one; what does not divide evenly goes to the oldest
  places, one each. Every check and every page uses this function. Parts are calculated and not stored, so a new total or a new place needs no update.
- **Setting a part:** owner only (API-231), in a definer function under the existing seat lock of the account. Parts by hand above the total are
  refused with the number that is left (EC-307).
- **Second wall:** `app.reserve_platform_search()` and the trigger for active tasks check the part of the place **and** the sum of the whole team
  against the total, under a lock per account. So moved parts can never lead to more use than was paid for (EC-309).
- **Smaller total:** when the parts by hand exceed a new total, they are cleared for this limit and the owner is told (EC-310).
- **Tokens:** `account_place.token_limit` stays, set by the team owner only and without an upper limit from the plan.
- **Staff:** API-232 is withdrawn. Staff see places and parts as numbers and change only the totals.
- **Add-ons (with online payment):** a member's own add-on is used after the own part and does not count in the team's total; an add-on of the
  organization raises the total.
- **Agents for chosen members:** API-161 and API-162 as designed in [ADR-029](ADR-029-agent-catalogue.md); default all members.
- **Existing data:** the migration sets the totals of existing organization plans from the member plan times the places, so nobody loses anything.

**Options:** one shared pool without parts (one member could use up everything; rejected on 2026-12-24); fixed parts only (every new place would start
with nothing until the owner acts); **equal parts that the owner can change (chosen by the owner)**.

## Amendment (CR-027, 2026-12-26, proposed): §10 Prices and discounts (RULE-159, RULE-160)

- **Prices:** new table `platform.plan_price` (`plan_id`, `period` `month` | `year`, `amount_minor bigint >= 0`; key: plan and period).
  Only paid plans have rows. Amounts are whole US cents, never decimals in the database or the API.
- **One currency:** US dollars for plans and add-ons, one constant of the app (`PLATFORM_CURRENCY`). `account_addon.price_currency` stays and is always `USD` for new rows.
- **Discounts:** new table `platform.discount` with exactly one of `plan_id` and `account_id`, `percent` 1 to 100, `applies_to` `month` | `year` | `both` (an account:
  always `both`), `starts_on`, `ends_on`, `created_by`, `reason`. At most one for a plan and one for an account that has not ended; a change replaces it and
  the old one stays in the audit log. Days are counted on the clock in Riyadh, the last day included.
- **One place for the price:** `platform.price_now(plan, account, period, moment)` returns the normal price, the percentage that counts, its source
  and last day, and the final price: `round(normal * (100 - percent) / 100)` in minor units. The portal, the customer's page and later the payment page
  read it; no price is computed in the browser and none is accepted from a request.
- **The subscription keeps what was agreed:** `account_subscription` gets `billing_period`, `list_price_minor`, `discount_percent` and
  `price_minor` (all null for trials, the internal plan and rows from before). Given by hand (API-172, API-207): the staff member chooses the period
  and sends the shown price as `expectedPriceMinor`; when it is no longer right the answer is `409 PRICE_CHANGED` with the new one (EC-318). A
  missing price answers `409 PRICE_MISSING` (EC-316). The end date is proposed as one month or one year after the start; SEC-079 stays as it is.
- **API:** API-204..API-206 get `prices` and `discount` (platform owner, reason, audit `plan.change`). New **API-248** `PUT` and `DELETE
  /admin/accounts/{accountId}/discount` (platform owner, reason, audit `discount.change`). API-204 is read by staff only; customers see the offers with
  API-228, together with online payment.
- **Customers see** the period, the price paid and the end date of their own plan in Settings (account owner only, P).
- **Not chosen:** prices in riyals and euros next to dollars (more to type and to keep equal; the owner wants one currency). A payment
  provider may still show the amount in the customer's currency; discount codes now (nobody can enter one before online
  payment; `platform.discount` can get a code later); adding discounts together.
- **Later, with online payment:** the prices at the payment provider are made from this table; renewals, invoices, VAT and refunds are in that change request.

## 11. Amendment CR-030 (2026-12-26): the form of a plan (RULE-163)
- **Code:** `staff_view.save_plan` makes it under the lock it already takes, from `kind`, `account_type` and the highest number there is. `PlanCreate` has no `code`
  any more; a request with one is refused (`400 VALIDATION_FAILED`). The migration gives the existing plans new codes in the order of their creation, except
  `internal`, which the software looks for by its code. Old audit entries keep the old codes.
- **Reason:** `PlanCreate` and `PlanPatch` have no `reason` any more; the audit entries of `plan.create` and `plan.change` have none. API-172, API-207 and API-248
  (a customer's plan and discount) keep it.
- **Discount:** API-205 accepts `discount` since CR-027; the form now sends it.

## 12. Amendment CR-031 (2026-12-26): the public contact address (RULE-162)
- **Setting:** `platform.setting.contact_email` (text, empty by default). API-226 returns `contactEmail`; API-227 changes it (null takes it away), platform owner only,
  audit `setting.change` with before and after. `reason` is needed only when the trial start or the daily summary is changed.
- **Landing page:** reads it through one database function that returns this address and nothing else. When the database does not answer, the page is shown without it.
- **Page:** `/admin/settings/contact`, next to the general settings.
- **Not chosen:** a setting of the host (as in CR-029): the owner wants to change it himself without a new deployment.

# Supabase and production settings checklist (CR-017 slice B5)

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1 | 2026-12-16 | developer (CR-017 slice B5) | First text. Collects every hosted setting the sign-in security work depends on. Docs only: no code, no migration, no deploy |
| 0.2 | 2026-12-19 | main session | Adds §2a, the Cloudflare checks (account, registrar lock, DNS, SSL/TLS) for the owner's domain moaaztech.com, and rows RT-1..RT-3 for Supabase Realtime. Docs only |

**What this is.** The code can only be as safe as the settings around it. These settings live in the Supabase, Vercel and
Resend dashboards, so only the owner can change them. This list replaces rows C-2 and C-4 of
[security-review.md](security-review.md) §7 where they differ, and adds the items from the B1 to B4 reviews
(SEC-019, SEC-029, SEC-041, SEC-044, B-C2, B3-C4, B3b-C3, B3b-C4). Do each row on **staging now** and on **production before
the first production sign-in**. Production stays on hold until the owner starts phase 09; this list starts nothing.
No secret value is ever written here or pasted into chat: names only.

**Status column.** "Done" means the owner said so in chat or the staging notes record it. "Check" means nobody has recorded
it yet; the owner looks at the dashboard and says what it shows.

## 1. Supabase dashboard (staging and production, each on its own project)

| # | Where | Set it to | Why | Staging status (2026-12-16) |
|---|---|---|---|---|
| B5-1 | Integrations → Data API (C-1) | **Enable Data API** off | The app never uses it (SEC-001, SEC-009) | Done: off (owner's screenshot, 2026-12-16) |
| B5-2 | Authentication → Rate Limits (C-2) | Sign-ups and sign-ins **10** per 5 minutes, token verifications **10** per 5 minutes; the others unchanged | Direct calls to Supabase skip the app's lockout (SEC-009, SEC-019) | Done: set to 10 and 10 (owner, 2026-12-16) |
| B5-3 | Authentication → Sign In / Providers (C-3) | Sign-ups **off** (Supabase's public door; the app creates the account itself with the admin key), e-mail provider **on**, magic links and e-mail OTP **on** (the app mints sessions with them), TOTP enrol and verify **on** | ADR-004 | Sign-ups off, e-mail on, OTP on: done (2026-12-16); TOTP: check |
| B5-4 | Authentication → Hooks → Send Email (C-15) | Enabled, HTTPS, URL `<app>/api/v1/webhooks/auth-email`; its secret in Vercel as `SUPABASE_AUTH_HOOK_SECRET` | Supabase can never e-mail a sign-in link or a reset on its own (RULE-089, SEC-019) | Done (2026-12-15) |
| B5-5 | Authentication → Email → **OTP expiration** (SEC-029) | **300 seconds or less** | A leftover one-time value from a failed session mint dies quickly | Done: 300 s (2026-12-15) |
| B5-6 | Authentication → Email → **OTP length** | 6 | Matches the screens | Done (2026-12-15) |
| B5-7 | Authentication → Passwords → **Minimum length** | 8, and **no** character requirements | The app enforces RULE-097 itself; a Supabase character rule would refuse a password the app accepted and answer "not saved" (SEC-019, B3b-C3). This replaces C-4's "at least 12" | Done: 8; no requirement chosen (2026-12-16) |
| B5-8 | Authentication → Passwords → **Leaked password protection** | **Off** | The app runs its own leaked check. If Supabase's check can change its mind after a lost call, a refusal could be read wrongly (SEC-041). This replaces C-4's "on" | Done: off (screenshot and advisor, 2026-12-16; a paid-plan feature) |
| B5-9 | Authentication → Passwords → **Secure password change** and **Require current password** | **Off** | The app saves passwords with the admin update, which ignores them; `PUT /user` callers would break (B3-C4) | Done: both off (2026-12-16) |
| B5-10 | Authentication → Emails → Security (C-16) | **All 7 switches on**: Password changed, Email address changed, Phone number changed, Sign-in method linked, Sign-in method removed, MFA method added, MFA method removed | The app reads these notices through the hook: a password change it did not make, an authenticator added outside the app (SEC-028) and any other account change raise an alert; its own changes raise none (DEV-160) | Owner reported them on, 2026-12-16 (which ones not listed; at least Password changed and MFA method added are required, Email address changed and the two sign-in method ones are advised) |
| B5-11 | Project Settings → API → secret key (`SUPABASE_SECRET_KEY`) | Rotate **only when no password save is pending** (see §4 check) | A rotation during a pending save makes the background check fail until the new key is in Vercel (B3b-C3) | Rule for the owner |
| RT-1 | Project Settings → Realtime Settings → **Allow public access to channels** | **Disabled** (private channels only) | The default is enabled, which lets anyone who holds the public key join and send on any public channel without a policy check. The app already joins with `private: true` (`src/lib/realtime-client.ts`, ADR-017), so turning it off costs nothing and makes the database policies on `realtime.messages` the only door. Supabase docs, checked 2026-12-19 | Staging: **Done** (owner, 2026-12-19; chat streams normally). Production: later |
| RT-2 | Database → Policies → `realtime.messages` | Policies exist for the app's channels and nothing broader (with the setting off and no policy, clients connect and receive nothing) | Each customer sees only their own account's live updates (ADR-017, ADR-022) | Slice C-build check |
| RT-3 | Organization → Billing → Usage, **spend cap** and usage alerts | Production: spend cap **off** once Realtime passes 500 peak connections, with a **usage alert** instead (ADR-035); staging: stays on the free plan | With the cap on, going over the Realtime quota can cut live updates; with it off, costs rise with use, so the alert is the brake | Later, with production |

## 2. Other services

| # | Where | Set it to | Why | Staging status |
|---|---|---|---|---|
| B5-12 | Resend → Domains | The owner's **own domain verified** (SPF, DKIM, DMARC), not `onboarding@resend.dev` | Without e-mail there is no code, no change, no reset (B-C2). The test sender reaches only the owner's own address (ENH-037, Wave F, before production) | Not yet: ENH-037. Domain bought by the owner on 2026-12-19: **moaaztech.com** (parent domain; product hosts such as `squad.moaaztech.com` and `admin.squad.moaaztech.com`). Verify it in Resend before production |
| B5-13 | Resend → Suppressions | The owner's address is **not** listed | A spam mark once suppressed every code (2026-12-15) | Done |
| B5-14 | Vercel → Environment Variables | `SUPABASE_AUTH_HOOK_SECRET` set per environment, different values for staging and production | Environment separation (C-5, C-7) | Staging done; production: later |

## 2a. Cloudflare (domain moaaztech.com: registrar, DNS, SSL/TLS)

Owner action in the Cloudflare dashboard. Production hosts follow ADR-038 (`squad.moaaztech.com` for customers,
`admin.squad.moaaztech.com` for staff). Staging uses a separate domain (SEC-081). Names only, no secrets.

| # | Where | Set it to | Why | Status (2026-12-19) |
|---|---|---|---|---|
| CF-1 | My Profile → Authentication | Two-factor sign-in with an **authenticator app**, a strong unique password, and no other admins on the account | Whoever controls this account controls the domain, the DNS and the certificates | Authenticator app on (owner, 2026-12-19); no other admins: Check |
| CF-2 | Domain Registration → Manage Domains → moaaztech.com → Configuration | **Locked** (button shows "Unlock"), **auto-renew on**, a payment card that does not expire | The lock stops a transfer to another registrar; renewal stops the domain lapsing | Auto-renew done (owner, 2026-12-19). Transfer lock: shown by Cloudflare as locked while the domain is under 60 days old; keep it locked after |
| CF-3 | DNS → Settings | **DNSSEC** enabled and showing active | Stops forged DNS answers for the domain | Not yet confirmed: the owner's screenshot of 2026-12-19 still showed the Enable DNSSEC button; after it is clicked it turns active within 24 h |
| CF-4 | DNS → Records | One record per live host only; **no record that points to a removed Vercel project or service** (dangling record); SPF, DKIM and DMARC records from Resend (B5-12); no wildcard record unless a decision says so | A dangling record lets someone else take over a subdomain (subdomain takeover) | Later, with production |
| CF-5 | DNS → Records, "Proxy status" of each Vercel host | Decide once in slice C1: **DNS only** (grey cloud, Vercel issues and renews the certificate) or **proxied** (orange cloud, then CF-6 applies and Cloudflare is a data processor, SEC-088). Recommended: DNS only | A proxy sees all traffic; DNS only keeps the path simple | Decision in C1 |
| CF-6 | SSL/TLS → Overview (only if proxied) | Encryption mode **Full (strict)**, never "Flexible" or "Off" | "Flexible" leaves the last hop unencrypted | Only if CF-5 = proxied |
| CF-7 | SSL/TLS → Edge Certificates | **Always Use HTTPS** on; **Minimum TLS version 1.2**; **TLS 1.3** on; **HSTS** on only after every host answers over HTTPS, starting with a short max-age, and `includeSubDomains` only after all subdomains (including future products) are confirmed HTTPS | HSTS cannot be undone quickly once browsers have stored it | Later, with production |
| CF-8 | Vercel → project → Domains | Each host shows **valid configuration** and a valid certificate; the apex and `www` redirect decision is written down | Vercel issues the certificate when DNS is correct | Later, with production |

**Check after the settings are in (production hosts):**

1. Open each host in a browser: the padlock shows, no warning.
2. `curl -sI http://squad.moaaztech.com` answers a redirect to `https://`.
3. `curl -sI https://squad.moaaztech.com` shows a `strict-transport-security` header (the app sets it; CF-7 may add it).
4. Run the host through an SSL test (for example SSL Labs, "Test your server"): expect grade A or better, and TLS 1.0 and 1.1 refused.
5. Repeat for `admin.squad.moaaztech.com`. A customer page must not open on the admin host, and the reverse (ADR-038).

## 3. Checks after the settings are in (staging first, then production)

1. Sign in: password, then the e-mailed code. Expect: signed in.
2. Forgot password: the page answers the same whether the address exists or not, and an e-mailed code arrives (the app's code, not a Supabase link).
3. In the Supabase dashboard, "Send password recovery" for the owner's user sends **nothing** (the hook refuses it, API-123; SEC-043).
4. Change password to a value that meets RULE-097: "Password changed", other sessions end, the alert e-mail arrives.
5. A direct call to the Supabase Auth password endpoint with the owner's address and a wrong password fails, and the app's lockout is not involved (so B5-2 is the only brake on it).

## 4. Before rotating the Supabase secret key (B5-11)

Run in the SQL editor of the same project. Zero rows means it is safe to rotate; any row means wait for the save to finish
(24 hours at most) or end it by hand with runbook C-14 step 8.

```sql
select id, purpose, save_deadline from ops.auth_challenge where save_state = 'pending';
```

Rotate, put the new key in Vercel as `SUPABASE_SECRET_KEY`, redeploy, then repeat check 1 of §3.

## 5. Not part of this slice

- Phase 09 production work (separate projects, R2, monitoring, backups, release notes) stays in security-review.md §7 and waits for the owner's start.
- ENH-037 (own domain) is Wave F.

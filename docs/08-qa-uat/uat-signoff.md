# User Acceptance Testing (UAT) and Sign-off: MoaazTech Squad

Status: **UAT executed by the owner on 2026-12-11; no open defects (DEF-032 to DEF-037 closed, DEF-033 not a defect); decision: accepted with conditions (owner, 2026-12-12).** Prepared by the QA agent on 2026-12-11. Only the owner fills in the Result columns and the Decision.

| Field | Value |
|---|---|
| Version / build | Commit `777a85e` deployed to staging |
| Environment | staging: https://moaaztech-squad-staging.vercel.app |
| UAT period | 2026-12-11 to 2026-12-__ (owner decides the end) |
| Tester | Product owner |
| Test accounts | You use your own staging account. Passwords, the authenticator and recovery codes stay in your password manager and are never stored here |

## How to test
- Do one section at a time. You do not have to do everything in one sitting.
- For each step compare what you see with "Expected". Write **Pass** or **Fail** and a short comment.
- For a Fail, add a screenshot and what you typed or clicked. QA turns it into a defect (DEF-###).
- The app is in Arabic. The Expected column describes what to look for; the screen wording is Arabic.
- Anything you create for testing: name it starting with `QA-` so it is easy to find and delete.
- Staging is a test system. The Telegram bot is the test bot ("MoaazTech (Test)") and e-mails are sent from the Resend test address to your own address only. Production services come in phase 09.
- Do **not** try to sign in with a wrong code more than once or twice: five failed sign-ins in 15 minutes lock the account for a while (this is a protection, not a bug).

## Scenarios

### A. Sign-in and security
| # | What you do | Expected | Result | Comments |
|---|---|---|---|---|
| UAT-01 | Open the staging address. Sign in with e-mail and password, then type the 6-digit code from your authenticator | After the 6th digit you are signed in without clicking. The code field is empty when it appears and your browser does not fill a password into it | Pass | |
| UAT-02 | Sign out, sign in again, but type one wrong code once | A clear message, the field is cleared and ready for a new code | Pass | |
| UAT-03 | Open Settings, Security activity | Your sign-ins are listed. You can filter by event and date and sort the columns | Pass | |

### B. Chat with the agents
| # | What you do | Expected | Result | Comments |
|---|---|---|---|---|
| UAT-04 | Start a new chat. Write a question and mention one agent with `@` (for example the Legal agent) | The mention list appears, the agent answers word by word, the answer is in Arabic | Pass | |
| UAT-05 | Ask a question that needs the web (for example a recent regulation) | The answer shows its sources and says when it is not sure | Pass | |
| UAT-06 | Mention two agents in one message | Both answer; the replies are clearly labelled by agent | Pass | |
| UAT-07 | Pin a chat, rename it, move one to the Trash and undo | Pin stays at the top, rename shows, undo restores | Pass | |
| UAT-08 | Rate an answer | One click is enough | Pass | |

### C. Knowledge
| # | What you do | Expected | Result | Comments |
|---|---|---|---|---|
| UAT-09 | Upload a small document named `QA-notes.md` (or a PDF) | It shows as ready; suggested knowledge items appear for you to accept or reject | Pass | |
| UAT-10 | Upload a file with the same name again | You are asked to Replace or Cancel. Cancel changes nothing | Pass (retest, 2026-12-12) | First run failed ([DEF-032](https://github.com/Moaaz1996/MoaazTech_Squad/issues/66): no Replace/Cancel question); fixed and retested by the owner. Same content under a different name also shows the right message ([DEF-037](https://github.com/Moaaz1996/MoaazTech_Squad/issues/75), closed) |
| UAT-11 | Ask an agent a question the document answers | The answer uses it and says where it came from | Pass (retest 2026-12-11) | First run was in a chat with the file attached (the attachment is used first by design, CR-009). Retest in a new chat without attachments passed. [DEF-033](https://github.com/Moaaz1996/MoaazTech_Squad/issues/67) closed as not a defect |
| UAT-12 | Delete `QA-notes.md`, open the Trash, restore it | It comes back with its knowledge | Pass | |

### D. Voice
| # | What you do | Expected | Result | Comments |
|---|---|---|---|---|
| UAT-13 | Press the microphone, say a sentence in Gulf/Saudi Arabic, stop | The text appears in the message box and is right enough to send | Pass | when i try to speak again it appear what i talked with but also still the previous text in the chat even i already sent it. QA: see [DEF-035](https://github.com/Moaaz1996/MoaazTech_Squad/issues/69) |
| UAT-14 | Record with a spoken number or name | Check it; note any wrong words in Comments | pass | |

### E. Telegram (test bot)
| # | What you do | Expected | Result | Comments |
|---|---|---|---|---|
| UAT-15 | In Telegram open "MoaazTech (Test)" (already linked to you) and ask a question | The answer arrives in Telegram, in Arabic | Pass | when i ask in arabic he replies in arabic and if asked in english then he replies in english |
| UAT-16 | Ask for a reminder from Telegram | It is confirmed and appears in the app | pass | |
| UAT-17 | A message to the bot from an unlinked account | **Not run by you.** There is no second Telegram account; QA covers this with automated tests | n/a | |

### F. Reminders and e-mail
| # | What you do | Expected | Result | Comments |
|---|---|---|---|---|
| UAT-18 | Write "QA-test reminder in 3 minutes" (also try the Arabic «بعد ٣ دقائق») | A card shows the right time; nothing is saved until you confirm | pass | |
| UAT-19 | Confirm it and wait | The reminder arrives in the app, in Telegram if ticked, and by e-mail if ticked in Settings, Notifications, within a minute of the time | pass | |

### G. Export and data
| # | What you do | Expected | Result | Comments |
|---|---|---|---|---|
| UAT-20 | Settings, Privacy: ask for an export of your data and download it | You get a file that opens and holds your chats, knowledge and settings | Pass | |
| UAT-21 | Open the list of services that receive your data (Settings) | It names the AI provider, web search, e-mail, Telegram and file storage and what each receives | Pass | |
| UAT-22 | Delete-everything and Trash purge | **Do not run these unless you want to.** QA does not run them on your real data | n/a | |

### H. Arabic and mobile
| # | What you do | Expected | Result | Comments |
|---|---|---|---|---|
| UAT-23 | Walk through chat, knowledge, settings, usage in Arabic; then switch to English | Everything reads right to left in Arabic, nothing is cut off or untranslated; English works the same | Pass | |
| UAT-24 | Open staging on your phone (portrait). Do chat, a menu, a settings page | Layout fits the screen, buttons are easy to tap, no sideways scrolling | Pass | will do some enhancements |
| UAT-25 | Switch Light and Dark theme | Both are readable | Pass | will do some enhancements |
| UAT-26 | Usage page: sort a table, filter, look at the spending chart | Numbers and chart match what you did | Pass | |

## Items you run for the CR-013 test cases (TC-274 to TC-289)
Most CR-013 cases are run by QA or CI. These need you:

| # | TC | What you do | Expected | When | Result | Comments |
|---|---|---|---|---|---|---|
| UAT-27 | TC-280 | With QA: for each AI connection, open its data-use link in Settings and check the no-training setting | Every provider has no-training on, or QA records that it cannot be set | Now | Pass | Owner marked Pass; QA read staging: only Groq (chat + speech) is connected. The app has no no-training switch; the answer comes from Groq terms in platform-terms-check.md (TC-288). Owner confirmed the TC-288 list on 2026-12-11 (no conflict raised), so UAT-27 passes |
| UAT-28 | TC-282 | Dictate the 5 Arabic samples (Gulf/Saudi dialect) with the dictation language set to Arabic; compare with what you said | At least 90% word accuracy over the 5 samples (NFR-018, TC-282) | Pass (round 1, 2026-12-11) | Round 0: 65%. Round 1 (PR #77): 4 of 5 samples accepted; the one miss had 1 wrong word of 6 (قصص heard as قاس); the other four had no errors reported by the owner. Word accuracy is at least 96.7% even if every sample were as short as the miss. DEF-036 closed |
| UAT-29 | TC-287 | Set up from a fresh account (or after Delete everything) with a stopwatch: sign in, connect AI, language, link one channel. Nobody helps | Done in 15 minutes or less; rating an answer takes one click. **Only if you are willing to reset your staging account; otherwise mark n/a and we use the automated test** | Optional | n/a: measured on the first real setup (owner decision 2026-12-11, staging not reset) | |
| UAT-30 | TC-288 | Read QA's list of platform terms checks and confirm | You agree there is no conflict, or raise it | Before release | Pass | Owner ticked the confirm box in platform-terms-check.md and confirmed in chat on 2026-12-11 |
| UAT-31 | TC-274 | Read the uptime report for the first full month | At least 99.0% (NFR-003, leaving out announced maintenance) | **Phase 09**, after release | | |
| UAT-32 | TC-283 | Add up the month's bills (hosting, database, storage, e-mail, search, domain) | At or under the cap in NFR-011 | **Phase 09**, after one month | | |
| UAT-33 | TC-285 | Take part in the backup and restore drill | Restore works within the stated time | **Phase 09** | | |

QA also needs from you (not a test): the real samples (10 voice, scanned PDF, big spreadsheet, right-to-left PDF, long meeting recording), through a route we agree on. They are never put in the repository.

## Issues raised during UAT
| # | Description | Severity | DEF link | Resolution |
|---|---|---|---|---|
| UAT-10 | Same file name uploaded again: no Replace or Cancel question, only the toast "Adding to knowledge" | Medium | [DEF-032](https://github.com/Moaaz1996/MoaazTech_Squad/issues/66) | Closed (retest passed 2026-12-12) |
| UAT-11 | Agent answer did not use or cite the uploaded document | n/a | [DEF-033](https://github.com/Moaaz1996/MoaazTech_Squad/issues/67) | Closed 2026-12-11: not a defect (retest passed) |
| UAT-13 | After dictating and sending, the next dictation shows the old sent text again | Medium | [DEF-035](https://github.com/Moaaz1996/MoaazTech_Squad/issues/69) | Closed (owner retest: works, 2026-12-11) |
| UAT-04 (seen in use) | Mention list clipped at the top, Arabic names with English alias in wrong order, odd text after picking | Medium | [DEF-034](https://github.com/Moaaz1996/MoaazTech_Squad/issues/68) | Closed (owner retest: works, 2026-12-11) |
| UAT-24, UAT-25 | Passed; owner will do some enhancements (phone layout, light/dark theme). Not defects | n/a | none | Enhancement candidates ENH-010, ENH-011 in the v2 backlog, details to come from the owner |

## Known issues accepted for go-live
| DEF / SEC | Description | Workaround | Fix target |
|---|---|---|---|
| TD-020 | Gemini provider has no recorded test sample (not used on staging). Owner accepted 2026-12-11 | None needed | Later, if Gemini is used |
| TD-065 | Supabase Storage adapter not seen on the real service (staging uses R2). Owner accepted 2026-12-11 | None needed | Later, if used |

## Decision
Filled in by the owner only.

- [ ] **Accepted**: ready for production
- [x] **Accepted with conditions**: conditions: (C-1) run the full CI on `main` by hand and wait for green before any production deploy; (C-2) test the scanned PDF, big spreadsheet, right-to-left PDF and long meeting recording with the owner, results recorded before production; (C-3) re-run the English voice samples and TC-302, and measure UAT-29 on the first real setup; (C-4) performance, uptime, cost and restore drill are measured in phase 09; (C-5) multi-user, sign-up and optional MFA are a separate change request
- [ ] **Rejected**: reasons: ...

| Name | Role | Date | Signature / GitHub approval |
|---|---|---|---|
| Moaaz (owner) | Product owner | 2026-12-12 | Decision given in chat; approval is final on merging this PR |

# Optional tools: add only when a product needs them

Nothing here is installed by default. Every installed tool costs tokens in each session, and may need an account, a key or
access to real money or customers. The need must come from an approved requirement.

| Need in the product | Tools to consider | Decide in phase | Watch out for |
|---|---|---|---|
| Taking payments | Stripe's official skills / connector | 04 (ADR) | Check that Stripe supports the owner's country first. Test mode only until release. |
| Sending email | Resend | 04 (ADR) | Needs a verified domain. Compare with email already included in the hosting or auth provider. |
| Connecting business apps, scheduled workflows | n8n, Activepieces, Composio | 04 (ADR) | One more system to host, secure and pay for. Prefer a small job in our own code for one or two simple automations. |
| A striking landing page or hero section | [21st.dev](https://21st.dev) components (React), [Motion](https://motion.dev) for animation | 04 (design system) | Check each component's licence, read copied code and prompts before use, and restyle to the approved design system. |
| AI features (chat with documents, voice, assistants) | Examples in [awesome-llm-apps](https://github.com/Shubhamsaboo/awesome-llm-apps) | 04 (ADR) | Starting points, not finished code: reused parts go through phases 05–08 and keep their Apache-2.0 notices. Most need a paid AI key; estimate the cost per user. |
| Reading many web pages, or sites normal search cannot read | Firecrawl, Exa | 02 | Usually needs a paid key. Try the built-in web search and `deep-research` first. |
| What people say right now on Reddit, Hacker News and others | Last30Days plugin | 02 | Runs on the owner's computer. Say no to browser-cookie access. |
| Being found on Google and in AI answers | SEO skills, Search Console connector | After 09 | Basic SEO (titles, sitemap, speed) is part of phases 05 and 08 and needs no tool. |
| Running ads | Meta Ads / Google Ads connectors | After 09 | Can spend real money. Read-only access first; the owner approves every spend. |
| Marketing copy, social posts | Marketing or social skills, Postiz | After 09 | The owner approves every post before it is published. |

## Rules for adding any third-party tool, skill or plugin
1. The agent proposes it: what it does, why the built-in option is not enough, cost, what it can access. **The owner approves.**
2. Use the official repository only. Many popular skills have unofficial copies.
3. Read its instructions, scripts and hooks before installing. Look for network calls, downloads, telemetry and access to
   cookies or keys.
4. Install it in the product that needs it, not in the factory, and fix the version or commit.
5. Keys go in GitHub Secrets or the hosting provider's settings, never in the repo or chat.

# n8n contract — Buyer Bot and Supplier Bot

Written per the BRD's instruction: read both workflows and record what they
actually do, rather than inferring it from the BRD. This is the first task,
done before any `AgentAdapter` code.

## Headline finding — read this before anything else

**Neither workflow matches the request/response shape the BRD's
`N8nAgentAdapter` assumes.** The BRD says: *"N8nAgentAdapter posts to the
workflow's webhook, awaits the response, and validates it against that
agent's JSON schema."* Both workflows are Telegram bots — they are
triggered by Telegram's own webhook call, they do not return their answer
in an HTTP response body, and they do not implement the six BRD agents as
separate callable units. Concretely:

1. **Trigger shape.** Both use `n8n-nodes-base.telegramTrigger`, not a
   generic Webhook node. The caller is Telegram's servers, posting
   Telegram's own `Update` JSON (a `message` object with `text`,
   `chat.id`, `from`, …) — never a payload our app designs or controls.
2. **No synchronous output.** n8n acknowledges Telegram's POST with a bare
   200 and sends the actual reply as a *separate, outbound* call to
   Telegram's `sendMessage` API (the `Send To Telegram` node). There is no
   response body an `AgentAdapter.call()` could read `{ output, runId }`
   from. Calling either workflow's webhook URL directly would require
   impersonating a Telegram `Update`, and the real answer would arrive on
   Telegram, not in the HTTP response.
3. **One monolithic agent each, not six.** The BRD names six components
   (RequirementAgent, MatchAgent, NormaliseAgent, NegotiationAgent,
   QuoteComposerAgent, AutonomyAgent). Each workflow has exactly **one**
   top-level `@n8n/n8n-nodes-langchain.agent` node ("Sourcing Copilot" /
   "Quote Response Copilot") that internally calls named *sub-agent tool
   nodes* conversationally. These sub-agents are prompt-level personas
   inside one agent loop, not separately invocable workflow branches with
   their own JSON-schema contract.
4. **Supplier pool is the open web, not the seeded catalogue.** The
   buyer-side agent's `discovery_agent` tool does a live `web_search` for
   real companies. The BRD's `MatchAgent` is specified to filter
   deterministically against a **seeded 40-supplier Postgres table** and
   never return a supplier outside that pool. These are two different
   data sources; the existing workflow cannot be pointed at the seed data
   without being substantially rewritten.
5. **No `AutonomyAgent` exists at all.** The Supplier Bot has a human
   typing every answer; there is no dial, no non-price automated actions,
   and no server-side rejection of `QUOTE_SEND`/`ORDER_ACCEPT` (there is
   nothing automated to reject in n8n — the human supplier decides
   everything by typing).
6. **No structured JSON schema enforcement.** Both agents' outputs are
   free-text chat messages (HTML-escaped for Telegram), not
   function-call/tool-call structured output validated against a schema.

None of this is a defect in the workflows — they were built, correctly,
as a conversational demo of agentic sourcing for the capstone pitch. It
means they are **not** a drop-in satisfying the BRD's adapter contract as
written.

## Recommendation

Set `AGENT_RUNTIME=inprocess` as the default for this build. Build the six
named agents fresh, in-process, against the BRD's real schema
(`SpecTemplate`, seeded `SupplierProfile` rows, `RfqInvite`-sealed reads),
honouring the BRD's own framing: *"the n8n workflow stays as the
programme's no-code illustration of the same logic."* Keep
`N8nAgentAdapter` in the codebase as a documented, partial, opt-in runtime
(see "What would and wouldn't work" below) rather than the default path —
flip `AGENT_RUNTIME=n8n` only for a live demo of the multi-agent chain
itself, not for grading the app's actual sealed-thread behaviour.

---

## Workflow 1 — Buyer Bot ("CAP_G02 v5 — Telegram + dual-channel send")

- **n8n workflow id:** `0Dz9vx1ZdK5xo3PK`
- **Status:** Active, published, live webhook registered with Telegram
- **Trigger node:** `Telegram Trigger` (`n8n-nodes-base.telegramTrigger`,
  typeVersion 1.1), webhook id `84ac3978-e788-4af9-a58b-b29a8b14e782`
- **Credential:** n8n credential "Telegram account (BuyerBot v2)"
  (id `1VFtIm99rvoJaJrY`) — the bot token lives only inside n8n's
  encrypted credential store; the app must never hold it directly if it
  calls through n8n
- **Request body n8n expects:** Telegram's `Update` object. The only
  fields actually read downstream: `message.text` → `buyer_message`,
  `message.chat.id` → `chat_id`, `message.from.first_name` (used in the
  new supplier-forwarding step)
- **Output / "response shape":** none, synchronously. The final node,
  `Send To Telegram` (`n8n-nodes-base.telegram`), POSTs the agent's
  `output` field to Telegram's `sendMessage` endpoint using the same
  credential. Side-channel sends on approval (same turn, not returned to
  any caller either): `send_enquiry` (email via SMTP credential
  `PM9Ti92ekDrvrtkJ`), `send_whatsapp_enquiry` (WhatsApp Cloud API,
  credential `200VfcntyIMUrL3Z` — **currently blocked**, see note below),
  `forward_enquiry_to_supplier_bot` (Telegram `sendMessage` into the
  Supplier Bot's own chat, using the Supplier Bot's credential
  `OBbeWornygL5mAW0`, chat id `9126364585`)
- **Orchestrating agent node:** `Sourcing Copilot`
  (`@n8n/n8n-nodes-langchain.agent`, typeVersion 2.1), model `gpt-4.1` via
  `Orchestrator Model`, memory via `Conversation Memory`
  (`sessionKey={{ $json.chat_id }}`)
- **Sub-agent tools called internally (not separately invocable):**
  `requirement_agent`, `discovery_agent` (+ `web_search`, `fetch_page`),
  `ranking_agent`, `negotiation_agent`, `comparison_agent`
- **BRD agent mapping, as it actually stands today:**

  | BRD agent | Counterpart found | Gap |
  |---|---|---|
  | RequirementAgent | `requirement_agent` tool | Parses free text to a spec, but not the BRD's exact `SpecTemplate` field set, and doesn't persist a `{value, assumed}` card |
  | MatchAgent | `discovery_agent` + `ranking_agent` | Searches the **live web**, not the seeded 40-supplier table; cannot be constrained to "never return a supplier outside the pool" without a rewrite |
  | NormaliseAgent | `comparison_agent` | Free-text quote comparison; does not compute the BRD's landed-cost formula in code |
  | NegotiationAgent | `negotiation_agent` | Closest match conceptually — drafts outreach, holds for approval already (matches `approvedByUserId null` pattern) |
  | QuoteComposerAgent | *(Supplier Bot, see below)* | — |
  | AutonomyAgent | **none** | Not built; no dial exists in n8n |

- **Known live issue:** `send_whatsapp_enquiry` currently fails — the
  underlying Meta WhatsApp Business test account is locked (error 131031,
  "Business Account locked"), confirmed via Meta's own console, not just
  our calls. Treat WhatsApp as non-functional until that's resolved
  outside n8n; don't let `AgentAdapter` block on it.

## Workflow 2 — Supplier Bot ("CAP_G02 — Supplier Bot (Quote Response Copilot)")

- **n8n workflow id:** `YF3tZU5XuFrP2LIv`
- **Status:** Active, published, live webhook registered with Telegram
- **Trigger node:** `Telegram Trigger`, webhook id
  `ea174d32-d885-4e42-9e38-bb0977050353`
- **Credential:** n8n credential "Telegram account (SupplierBot CAP_G02)"
  (id `OBbeWornygL5mAW0`), bot `@suppliercopilot_cap_g02_bot`
- **Request body n8n expects:** Telegram `Update` object, same shape as
  above; `message.text` → `supplier_message`, `message.chat.id` →
  `chat_id`
- **Output / "response shape":** none, synchronously. `Send To Telegram`
  sends the drafted reply back into the *same* Telegram chat the supplier
  is typing in. On explicit approval only, `send_quote_to_buyer`
  (Telegram `sendMessage`, using the **Buyer Bot's** credential
  `1VFtIm99rvoJaJrY`) delivers the structured quote into the project's
  buyer-side test chat (hardcoded `chatId: "9126364585"`)
- **Orchestrating agent node:** `Quote Response Copilot`
  (`@n8n/n8n-nodes-langchain.agent`, typeVersion 2.1), model `gpt-4.1`,
  memory keyed on `chat_id`
- **BRD agent mapping:**

  | BRD agent | Counterpart found | Gap |
  |---|---|---|
  | QuoteComposerAgent | `Quote Response Copilot` itself | Asks the human supplier for each field one at a time rather than pre-filling from `SupplierProfile`/quote history; never invents a value (matches the BRD's spirit even if the mechanism differs) |
  | AutonomyAgent | **none** | No dial, no non-price automated actions — every reply is a live human typing |

- **Cross-bot routing today:** hardcoded to one Telegram chat id
  (`9126364585`) on both ends, because the same person is testing both
  bots in this capstone phase. **This will not generalise**: the real app
  needs the actual supplier's and buyer's chat ids looked up per
  `RfqInvite`/`Order`, not a constant. Flagging so this isn't copied
  into production code as-is.

## Auth / headers

Neither workflow's webhook expects or checks a shared-secret header from
the caller — Telegram is the only caller today, and n8n trusts whatever
hits that URL. If `N8nAgentAdapter` is ever pointed at these webhooks
directly (bypassing Telegram), **add a shared-secret header check in n8n
first**; today there is none, which is fine only because the URL is
unguessable and not linked anywhere public.

## What would actually need to change for `N8nAgentAdapter` to work as the BRD specifies

To satisfy "posts to the workflow's webhook, awaits the response, and
validates it against that agent's JSON schema" for real, each of the six
agents would need its own `n8n-nodes-base.webhook` (not Telegram) trigger,
taking a defined JSON body (spec card, shortlist, quote, etc.), calling
the relevant sub-agent logic, and returning structured JSON via a
"Respond to Webhook" node — six small request/response workflows instead
of two large conversational ones. That's a real build task, not a config
change, and it's not started. Until it is, `InProcessAgentAdapter` is the
only path that can honour the BRD's invariants (seeded catalogue,
JSON-schema validation, no model-decided price or supplier selection).

## Update: AgentAdapter built (src/lib/adapters/agent/)

Both runtimes from the BRD's table now exist as code, selected by
`AGENT_RUNTIME` (default `inprocess`):

- **`InProcessAgentAdapter`** calls `LlmAdapter` directly through a
  registry of per-agent handlers (`AgentRegistry`), and writes one
  `AgentRun` row per call. The registry starts empty — each handler
  (`RequirementAgent`, `MatchAgent`, `NormaliseAgent`, `NegotiationAgent`,
  `QuoteComposerAgent`) is registered as that agent is built. Calling an
  unregistered name fails loudly rather than returning nothing, so "not
  built yet" is never mistaken for "ran, no output." (`AutonomyAgent` is
  also named "Agent" by the BRD but is a pure dial lookup with no model
  call — it is its own deterministic service, src/lib/services/autonomy/,
  and never goes through AgentAdapter.)
- **`N8nAgentAdapter`** implements the same interface but, given the
  findings above, cannot honestly fulfil it for any of the five agents —
  so every call throws a clear error citing this document, rather than
  faking a result. It makes `AGENT_RUNTIME=n8n` a selectable, non-crashing
  configuration for demoing the existing bots alongside the app; it is
  not a path the app can depend on for real agent calls.

A `User.telegramChatId` field now exists on the schema, for a
not-yet-built follow-on: the one thing that genuinely IS possible with
the existing bots is a one-way push into a user's existing chat via the
Telegram Bot API (same mechanism the bots already use to reply). That is
a notification channel, not an agent call — it belongs on
`NotificationAdapter`, not `AgentAdapter`, and isn't wired up yet.

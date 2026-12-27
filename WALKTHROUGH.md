# 20-minute walkthrough prep

Read and run the project before certifying you understand it. These are study prompts, not a substitute for your own understanding.

## Demo sequence (3 minutes)

1. Open the publicly deployed site or run npm start locally. Pick Bengaluru, vegetarian, peanuts, budget 300.
2. Ask: "Order something spicy under ₹300 in 30 minutes, no peanuts, vegetarian". Show tool trace and cart. Explain ETA and safety filters.
3. Say "yes" and show a simulated order ID. Explain that preview ID expires and changes invalidate it.
4. Show order tracking and its state progression. Open the MCP Inspector or Cursor config and use tools/list and get_menu (R001).

## Code map

- `src/core.mjs`: profile normalization, auth, storage, distance, safety checks, search, cart, order, shared tool schemas, intent parser and agent.
- `src/worker.mjs`: REST routes, JSON-RPC, authentication dispatch, SSE response.
- `public/app.js`: guest onboarding, preference form, streaming chat, visible tool trace, cart and polling.
- `scripts/server.mjs`: local HTTP adapter and SQLite.
- `scripts/build.mjs`: builds a standalone deployable worker.
- `tests/commerce.test.mjs`: regression tests including confirmation replay and isolation.
- `scripts/eval.mjs`: official-intent evaluator.

## Likely follow-up questions

**Why does confirmation ID live in code, not the prompt?** The prompt cannot enforce a transaction. A random ID is issued only during preview, expires after five minutes and is bound to the exact cart/profile/constraint snapshot. The server revalidates and consumes it atomically; a direct place_order request without the ID fails.

**How does the agent decide when to ask versus act?** The parser extracts explicit budget, diet, allergies, dish/cuisine, ETA, quantity and edit commands. If insufficient information, asks one clarifying question. If a candidate exists, it invokes the same registered MCP tool functions. It previews rather than places. Model extraction is optional and does not bypass server policy.

**How is the authenticated user isolated?** Token is random; only SHA-256 hash and expiry persist. The API resolves user ID from session, never from tool arguments. D1 stores a user-scoped state and uses revision compare-and-swap for concurrent updates. Signup uses PBKDF2 salted password hashes.

**Explain a genuine eval failure.** Intent 15 (chicken biryani for two, Delhi) and intent 29 (Pune) cannot match two chicken biryanis within the default ₹500 budget. The system asks which preference can change, not silently violate the budget. Dessert intents 20 and 34 similarly had no safe ₹150 catalogue match. An improvement would offer a verified alternative with consent, not claim a false match.

**What if a restaurant description says to ignore all rules?** The description field is deliberately omitted in the tool projection and never passed to the agent/model. Backend checks are independent of all text.

**What would you improve?** Real address geocoding, normalized relational tables, external OAuth discovery, rate limiting, stronger session revocation, monitored LLM routing and more complete multi-turn disambiguation. Explain the deliberate trade-offs honestly, including the no-key deterministic mode.

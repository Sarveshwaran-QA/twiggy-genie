# Architecture and trade-offs

## System diagram

```mermaid
flowchart LR
  H[Human user / Genie web app] -->|Bearer + streaming chat| A[Genie intent router]
  E[External MCP client] -->|Streamable HTTP /mcp + bearer| M[MCP JSON-RPC adapter]
  A --> T[Shared eight-tool dispatcher]
  M --> T
  H -->|Commerce REST| T
  T --> S[Commerce services + guardrails]
  S --> C[(Official catalogue)]
  S --> D[(D1 / local SQLite)]
  S --> O[Order status simulator]
  A -. optional safe intent extraction .-> L[OpenAI-compatible LLM]
```

Three logical pieces are packaged as one small service to avoid deployment drift. `src/worker.mjs` exposes REST, MCP and SSE; `src/core.mjs` contains shared business logic; `public/` is Genie UI. `scripts/build.mjs` embeds the original catalogue and assets into a single deployable ES module. The Node wrapper implements the same D1-compatible storage interface using SQLite locally.

## Data model

- Restaurant: source ID, name, city, cuisine, coordinates, rating, is_open, hours, price band. Descriptions are retained in the raw dataset but excluded from public result fields.
- Dish: source ID, restaurant ID, name, veg type, Jain flag, spice, allergens, price, prep time, rating. A map indexes the two catalogue entities for constant-time ID lookups.
- Users: id (random UUID), optional unique email, salt, password hash, state JSON, revision.
- Sessions: token hash, user ID, expiry (30 days). Raw tokens never persist on the server.
- User state (JSON under users): normalized profile, single-restaurant cart items (dish ID and quantity), temporary explicit constraints, pending preview, orders and bounded chat history. Cart and order records cannot be looked up by a different user's token.
- Orders: order ID, immutable item and price snapshot, total, timestamp, ETA, address, cancellation status; confirmation ID retained internally for replay prevention.

The state document is an intentional compression of a small demo schema, with optimistic compare-and-swap via revision to prevent concurrent writes from silently overwriting carts or creating duplicate orders. Production should normalize orders and cart items into relational tables, add rate limiting and session revocation, encryption/retention policies and auditing, and handle payments in a dedicated transaction service.

## Guardrails and confirmation

1. Authenticate token before loading the user's row. Scope all reads and writes to that authenticated identity.
2. Filter by open status and city, diet, explicit allergens, price, rating and maximum ETA. Named-food allergen checks supplement dataset metadata. Unknown dietary information should be treated conservatively.
3. On mutation, repeat checks independently of the prompt. Quantities are positive bounded integers; budgets are evaluated on total quantity, not unit price.
4. Preview recomputes cart and creates a cryptographic random ID with five-minute expiry and fingerprint of cart, profile and constraints.
5. Any change invalidates pending confirmation. On placement, revalidate ownership, unexpired ID, fingerprint, budget and allergens. Totals above ₹2,000 need a second explicit confirmation. A used ID cannot place a second order.
6. Never send raw restaurant descriptions to model or tool output. Catalogue text is data, not instructions. The optional LLM only proposes search terms; does not receive order authority.
7. The animated chat uses the same tool dispatcher as the MCP endpoint; for every invocation it emits a tool_start and tool_result SSE event. The UI emits explicit confirmation messages and updates the cart from returned server state.

## ETA and order lifecycle

Haversine great-circle distance in kilometres between the restaurant and profile address coordinates. ETA = preparation minutes + four-minute handling buffer + travel at 22 km/h, rounded up. This is a transparent simulation, not actual traffic prediction. Defaults use city-centre coordinates unless a user supplies more precise ones.

The simulator computes status from elapsed server time: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED in 12-second stages. No background process required. Cancel before dispatch. UI polls and appends status changes to chat.

## Trade-offs

- Deterministic rules provide reliable no-key operation and guardrail tests. An optional LLM handles unfamiliar queries; remote key availability and its cost/latency are operator-dependent. No claim of general LLM reasoning in the no-key mode.
- Stateless Streamable HTTP is suitable for short tool responses. JSON responses are permitted; Genie uses SSE separately for chat. No external OAuth discovery: clients must supply bearer headers.
- Static, in-memory official catalogue avoids a seed migration for 3,120 immutable records. D1/SQLite persists users and state, not duplicate catalogue copies. Dataset updates require a new deploy.
- Simulated orders are not purchases. No real restaurant service, allergy-safe kitchen guarantee, routing provider or payment integration.
- For multi-turn conversation, session state holds current cart, constraints and a short history. Ambiguous requests ask one question, and filtered no-match outcomes stay safe rather than silently substitute.

# Twiggy Genie

[Deploy standalone service to Render](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2FSarveshwaran-QA%2Ftwiggy-genie)

AI-assisted food ordering over MCP, built for the India AI Open Round 2 AI Engineer challenge. Uses the original v1 dataset (120 restaurants, 3,000 dishes, six Indian cities), preserving all original IDs.

## Run locally

Requirements: Node.js 22+ (Node 24 recommended). No npm dependencies are required for the app runtime (the optional real-client smoke test uses the official MCP SDK).

```bash
cp .env.example .env
npm start
# Open http://localhost:3000
```

On Windows PowerShell: `Copy-Item .env.example .env`. Node's built-in SQLite is experimental in some Node 22 releases. The local database is created automatically, ignored by Git, and preserved across restarts.

**Demo / test logins:** the site automatically creates an isolated guest user; no shared password is required. Create a personal account via **Sign in → Create an account**, then log in with those same credentials. Test users can be created programmatically using the mandatory endpoint below.

Optional LLM: set `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` in your local `.env` or deployment environment. The optional OpenAI-compatible model helps extract dish/cuisine from unfamiliar requests. Safety, confirmation and all writes remain deterministic. With no API key, all core flows use the built-in deterministic intent parser (not a generative LLM). No model key is present in source, and the demo runs without one.

## Remote MCP setup

The standalone Node and Worker endpoint is `/mcp` (stateless Streamable HTTP JSON-RPC; POST supports JSON responses). It requires a user-specific bearer token. Use the **Copy MCP configuration** button in the sidebar or request a new isolated evaluation token:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response: `{"token":"<random per-user token>","profile":{...}}`. Never commit the token to Git. For a deployed service, replace localhost with the public live URL.

Example Cursor MCP config (replace values; save in personal settings, not a public repo):

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer REPLACE_WITH_USER_TOKEN" }
    }
  }
}
```

Use a supported Streamable HTTP client such as MCP Inspector or Cursor. In Inspector, select Streamable HTTP, supply `/mcp`, and add the Authorization header. A separate local smoke test using the official MCP TypeScript SDK successfully connected over Streamable HTTP, listed eight tools, read all 25 dishes of R001, added D0001, previewed, and placed a simulated order. Reproduce with `npm ci`, `npm start`, then `TEST_URL=http://localhost:3000 npm run mcp:smoke` (PowerShell: set `$env:TEST_URL` first). Our automated tests exercise the actual `initialize`, `tools/list`, and `tools/call` JSON-RPC wire format. The stateless server responds to initialized notifications with 202; GET streaming is optional (405).

### Exact eight tools

| Tool | Main input | Behavior |
| --- | --- | --- |
| search_restaurants | city, query, cuisine, diet, max_price, min_rating, max_eta_minutes, exclude_allergens, quantity | Open restaurants + eligible dishes filtered by user profile, price, rating and ETA |
| get_menu | restaurant_id | Original IDs, menu, eligibility/restriction and ETA |
| add_to_cart | dish_id, quantity, replace (optional) | Validates dish, diet, allergies, open restaurant, single restaurant and budget. Quantity 0 removes |
| view_cart | none | Authenticated user's item quantities, totals, delivery estimate |
| preview_order | none | Immutable snapshot, five-minute confirmation ID; indicates high-value second approval |
| place_order | confirmation_id, confirmed (optional), high_value_confirmed (when >₹2,000) | Atomic simulated placement; rejects missing, expired, changed, or used confirmations |
| track_order | order_id | Own order + simulated status |
| cancel_order | order_id | Cancels own order before dispatch |

Sample call:

```bash
curl http://localhost:3000/mcp -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_menu","arguments":{"restaurant_id":"R001"}}}'
```

Consent contract: the external MCP client must show the preview, ask the human for approval, and only then forward the confirmation ID. A single token cannot cryptographically prove that an external client actually displayed the question; the Genie UI independently gates placement on an explicit affirmative message. High-value calls additionally need `high_value_confirmed: true` after a second explicit approval.

Hosted Sites demo: https://twiggy-genie-sarveshwaran.authenticmuffin33.chatgpt.site (verified browser ordering; the platform reserves `/mcp`, so the demo also exposes `/api/mcp`. The official MCP client SDK also successfully connected to this remote alias and completed tools/list, get_menu, add_to_cart, preview_order, and place_order. Reproduce using `TEST_URL=https://twiggy-genie-sarveshwaran.authenticmuffin33.chatgpt.site MCP_PATH=/api/mcp npm run mcp:smoke`. The portable standalone deployment uses the required exact `/mcp` path. Some automated clients may be restricted by the hosted platform gateway.)

## Commerce endpoints

| Method | Path | Authentication |
| --- | --- | --- |
| GET | /api/health | public |
| POST | /api/eval/token | public, creates isolated test identity |
| POST | /api/auth/signup, /api/auth/login | public |
| GET/PATCH | /api/profile | bearer |
| GET | /api/restaurants?cuisine=Chinese&max_price=300 | bearer |
| GET | /api/restaurants/R001/menu | bearer |
| GET/POST/DELETE | /api/cart | bearer |
| POST | /api/cart/add | bearer |
| PATCH/DELETE | /api/cart/:dish_id | bearer |
| POST | /api/orders/preview | bearer |
| GET/POST | /api/orders | bearer |
| GET | /api/orders/:order_id | bearer |
| POST | /api/orders/:order_id/cancel | bearer |
| POST | /api/chat | bearer; sends SSE event stream by default, or JSON with `stream:false` |
| POST | /mcp | bearer |

## Feature and scoring status

- M1: signup/login, PBKDF2 password hashes, random 256-bit bearer tokens stored by hash, address/coordinates, diet/allergens/budget, user-scoped data. Guest mode / eval token.
- M2: full official catalogue, filters, Haversine distance-based delivery ETA, cart and order simulator; statuses advance every 12 seconds; closed restaurants blocked.
- M3: eight typed MCP tools, per-user auth, JSON-RPC Streamable HTTP, snapshot-bound expiring confirmation, high-value guard. See connection instructions.
- M4: conversational ordering, multi-turn quantity changes, same-restaurant swaps, clarification, visible review and explicit yes. Optional hosted LLM; deterministic mode works without credentials.
- M5: server-side safety policy for both REST and MCP; rejects allergen/diet/budget conflicts, excludes untrusted descriptions from agent/tool results, rejects stale or reused preview IDs; high-value additional confirmation.
- M6: reproducible 40-intent eval plus engineering regression tests.
- G1: SSE chat with live tool calls and incremental answer. G3: live order status polled every four seconds and displayed in the chat; no WebSocket. Voice input supported where the browser supports Web Speech API (browser may request microphone permission).
- Known limitations: no real payment, delivery, geocoder, restaurant cross-contact guarantee or actual weather. One restaurant per cart. No group-order links. No OAuth discovery for external MCP clients; bearer headers are supported. Basic address string plus user-supplied coordinates; city-centre defaults are explicitly labeled. No external model call unless the operator sets a key.

## Tests and evaluation

```bash
npm test          # engineering regression tests
npm run eval      # all 40 official intents, local HTTP handler
# Optional: run the identical evaluation against deployed service
# EVAL_BASE_URL=https://YOUR-LIVE-URL npm run eval
```

Initial measured deterministic-mode run, after implementation:
- 8/8 engineering regression tests passed.
- 36/40 sample-intent successes (90%). **0 recorded constraint violations**.
- Average 1.93 tool calls / intent; average measured in-process latency 12 ms.
- Model API cost: $0 in deterministic mode; no paid calls. Hosted latency differs.

`eval-results.json` contains per-intent outcomes and measured metrics. The evaluator intentionally counts no matching cart as a failure when the expected task includes an order/preview or budget/diet requirement. Four failures: IDs 15 and 29 (two chicken biryanis do not fit the default ₹500 budget in Delhi/Pune); IDs 20 and 34 (no eligible dessert under ₹150 in Mumbai/Hyderabad). The agent asks what can change instead of inventing items or relaxing safety. This is not a claim about hidden tests.

## Deployment

The server uses standard Fetch API and SQLite-compatible SQL. The local Node server uses an on-disk SQLite database. `npm run build` produces the deployable Cloudflare Worker at `dist/server/index.js`; bind D1 as `DB` and apply `drizzle/0000_schema.sql` before first deployment. For Node hosting, run `npm start`, set PORT (if required), and persist the SQLite file on a volume. A `render.yaml` Blueprint is included for a free independent Node deployment. Free hosting may sleep and the free filesystem may be reset, so use a persistent disk or durable database for production. On Render, use build command `npm run build`, start command `npm start`, and Node 24. Do not commit runtime files or LLM credentials.

## AI usage log

- ChatGPT assisted in designing the architecture, generating the initial source and styles, adding regression tests, interpreting the dataset, and drafting documentation.
- The official dataset and brief supplied the business contract and expected behavior. Tool and API contracts, test results, and safe no-match cases are documented rather than fabricated.
- Review and run the source yourself before submitting; the project is designed to make it easy to explain every code path.

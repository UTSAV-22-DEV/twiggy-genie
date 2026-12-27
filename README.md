# Twiggy Genie

Food ordering sandbox for India AI Open. The default React screen talks to a Node 24 commerce API. Sign up with sample details, search the official catalogue, adjust quantities, preview, confirm and track a simulated delivery.

**Status, 27 December** · Accounts, profiles, bearer authentication, menus, cart, order previews, cancellation and tracking are implemented. Use Try as guest for an isolated Bengaluru vegetarian profile with peanut excluded and a ₹500 budget. The current chat shares the MCP handlers with external clients. The authenticated Streamable HTTP /mcp endpoint exposes all eight tools. [Open the live app](https://twiggy-genie-utsav.onrender.com) or connect to https://twiggy-genie-utsav.onrender.com/mcp. Free hosting can take time to wake up. Use sample details only. Unless DATABASE_URL is configured, accounts and orders reset when the free instance sleeps or restarts. Say “order my usual” with an empty cart to preview the last non-cancelled single-dish order in your city. Multi-item orders require clarification.

## Run on Fedora or Linux

Use Node 24.12 or newer in the 24.x line, npm, bash, curl, sha256sum and unzip.

```sh
npm ci
bash dataset.sh
npm test
npm run build
npm start
```

Open http://127.0.0.1:3000. If you already have the organizer ZIP, replace the second command with `bash dataset.sh ~/Downloads/1797832421911-twiggy_genie_v1.zip`. The script verifies the original archive before extracting the JSON. It does not publish the dataset. For development keep npm start running and run npm run dev in another terminal. Vite proxies /api.

Use a disposable email, sample address and a unique test password (10–128 characters). There is no shared login. Try Bengaluru, veg, peanut and ₹500. Search Mysore Masala Dosa at Chaat Hub 1, preview one at ₹343 and confirm. Cancel within the first minute or watch four 30-second transitions. Edit profile clears the cart and previews. No real payment or delivery occurs.

## Evaluator access

```sh
curl -sS https://twiggy-genie-utsav.onrender.com/api/eval/token \\
  -H 'Content-Type: application/json' \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Each call returns a fresh account and a token in the token field. Use Authorization: Bearer TOKEN on subsequent API requests. Sessions last 24 hours. Keep tokens private. The MCP transport uses the same identity.

| Method | Route | Input |
| --- | --- | --- |
| POST | /api/signup, /api/login, /api/logout | Signup takes profile, address, email and password. Login takes email and password. Logout uses the bearer. |
| GET, PUT | /api/profile | Full replacement with optional lat and lng |
| GET | /api/restaurants | q, cuisine, min_rating, max_price, max_eta, min_spice, veg=true |
| GET | /api/menu | restaurant_id=R001 |
| GET, PUT | /api/cart | PUT sets dish_id and absolute quantity, zero removes |
| POST | /api/preview | Empty JSON object |
| GET, POST | /api/orders | POST uses confirmation_id. On confirm_again, ask the user again and send confirm_amount with the same ID. |
| GET, POST | /api/track (GET), /api/cancel (POST) | order_id |

## MCP client

Use the **MCP connection** button after signing in to copy the token or discover the actual tools. In MCP Inspector select Streamable HTTP and enter the URL http://127.0.0.1:3000/mcp. Add the header Authorization: Bearer TOKEN using the value from signup or the eval endpoint. The token is valid for 24 hours.

Launch Inspector with `npx @modelcontextprotocol/inspector`. Do not paste your token into logs or source files. To test with the official TypeScript SDK client:

```sh
npm install --no-save --package-lock=false @modelcontextprotocol/sdk@1.32.0
node mcp-client-smoke.mjs
# Optional: TWIGGY_URL=https://YOUR_HOST node mcp-client-smoke.mjs
```

Start with tools/list, then get_menu with restaurant_id R001; add_to_cart with dish_id D0001 and quantity 1; view_cart; preview_order; show the preview to the user and ask permission; place_order with the returned confirmation_id; track_order with order_id; cancel_order. Tool arguments and structured results are validated against published JSON schemas. A blocked operation returns isError and does not mutate the cart. The eight tool names are exact. add_to_cart sets an absolute quantity; quantity zero removes; replace_dish_id atomically swaps. Search can narrow with exclude_allergens, diet, max_eta, min_spice and max_spice. The user's stored restrictions remain enforced even when no search was performed. Additional one-turn user constraints still need to be carried through by the agent.

The endpoint uses stateless JSON responses over Streamable HTTP, supports 2025-03-26, 2025-06-18 and 2025-11-25, and checks bearer authentication on every request. It deliberately omits SSE and server-initiated requests. If calling from a browser, add its exact origin to MCP_ALLOWED_ORIGINS (comma-separated); local development origins are allowed. Use a local Inspector proxy and HTTPS on public deployments. An external MCP client is responsible for obtaining human consent; a token alone cannot prove a human saw the preview.

## Container deployment

```sh
podman build -t twiggy-genie .
podman volume create twiggy-state
podman run --rm -p 127.0.0.1:3000:3000 -v twiggy-state:/app/state:U twiggy-genie
```

On Render choose Docker, Free, one instance and health path `/health`. Set MCP_ALLOWED_ORIGINS to the exact public HTTPS origin. Set DATABASE_URL privately to a PostgreSQL connection string with TLS (for Neon use sslmode=verify-full). The server initializes tables on startup. Switching databases starts with empty accounts. For local SQLite, mount a persistent volume on /app/state. Never commit a connection string.

For a disposable PostgreSQL database, export TEST_DATABASE_URL and run `node --test postgres.test.mjs`. This writes a synthetic user and verifies reconnect and concurrent checkout. To exercise the public HTTP agent, run `TWIGGY_URL=https://twiggy-genie-utsav.onrender.com npm run eval`. This creates 40 test profiles. Remote model cost is unknown.

## Verification and limits

Run npm test with the dataset installed. Tests cover policy, account isolation, persistence, order state, preview reuse and HTTP authentication. Run npm run eval for the 40 official cases over HTTP, including chat streaming and inspection of each isolated account. Run node eval.mjs for the faster in-process version. No model key is needed.

| In-process run, 27 December | Result |
| --- | --- |
| Task success | 35/40 (87.5%) |
| Detected constraint violations | 0 |
| Mean MCP calls | 2.55 |
| Mean agent time | 2.69 ms excluding HTTP and display streaming |
| Mean HTTP response time | 321.24 ms including chat streaming ([CI run](https://github.com/UTSAV-22-DEV/twiggy-genie/actions/runs/52104850201)) |
| Model cost | $0 in rules mode |

The grader checks diet, allergens, budget, order state and selected task outcomes. It measures first turns and treats a missing preview as failure for direct ordering requests. Cases 5, 15, 20, 29 and 34 were refused. For example, Pune has no paneer biryani in the supplied catalogue and case 5 sets a ₹400 budget. The separate high-value regression uses available dishes. Case 6 names a missing restaurant, so the grader checks refusal and an empty cart. R041 injection suppression is checked separately. Model-assisted runs report unknown cost and may vary.

Chat uses a deterministic intent parser and the same validated tool entry point as /mcp. Optional server variables LLM_API_KEY, LLM_MODEL and LLM_URL enable an OpenAI-compatible keyword extraction tool for unfamiliar requests. Only enable this if sending unmatched messages to that provider is appropriate. This optional path has not been verified with a provider. Hinglish support covers selected phrases. Order changes stream through authenticated SSE with a five-second polling fallback. Conversation state expires after 30 minutes or a restart. There is no voice or group ordering.

See [configuration](.env.example), [architecture](ARCHITECTURE.md) and [build plan and prompts](docs/PLAN.md). Export environment variables in the shell. For hosting, configure HOST=0.0.0.0 behind HTTPS and use persistent storage. Use one server instance. Keep the database and tokens out of Git.

## AI usage log

OpenAI Codex assisted with development and testing. Work began with a supplied frontend prototype.

- **23 December 2026** — Reviewed the prototype and dataset, configured the repository and added dataset checks, documentation and a build workflow.
- **24 December 2026** — Implemented the commerce service, HTTP API and ordering screen, wrote tests and documented local setup.
- **25 December 2026** — Implemented the authenticated MCP endpoint, tool schemas and connection panel, added an SDK client test and configured Docker.
- **27 December 2026** — Implemented streaming chat, repeat orders, PostgreSQL support and the evaluation runner. Updated the UI and tests, deployed to Render, connected Neon and verified cart persistence across a redeployment.

See [the build plan and prompts](docs/PLAN.md) for more context.

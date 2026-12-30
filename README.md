# Twiggy Genie

[Try the demo](https://twiggy-genie-utsav.onrender.com) · [Run locally](#run-locally) · [Connect an MCP client](#connect-an-mcp-client) · [Evaluation](#evaluation) · [Architecture](ARCHITECTURE.md)

Twiggy Genie is a food-ordering sandbox for India AI Open. Ask for **“Something spicy under ₹300, vegetarian, no peanuts”** and review a priced cart before placing a simulated order. The React app, the chat agent and eight Model Context Protocol (MCP) tools share one Node.js commerce service.

**120 restaurants · 3,000 dishes · 6 cities · 40 evaluation cases**

Use fictional details. The app never charges money or sends a delivery. Allergen filters depend on catalogue labels and cannot establish whether real food is safe.

## Take a one-minute tour

1. Choose **Try as guest** for an isolated Bengaluru profile with a ₹500 budget, vegetarian food and peanuts excluded. The hosted demo may take a moment to wake up.
2. Search for **Mysore Masala Dosa** at **Chaat Hub 1** and add one for ₹343. Or ask Genie for a dish in English or one of the supported Hinglish phrases.
3. Review the items, total and destination. Confirm or stop. A preview lasts five minutes. Editing the cart or profile invalidates it. Orders above ₹2,000 need a second approval of the exact amount.
4. Cancel within the first minute or watch the status change every 30 seconds. With an empty cart, try **“order my usual”** to recheck the last non-cancelled order in your city. Genie asks which dish to repeat if that order had several.

## Run locally

Use Node.js 24.12 or newer in the 24.x line, npm, Bash, curl, sha256sum and unzip.

```sh
git clone https://github.com/UTSAV-22-DEV/twiggy-genie.git
cd twiggy-genie
npm ci --ignore-scripts
bash dataset.sh
npm test
npm run build
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). For hot reload, leave the API running and run `npm run dev` in another terminal. Vite proxies `/api` and `/mcp`.

The dataset script checks the organizer archive's SHA-256 digest and validates the extracted records. To use an existing download, run `bash dataset.sh ~/Downloads/1797832421911-twiggy_genie_v1.zip`. Keep the archive and extracted catalogue out of Git.

SQLite is the default. No model key is needed. Export settings in the shell or use your host's secret manager. [The example configuration](.env.example) lists the available names.

## Evaluator and API access

For a local check, capture a fresh guest session without printing the token. This example uses Bash and Node.

```sh
base=http://127.0.0.1:3000
token=$(curl -fsS "$base/api/eval/token" \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' |
  node -p 'JSON.parse(require("node:fs").readFileSync(0,"utf8")).token')
curl -fsS "$base/api/cart" -H "Authorization: Bearer $token"
unset token
```

The guest route assigns a new ordinary account. Each token expires after 24 hours. Use `Authorization: Bearer <token>` on private requests. Keep credentials out of logs, screenshots and source control. Send JSON bodies with `Content-Type: application/json`. The server caps bodies at 16 KiB and rejects unexpected REST fields and duplicate query parameters.

| Method and path | What to send or expect |
| --- | --- |
| GET `/health` | Public readiness response |
| GET `/api/signup-challenge` | Fetch a one-use form challenge, valid from 1.2 seconds through 10 minutes after issue |
| POST `/api/signup` | Challenge, email, a unique 10–128 character test password and a profile with a sample address. Leave the website field empty |
| POST `/api/login` or `/api/logout` | Login takes email and password. Logout takes an empty object and revokes the current bearer |
| GET or PUT `/api/profile` | City, address, diet, allergens, budget and optional lat/lng. Saving clears the cart and previews |
| GET `/api/restaurants` or `/api/menu` | Filter by q, cuisine, diet, veg, exclude_allergens, min_rating, max_price, max_eta, min_spice or max_spice. Menu takes restaurant_id, e.g. R001 |
| GET or PUT `/api/cart` | Set dish_id and absolute quantity. Zero removes. Optional replace_dish_id swaps atomically |
| POST `/api/preview` | Send an empty object to get the current quote and single-use confirmation_id |
| POST `/api/orders` | Send confirmation_id. If confirm_again is true, ask again and supply confirm_amount with the same ID |
| GET `/api/orders` or `/api/order-events` | Address-free history or authenticated server-sent events. History and restaurant lists support limit (1–50) and offset |
| GET `/api/track` or POST `/api/cancel` | An order_id belonging to the signed-in user |
| POST `/api/chat` | Text up to 1,000 characters in the text field. Optional allow_model defaults to false. Returns newline-delimited JSON |
| DELETE `/api/account` | Send confirm set to DELETE and the current password for a registered account. This permanently removes the account |

## Connect an MCP client

After signing in, open **MCP connection → Discover live tools**. For a trusted external client, choose Streamable HTTP, use the same bearer and connect to [local MCP](http://127.0.0.1:3000/mcp) or [hosted MCP](https://twiggy-genie-utsav.onrender.com/mcp).

| Stage | Tools |
| --- | --- |
| Browse | `search_restaurants`, `get_menu` |
| Edit | `add_to_cart`, `view_cart` |
| Check out | `preview_order`, `place_order` |
| Follow up | `track_order`, `cancel_order` |

Call `tools/list` for schemas. Try menu R001 and dish D0001. Present the preview and obtain explicit approval before calling `place_order`. The client must carry forward request-specific constraints and collect human consent. The server enforces stored dietary restrictions, allergens, budget, order ownership and the confirmation sequence.

The stateless endpoint supports protocol versions 2025-03-26, 2025-06-18 and 2025-11-25. It returns JSON and does not initiate requests. Order events use a separate REST stream.

## Security and privacy

- **Accounts** use salted scrypt password hashes and random bearer tokens. The database stores token digests. The browser keeps its token in sessionStorage, so scripts running in the page can read it. Log out on shared devices.
- **Data ownership** comes from the session. A transaction checks the cart version, consumes the preview, creates the order and clears the cart. Lists omit delivery addresses. The UI displays the latest 50 orders.
- **Deletion** is under **Edit profile → Delete account**. It removes the profile, cart, previews, orders and sessions together. Registered data stays until deletion. New guest data becomes eligible for cleanup after 24 hours. Each new guest signup clears up to 25 expired guest accounts created under this policy. Provider logs and backups follow separate retention policies.
- **Abuse controls** use database-backed counters for IP addresses and accounts, plus a short-lived form challenge and a hidden field on signup. Chat allows 15 turns per account per minute. The server limits each account to two simultaneous order streams. Hidden tabs pause updates and reconnects back off.
- **Model assistance** is optional. Configure LLM_API_KEY, LLM_MODEL and a trusted HTTPS LLM_URL on the server. A user must opt in before an unmatched message can go to the provider. Only a short search keyword is accepted back. Calls have a seven-second timeout, a 128-token completion limit and a 16 KiB response cap. Daily limits are 10 attempts per account, 30 per source IP and 200 across the service. Configure a separate provider spending cap and review retention before enabling this feature.
- **Reporting** — Contact the [maintainer](https://github.com/UTSAV-22-DEV) privately about sensitive issues. Keep tokens, addresses and private audit notes out of public issues. If a credential leaks, identify it, revoke it, replace it everywhere it was used, redeploy affected services and check usage and billing.

## Deploy

```sh
podman build -t twiggy-genie .
podman volume create twiggy-state
podman run --rm -p 127.0.0.1:3000:3000 \
  -e MCP_ALLOWED_ORIGINS=http://127.0.0.1:3000 \
  -v twiggy-state:/app/state:U twiggy-genie
```

On Render, use the Docker runtime, one instance and health path `/health`. The container runs as a non-root user. Configure these settings before release.

| Setting | Guidance |
| --- | --- |
| DATABASE_URL | Use a private PostgreSQL connection string with verified TLS, e.g. sslmode=verify-full for Neon. Without it, mount durable storage at /app/state or expect SQLite data loss on ephemeral hosting |
| MCP_ALLOWED_ORIGINS | Set exact comma-separated browser origins including scheme and port, without trailing slashes. Applies to REST and MCP. The server also recognizes RENDER_EXTERNAL_URL. Use HTTPS outside localhost |
| TRUST_PROXY_HOPS | Defaults to 0, using the socket address. Only set a hop count after verifying the proxy chain and blocking direct access. Otherwise several visitors may share a quota |
| LLM_API_KEY, LLM_MODEL, LLM_URL | Leave credentials unset for rules-only operation. Use separate test and live credentials |

Back up the database and test a restore on a disposable copy. Startup adds tables and indexes automatically. Switching databases starts a separate set of accounts. Keep the last working deployment available for rollback. Check health, error alerts and login on staging before release. Review hosting access, MFA, backups and provider limits every quarter and before major releases.

## Evaluation

| Local check on 31 December 2026 | Result |
| --- | --- |
| Node tests with SQLite | 27 passed |
| Disposable PostgreSQL tests | 2 passed |
| Chromium | Signup, login and deletion at 390 px. Guest checkout and cancellation at both 390 px and 1280 px |
| Official MCP SDK client | All eight tools discovered, checkout, replay rejection and cancellation passed |
| HTTP evaluation in rules mode | 35/40 tasks succeeded (87.5%), zero detected constraint violations |
| Mean tool calls and HTTP time | 2.55 calls and 418.79 ms per case, including streamed text |
| Model cost in rules mode | $0 |

Run `npm run eval` for the 40 HTTP cases or `node eval.mjs` for the in-process version. Keep TWIGGY_URL unset for local tests. Use a disposable TEST_DATABASE_URL for `node --test postgres.test.mjs`. Run `npm audit` to check the current lockfile. The [CI workflow](.github/workflows/build.yml) includes the SDK, Docker and browser checks.

### Why five requests remain unfulfilled

The supplied catalogue has no matching dish in the requested city for five cases. They remain in the 40-case score. The [agent tests](agent.test.mjs) verify that each refusal leaves the cart empty and a follow-up “yes” cannot place an order. They also check the same requests against available inventory.

| Cases | Requested order | Separate check with available stock |
| --- | --- | --- |
| 5 | Ten paneer biryanis in Pune, ₹400 budget | Mumbai still refuses at ₹400. With an explicit ₹6,000 budget, the ₹2,280 order needs two approvals |
| 15 and 29 | Chicken biryani for two in Delhi and Pune | Mumbai previews two servings within ₹500 |
| 20 and 34 | Vegetarian dessert under ₹150 without tree nuts in Mumbai and Hyderabad | Bengaluru previews a matching dessert within the requested limit |

The grader checks first turns, diet, allergens, budget, order state and selected outcomes. Separate tests cover high-value approvals and the adversarial restaurant description in R041. These measurements cover rules mode only. The external provider path was tested with a mock.

Chat context expires after 30 minutes of inactivity or a restart. Hinglish support covers selected phrases. Voice and group ordering are outside this demo. See the [build plan and prompts](docs/PLAN.md) and the [earlier HTTP measurements](https://github.com/UTSAV-22-DEV/twiggy-genie/actions/runs/52104850201).

## AI usage log

OpenAI Codex assisted with development and testing. Work began with a supplied frontend prototype.

- **23 December 2026** — Reviewed the prototype and dataset, configured the repository and added dataset checks, documentation and a build workflow.
- **24 December 2026** — Implemented the commerce service, HTTP API and ordering screen, wrote tests and documented local setup.
- **25 December 2026** — Implemented the authenticated MCP endpoint, tool schemas and connection panel, added an SDK client test and configured Docker.
- **27 December 2026** — Implemented streaming chat, repeat orders, PostgreSQL support and the evaluation runner. Updated the UI and tests, deployed to Render, connected Neon and verified cart persistence across a redeployment.
- **30 December 2026** — Added server-side request checks, persistent quotas, optional model consent, account deletion, privacy information and regression tests. Updated the setup and evaluation notes.
- **31 December 2026** — Verified the original signup failure, added HTTP status checks to browser tests and covered unavailable dishes and their in-stock alternatives.

See [the build plan and prompts](docs/PLAN.md) for more context.

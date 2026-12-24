# Twiggy Genie

Food ordering sandbox for India AI Open. The default React screen talks to a Node 24 commerce API. Sign up with sample details, search the official catalogue, adjust quantities, preview, confirm and track a simulated delivery.

**Status, 24 December** · Accounts, profiles, bearer authentication, menus, cart, order previews, cancellation and tracking are implemented. The original chat, MCP Studio and evaluation screens at /#demo are separate browser simulations. Their numbers are illustrative. The remote /mcp endpoint, tool-calling agent, M6 measurements and hosted release are pending.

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
curl -sS http://127.0.0.1:3000/api/eval/token \\
  -H 'Content-Type: application/json' \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Each call returns a fresh account and a token in the token field. Use Authorization: Bearer TOKEN on subsequent API requests. Sessions last 24 hours. Keep tokens private. The future MCP transport must use the same identity.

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

## Verification and limits

Run npm test with the dataset installed. Tests cover policy, account isolation, persistence, order state, preview reuse and HTTP authentication. These are integration tests, separate from the 40 agent evaluations. No agent metrics yet.

See [configuration](.env.example), [architecture](ARCHITECTURE.md) and [build plan and prompts](docs/PLAN.md). Export environment variables in the shell. For hosting, configure HOST=0.0.0.0 behind HTTPS and DB_PATH on a persistent volume. Use one server instance. Keep the database and tokens out of Git.

## AI usage log

- 23 December · OpenAI Codex inspected the supplied prototype and data and prepared repository configuration, documentation, dataset checks and a build workflow.
- 24 December · OpenAI Codex implemented the first commerce service, ordering screen, HTTP adapter, tests and setup instructions. The author should review these changes and record prior frontend assistance before submission.

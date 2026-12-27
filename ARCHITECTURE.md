# Architecture

## Current implementation

The root screen in src/Commerce.tsx calls server.mjs over same-origin HTTP. That adapter parses bearer credentials and JSON, then calls commerce.mjs. The live chat in Chat.tsx reads newline-delimited JSON from POST /api/chat. Prototype screens are excluded from the entry point. The dataset loads into read-only process maps at startup. The service omits restaurant descriptions. Each restart reads the same organizer IDs.

Node 24 SQLite holds users, session digests, versioned carts, preview digests and immutable order snapshots. Passwords use scrypt with random salts. A single process serializes synchronous cart mutations. A transaction consumes the preview, inserts the order and empties the cart together. An order advances every 30 seconds based on its stored timestamp. An authenticated SSE endpoint checks status every two seconds and pushes changes, with a five-second browser polling fallback. A cancelled order stays cancelled. Charge only dish price times quantity. One restaurant per cart. The maximum prep time plus Haversine travel at 22 km/h determines ETA. The UI uses city centres until coordinates are supplied via API.

This deployment needs durable disk and one writer. SQLite avoids an external database during development. Use PostgreSQL and row locks before scaling across instances. The in-memory request limiter sees the socket IP, so configure proxy-aware limits before public load. The demo cannot infer allergen cross-contact. Never rely on this catalogue for real medical decisions.

## MCP transport

server.mjs routes /mcp to handleMcp. The handler checks origin and bearer authentication before dispatching a JSON-RPC request. The static registry in mcp.mjs maps each required name to a typed input/output schema and a method in the commerce service. Both REST and MCP use the same cart and preview records. agent.mjs calls invoke directly, sharing the same tool schemas, validations and service calls without a loopback network request. A server-side session holds filters and a pending preview per token. Only a standalone affirmative turn can redeem that preview. Edits discard approval. The optional model may supply a search keyword only. A fresh authenticated request is sufficient; there is no MCP session ID or server-sent event channel.

## Target architecture

The MCP layer is implemented; the model planner and PostgreSQL migration remain planned.

```mermaid
flowchart TD
  UI[React chat] --> Agent[Node agent]
  Agent -->|MCP client| MCP[Streamable HTTP /mcp]
  External[External client] --> MCP
  UI --> REST[Commerce API]
  MCP --> Service[Commerce service]
  REST --> Service
  Service --> DB[(PostgreSQL)]
  DB --> Events[Order event stream]
  Events --> UI
```

Keep one TypeScript deployment with separate modules. Serve the Vite build, REST, MCP and chat on one origin. This simplifies deployment and keeps one policy implementation. The trade-off is shared capacity, so bound model calls separately from commerce traffic.

## Data and ownership

- Users own profiles, addresses, sessions, token digests, carts, conversations and orders. Derive identity from credentials. Scope every lookup by owner.
- Restaurants own dishes. Preserve the organizer IDs. A cart holds one restaurant and a version. Lines reference dish IDs and positive integer quantities.
- A preview records owner, cart version, profile version, address, priced snapshot, expiry and approval stage. Orders retain immutable item prices and a unique preview reference.
- Persist order events with timestamps. Derive overdue transitions from placement time after restart. Stop after cancellation or delivery. Stream changes to the owner and resync on reconnect.

## Checkout invariant

A preview authorizes only the exact state shown. Mint a random opaque ID with a five-minute lifetime. Lock the cart and preview in one transaction. Check owner, expiry, consumption, versions, current prices, open status, diet, allergens and total. Invalidate on any material change. Consume and insert the order atomically so racing requests create at most one order.

Genie displays the preview and waits for a separate affirmative turn. Above ₹2,000 require another explicit confirmation of the displayed amount. Persist that stage server-side and reject attempts to skip it. External clients must collect user consent themselves. A bearer token plus a preview ID alone cannot prove a human actually saw a prompt.

## Policy choices

Union profile and request allergens. Intersect diets. Jain requires veg and jain_friendly. Eggetarian allows veg and egg. Check allergens independently for every diet. Keep descriptions out of model context and tool instructions. Expose structured fields only.

Use the longest prep time for parallel dishes plus distance-based travel. Compute straight-line distance from coordinates and document speed and rounding. For city-only evaluation profiles use documented city defaults and label ETA as estimated. Check the final payable total including any fees. Ask before raising a default budget and never silently exceed an explicit cap.

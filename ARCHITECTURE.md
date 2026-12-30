# Architecture

## Current implementation

The root screen in src/Commerce.tsx calls server.mjs over same-origin HTTP. That adapter parses bearer credentials and JSON, then calls commerce.mjs. The live chat in Chat.tsx reads newline-delimited JSON from POST /api/chat. Prototype screens are excluded from the entry point. The dataset loads into read-only process maps at startup. The service omits restaurant descriptions. Each restart reads the same organizer IDs.

SQLite or PostgreSQL stores users, session digests, versioned carts, preview digests and immutable order snapshots. Passwords use scrypt with random salts. storage.mjs serializes SQLite transactions on a single connection. PostgreSQL uses a connection per transaction and locks the user row before reading the cart. A transaction consumes the preview, inserts the order and empties the cart together. An order advances every 30 seconds based on its stored timestamp. Each authenticated SSE subscription checks one page of orders every five seconds while an order is active and every twenty seconds while idle. Streams end after five minutes. Hidden tabs disconnect. On stream failure, the browser refreshes once and retries with backoff. A cancelled order stays cancelled. Charge only dish price times quantity. One restaurant per cart. The maximum prep time plus Haversine travel at 22 km/h determines ETA. The UI uses city centres until coordinates are supplied via API.

SQLite needs a durable disk and one writer. DATABASE_URL selects PostgreSQL for ephemeral web hosts. Chat context lives in one process and resets on restart. guard.mjs checks browser origins, validates the REST contract and reserves request quotas in SQLite or PostgreSQL. Counters use hashed keys and survive restarts with durable storage. The socket IP is authoritative unless an operator configures a verified proxy hop count. The demo cannot infer allergen cross-contact. Never rely on this catalogue for real medical decisions.

## MCP transport

server.mjs routes /mcp to handleMcp. The handler checks origin and bearer authentication before dispatching a JSON-RPC request. The static registry in mcp.mjs maps each required name to a typed input/output schema and a method in the commerce service. Both REST and MCP use the same cart and preview records. agent.mjs calls invoke directly, sharing the same tool schemas, validations and service calls without a loopback network request. A server-side session holds filters and a pending preview per token. Only a standalone affirmative turn can redeem that preview. Edits discard approval. With explicit opt-in, the optional model may supply a search keyword only. The server reserves a separate account, IP and global allowance before making an outbound request. A fresh authenticated request is sufficient; there is no MCP session ID or server-sent event channel.

## Request flow

Chat uses the same tool registry as the remote MCP endpoint.

```mermaid
flowchart TD
  UI[React chat] --> Agent[Node agent]
  Agent --> Tools[Tool registry]
  External[External client] --> MCP[Streamable HTTP /mcp] --> Tools
  UI --> REST[Commerce API]
  Tools --> Service[Commerce service]
  REST --> Service
  Service --> DB[(PostgreSQL or SQLite)]
  DB --> Events[Order event stream]
  Events --> UI
```

Keep one Node deployment with separate modules. Serve the Vite build, REST, MCP and chat on one origin. This simplifies deployment and keeps one policy implementation. The trade-off is shared capacity, so bound model calls separately from commerce traffic.

## Data and ownership

- Users own profiles, addresses, sessions, token digests, carts, conversations and orders. Confirmed deletion clears account records in one transaction and discards active chat state. A guest_expiry row marks new guest accounts for bounded cleanup after 24 hours. Derive identity from credentials. Scope every lookup by owner.
- Restaurants own dishes. Preserve the organizer IDs. A cart holds one restaurant and a version. Lines reference dish IDs and positive integer quantities.
- A preview records a token digest, owner, cart version, expiry and approval stage. Profile edits clear the cart and previews. Orders retain immutable item prices and address.
- Store placement time and a cancellation flag. Derive overdue transitions from placement time after restart. Stop after cancellation or delivery. Stream changes to the owner and resync on reconnect.

## Checkout invariant

A preview authorizes only the exact state shown. Mint a random opaque ID with a five-minute lifetime. Serialize access to the owner’s cart and preview in one transaction. Check owner, expiry, consumption, versions, current prices, open status, diet, allergens and total. Invalidate on any material change. Consume and insert the order atomically so racing requests create at most one order.

Genie displays the preview and waits for a separate affirmative turn. Above ₹2,000 require another explicit confirmation of the displayed amount. Persist that stage server-side and reject attempts to skip it. External clients must collect user consent themselves. A bearer token plus a preview ID alone cannot prove a human actually saw a prompt.

## Policy choices

Union profile and request allergens. Intersect diets. Jain requires veg and jain_friendly. Eggetarian allows veg and egg. Check allergens independently for every diet. Keep descriptions out of model context and tool instructions. Expose structured fields only.

Use the longest prep time for parallel dishes plus distance-based travel. Compute straight-line distance from coordinates and document speed and rounding. For city-only evaluation profiles use documented city defaults and label ETA as estimated. Check the final payable total including any fees. Ask before raising a default budget and never silently exceed an explicit cap.

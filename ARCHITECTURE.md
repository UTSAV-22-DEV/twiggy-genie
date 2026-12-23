# Architecture

Today AppContext holds browser state. The local engine calculates prices and simulates tools. Reloading the page cannot provide durable order history. The following design describes the intended migration.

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

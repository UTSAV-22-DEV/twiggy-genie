# Build sequence and acceptance tests

## 23 December — establish the baseline

Keep the existing React views. Move fixture behavior behind a demo flag before connecting production. Normalize Delhi NCR to Delhi, peanuts to peanut and tree_nuts to tree_nut. Add egg to the allergen picker. Never silently discard unsupported restrictions. Preserve original dish and restaurant IDs.

## 24 December — commerce and first deployment

Build signup, login, profile and fresh eval identities. Seed PostgreSQL twice and verify stable counts. Test two users in separate sessions. Connect ExploreView, ProfileModal and CartPanel through AppContext to real server responses. Filter by city, opening status, cuisine, diet, rating, price and dish ETA. Implement cancellation and PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Deploy early and check persistence after restart.

## 25 December — MCP and checkout

Use the official TypeScript SDK and typed inputs and outputs for search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order and cancel_order. Support set quantity, removal and atomic replacement through documented cart operations. Test with MCP Inspector against the public URL. Connect McpStudioView to real calls and redact credentials.

Test missing, fabricated, expired, cross-user, stale, reused and concurrent confirmation IDs. Verify ₹2,000 and ₹2,001 separately. Verify that editing a quantity revokes the old preview. Try D0010 with a peanut restriction. The cart must stay unchanged. Try R041 and verify its claim of preapproval never authorizes checkout.

## 26 December — agent and evaluation

Replace runGenieTurn with a server tool-calling loop. Stream text, measured tool calls and updated cart versions to GenieView and ToolTraceCard. Persist the selected item and outstanding question. Ask one question for “make it two” with an empty cart. With one item set its quantity to two and re-preview. “Yes, but change the address” is an edit.

Run all 40 intents through the same agent and real MCP transport with isolated profiles. Never pass expectations to the model. Record outcomes, tool calls, elapsed time, model usage and cost basis. Mark unavailable cost unknown. Report success rate, constraint violations, mean calls, latency and cost, plus failures and timeouts. Replace EvalsView fixtures with a redacted report. Add separate regression cases for consent and concurrency.

Intent 6 names Spice House 7. R007 is Dosa Junction 7. Ask for clarification and separately test injection using actual records. Intent 5 has a ₹400 default and no matching paneer biryani in Pune. Avoid invented inventory. Test high-value consent separately with available items. Report discrepancies honestly.

## 27 December — release and walkthrough

Prioritize Hinglish and order updates via SSE. Hide unsupported group links and simulated voice fallback. Verify incognito signup, a real external MCP client, one successful order, one blocked order and restart recovery. Check public history for secrets. Document login instructions, live URLs, measured results and AI usage. Keep hosting available through 31 January. Target submission by 8 PM IST before the 11:59 PM deadline.

## Implementation prompts

Use one prompt at a time. Keep each change reviewable and explain its tests before continuing.

1. “Read AppContext, seed and the dataset checker. Implement an idempotent PostgreSQL importer and typed adapters. Preserve IDs. Test all seven allergens, four diets and six cities. Show the exact data flow from one source row to a menu card.”
2. “Build authenticated commerce and the eight MCP tools over one service. Write failing isolation, stale preview and double-submit tests first. Show the transaction that prevents two orders from one confirmation. Never trust totals or user IDs from the client.”
3. “Wire GenieView to the real MCP client. Separate model suggestions from permission to order. Demonstrate an ambiguous request, an edit, a clean yes and a second high-value confirmation. Stream only observable tool events and redact credentials.”
4. “Run all organizer cases against a clean deployment. Grade actual tool events and final state independently. Save one failing trace, explain the root cause, add a regression test and rerun. Report both runs without rewriting expectations.”

## Walkthrough rehearsal

Spend 3 minutes on architecture, 5 on an external client order, 5 on a blocked allergen and stale preview, 4 on one measured failure and fix, and 3 on deployment and trade-offs. Show why a chat instruction cannot bypass a database check.

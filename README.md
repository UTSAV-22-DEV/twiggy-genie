# Twiggy Genie

A React and TypeScript prototype for ordering food through chat. The goal is to let Genie and external MCP clients use the same cart and checkout rules.

**Current status — frontend prototype.** Explore, Genie, cart, orders, MCP Studio and the evaluation dashboard use browser fixtures. Displayed tokens, confirmations, timings, group links and evaluation scores are illustrative. There is no live checkout, deployed API, test login or measured agent result yet.

## Run locally

Use Node 24 and npm. Run `npm ci`, then `npm run dev`. Run `npm run build` to type-check and bundle. No keys are required for the prototype. The settings in [.env.example](.env.example) are reserved for the future server.

## Check the catalogue

Download the [organizer dataset](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip), extract it under data/raw and run:

```sh
node scripts/check-dataset.mjs data/raw/twiggy_genie_v1
```

This checks counts, unique IDs, dish ownership and basic field integrity. It does not seed a database or measure agent performance. The v1 archive has 120 restaurants (9 closed), 3,000 dishes and 40 cases with 13 distinct request texts. Profiles vary, so keep every case.

## Planned external interface

POST /api/eval/token with JSON such as `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}`. Each call must create a fresh account and return `{"token":"..."}`. Pass that value as a bearer token to /mcp using Streamable HTTP. These routes are pending.

See [architecture](ARCHITECTURE.md) and the [implementation and test plan](docs/PLAN.md).

## AI usage log

- 23 Dec 2026 — OpenAI Codex inspected the existing frontend and organizer data, prepared repository configuration, a dataset checker, documentation and a build workflow. Frontend provenance and later AI assistance should be recorded by the author before release.

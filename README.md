# Shopmade

Put `shopmade.app/` in front of any furniture product link and get build plans: blueprints, a cut list, a shopping list and a buy-vs-build price.

Built with Nuxt 4, Nuxt UI 4 and Tailwind 4.

## Run it

```bash
pnpm install
pnpm dev           # http://localhost:3000
pnpm test          # unit tests (Vitest)
pnpm typecheck
pnpm build && pnpm preview
pnpm test:sites    # real-store Playwright run (see e2e/)
```

Try it locally: open `http://localhost:3000/https://www.some-store.com/products/some-table`.

Copy `.env.example` to `.env` when the AI steps land. Never commit `.env`.

## How a link becomes a plan

1. `app/pages/[...url].vue` catches every path. `targetFromPath()` turns the path back into the store URL (it repairs `https:/`, decodes `%3A`, adds a missing `https://`, and refuses private or internal addresses).
2. The page calls `POST /api/extract`, which checks the store's `robots.txt`, fetches the page as `ShopmadeBot` and caches the result for 24 hours.
3. `server/utils/listing.ts` reads the listing in order of trust: JSON-LD `Product` data, then Open Graph tags, then the specifications block, then page text. `shared/utils/parseDimensions.ts` turns strings like `84"W x 40"D x 30"H` or `213 x 102 x 76 cm` into inches.
4. If the store blocks us (bot check, robots.txt, network), the page explains it and offers other ways in instead of failing.

## Structure

```
app/            pages, components, design tokens (assets/css/main.css), app.config.ts
server/api      extract.post.ts
server/utils    fetchListing.ts (robots, SSRF guard, bot-wall detection), listing.ts (parser)
shared/         types and utils used by both app and server (auto-imported)
tests/          Vitest unit tests + HTML fixtures
```

## Design system ("drafting table")

Tokens live in `app/assets/css/main.css` under `@theme static`. Film `#EEF1F4` background, ink `#14233F` text, blueprint `#1F4FA3` for actions, tape yellow `#F2C21B` only for measurements, red pencil `#B8352B` only for problems. Archivo (wide, heavy) for headlines; Public Sans for everything else. Both fonts are self-hosted from npm, so pages make no requests to Google.

## Next

- Week 2: Postgres + Drizzle (saved plans), sign-in with nuxt-auth-utils, Vercel project, CI
- Week 3: photo analysis and the photo check (Claude vision), screenshot uploads for blocked stores
- Week 5: 3D model → blueprint sheets, cut list, board packing
- Later: Stripe for paid plans

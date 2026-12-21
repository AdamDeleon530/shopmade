import { defineConfig } from '@playwright/test'

/**
 * Real-store checks. Runs against the live site by default:
 *   SHOPMADE_URL=https://shopmade.vercel.app VERCEL_AUTOMATION_BYPASS_SECRET=... npm run test:sites
 * or against local dev (your Mac can reach the stores): SHOPMADE_URL=http://localhost:3000 npm run test:sites
 */
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
export default defineConfig({
  testDir: './e2e',
  timeout: 150_000,
  workers: 3,
  reporter: [['list']],
  outputDir: 'e2e-results/artifacts',
  use: {
    baseURL: process.env.SHOPMADE_URL ?? 'https://shopmade.vercel.app',
    viewport: { width: 1280, height: 900 },
    extraHTTPHeaders: bypass ? { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' } : {}
  }
})

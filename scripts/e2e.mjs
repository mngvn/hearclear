// End-to-end smoke test: built web app + server (mock providers) + Chromium with a fake mic.
// Usage: npm run build:web && node scripts/e2e.mjs   (server must be running on :8787)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// Playwright is resolved with require() so a globally installed copy (NODE_PATH) works too.
const { chromium } = createRequire(import.meta.url)('playwright');

const outDir = process.env.E2E_OUT ?? join(tmpdir(), 'hearclear-e2e');
mkdirSync(outDir, { recursive: true });
const wav = join(outDir, 'fake-speech.wav');
await new Promise((r) => spawn('node', ['scripts/make-fake-speech.mjs', wav], { stdio: 'inherit' }).on('exit', r));

const web = spawn('npx', ['expo', 'serve', '--port', '8090'], { stdio: 'pipe' });
await new Promise((r) => setTimeout(r, 4000));

const browser = await chromium.launch({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${wav}`,
    '--autoplay-policy=no-user-gesture-required',
  ],
});
let failed = false;
try {
  const ctx = await browser.newContext({ permissions: ['microphone'], viewport: { width: 900, height: 1100 } });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && console.log('[browser]', m.text()));
  await page.goto('http://localhost:8090/');
  await page.getByTestId('lesson-fr-1-1').click();
  await page.getByTestId('start').click();

  const partner = page.getByTestId('partner-bubble');
  await partner.first().waitFor({ timeout: 15000 });
  console.log('opening line:', await partner.first().innerText());

  await page.getByTestId('user-bubble').first().waitFor({ timeout: 20000 });
  await page.getByTestId('correction').first().waitFor({ timeout: 20000 });
  console.log('first correction:', (await page.getByTestId('correction').first().innerText()).replace(/\s+/g, ' ').slice(0, 220));

  // Let a few more turns happen so goals can be met.
  await page.waitForTimeout(20000);
  const overlay = await page.getByTestId('dev-overlay').innerText();
  console.log('dev overlay:', overlay.replace(/\s+/g, ' '));
  console.log('goals:', (await page.getByTestId('goals').innerText()).replace(/\s+/g, ' '));
  await page.screenshot({ path: join(outDir, 'conversation.png'), fullPage: true });

  await page.getByRole('button', { name: 'Pitch' }).first().click();
  await page.getByTestId('pitch-chart').first().waitFor({ timeout: 10000 });
  await page.screenshot({ path: join(outDir, 'pitch.png'), fullPage: true });

  await page.getByTestId('end').click();
  // `expo serve` has no SPA fallback for deep links, so navigate client-side.
  await page.goto('http://localhost:8090/');
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByText('Meet someone at a party').first().waitFor({ timeout: 5000 });
  await page.getByTestId('history-search').fill('appelles');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(outDir, 'history.png'), fullPage: true });
  await page.getByRole('tab', { name: 'Learn' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(outDir, 'path.png'), fullPage: true });
  console.log('streak:', await page.getByTestId('streak').innerText());
  console.log(`screenshots in ${outDir}`);
} catch (e) {
  failed = true;
  console.error('E2E FAILED:', e);
} finally {
  await browser.close();
  web.kill();
}
process.exit(failed ? 1 : 0);

import { test } from '@playwright/test';
import fs from 'node:fs';
import { signIn } from './helpers.js';
import { ADMIN, FINANCE, STAFFP, TRANSPORT, LIBRARY, TEACHER, STUDENT, PLATFORM } from './pages.js';

// Not part of the normal suite (run with AUDIT=1): opens every page of every portal, clicks every tab and segmented switch on it, and records
// script errors, console errors, failed API calls and error banners, and any page that stays blank or on a skeleton.
const LOGINS = [
  ['admin', 'admin@gps.test', 'Admin@12345', ADMIN], ['teacher', 'sharma@gps.test', 'Teach@12345', [...TEACHER, '/teacher/my-class', '/teacher/my-class?tab=attendance', '/teacher/my-class?tab=exams', '/teacher/my-class?tab=marks', '/teacher/my-class?tab=results', '/teacher/my-class?tab=students']],
  ['teacher', 'gupta@gps.test', 'Teach@12345', TEACHER], ['student', 'gps.adm20260001', 'Student@12345', [...STUDENT, '/student/homework', '/student/class-analysis']],
  ['finance', 'finance@gps.test', 'Finance@12345', FINANCE], ['library', 'library@gps.test', 'Library@12345', LIBRARY], ['transport', 'transport@gps.test', 'Transport@12345', TRANSPORT], ['staff', 'gps.s0001', 'Staff@12345', STAFFP],
  ['platform', 'superadmin@erp.local', 'Super@12345', PLATFORM],
];
const OUT = process.env.AUDIT_OUT || './sweep.json';

test('sweep every page and tab', async ({ browser }) => {
  test.skip(!process.env.AUDIT, 'set AUDIT=1');
  test.setTimeout(3_600_000);
  const found = []; let pagesSeen = 0; let tabsSeen = 0;
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  let where = '';
  page.on('pageerror', (e) => found.push(`${where} · script error: ${e.message.slice(0, 160)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) found.push(`${where} · console: ${m.text().slice(0, 160)}`); });
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400 && !(r.status() === 401 && /auth\/(me|refresh)/.test(r.url()))) found.push(`${where} · HTTP ${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)}`); });
  const check = async (tag) => {
    where = tag;
    const banners = await page.locator('.alert[role="alert"]').allTextContents();
    banners.forEach((b) => found.push(`${tag} · error banner: "${b.trim().slice(0, 100)}"`));
    const blank = await page.evaluate(() => { const m = document.querySelector('main'); return !m || m.innerText.trim().length < 3; });
    if (blank) found.push(`${tag} · page is blank`);
    const skel = await page.locator('.sk-scene, .sk').count();
    if (skel > 0) { await page.waitForTimeout(1500); if (await page.locator('.sk-scene, .sk').count()) found.push(`${tag} · still showing a loading skeleton`); }
  };
  for (const [portal, id, pw, pages] of LOGINS) {
    await signIn(page, portal, id, pw);
    for (const p of pages) {
      where = `${portal}:${id.split('@')[0]} ${p}`;
      await page.goto(p); await page.waitForLoadState('networkidle'); await page.waitForTimeout(200);
      pagesSeen++; await check(where);
      const tabs = page.getByRole('tab'); const n = Math.min(await tabs.count(), 14);
      for (let i = 0; i < n; i++) {
        const t = tabs.nth(i); const name = ((await t.innerText().catch(() => '')) || '').trim();
        if (!name || (await t.getAttribute('aria-selected')) === 'true') continue;
        await t.click({ timeout: 5000 }).catch(() => found.push(`${where} · tab "${name}" could not be clicked`));
        await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(150);
        tabsSeen++; await check(`${where} › tab "${name}"`);
      }
    }
    await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} });
    await ctx.clearCookies();
  }
  fs.writeFileSync(OUT, JSON.stringify({ pagesSeen, tabsSeen, found: [...new Set(found)] }, null, 1));
});

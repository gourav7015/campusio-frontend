import { test } from '@playwright/test';
import fs from 'node:fs';
import { signIn } from './helpers.js';
import { ADMIN, FINANCE, STAFFP, TRANSPORT, LIBRARY, TEACHER, STUDENT } from './pages.js';

// Not part of the normal suite (run with AUDIT=1): on every page, click every sortable column header and check the rows really change order.
const LOGINS = [
  ['admin', 'admin@gps.test', 'Admin@12345', ADMIN], ['teacher', 'sharma@gps.test', 'Teach@12345', [...TEACHER, '/teacher/my-class?tab=attendance', '/teacher/my-class?tab=students']], ['student', 'gps.adm20260001', 'Student@12345', STUDENT],
  ['finance', 'finance@gps.test', 'Finance@12345', FINANCE], ['library', 'library@gps.test', 'Library@12345', LIBRARY], ['transport', 'transport@gps.test', 'Transport@12345', TRANSPORT], ['staff', 'gps.s0001', 'Staff@12345', STAFFP],
];
const OUT = process.env.AUDIT_OUT || './sort-audit.json';

test('sort audit', async ({ browser }) => {
  test.skip(!process.env.AUDIT, 'set AUDIT=1');
  test.setTimeout(3_000_000);
  const broken = []; let checked = 0;
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  for (const [portal, id, pw, pages] of LOGINS) {
    await signIn(page, portal, id, pw);
    for (const p of pages) {
      await page.goto(p); await page.waitForLoadState('networkidle'); await page.waitForTimeout(150);
      const tables = await page.locator('table').count();
      for (let t = 0; t < tables; t++) {
        const table = page.locator('table').nth(t);
        const heads = table.locator('thead th button');
        const n = await heads.count();
        for (let h = 0; h < n; h++) {
          const label = ((await heads.nth(h).innerText().catch(() => '')) || '').trim();
          const snap = () => table.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()));
          const before = await snap();
          if (before.length < 3 || new Set(before).size < 3) continue;
          checked++;
          await heads.nth(h).click(); const asc = await snap();
          await heads.nth(h).click(); const desc = await snap();
          await heads.nth(h).click(); // third click clears
          const same = JSON.stringify(asc) === JSON.stringify(desc);
          // the table can be paged: only the rows on show are compared, which still must differ between the two directions
          if (same) broken.push(`${portal} ${p} · table ${t + 1} · "${label}": rows did not change order`);
        }
      }
    }
    await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} });
    await ctx.clearCookies();
  }
  fs.writeFileSync(OUT, JSON.stringify({ checked, broken }, null, 1));
});

import { test } from '@playwright/test';
import fs from 'node:fs';
import { signIn } from './helpers.js';
import { ADMIN, FINANCE, STAFFP, TRANSPORT, LIBRARY, TEACHER, STUDENT } from './pages.js';

// Not part of the normal suite: run with AUDIT=1. Lists, per page and width, anything that sticks out of the screen or is clipped.
const LOGINS = [
  ['admin', 'admin@gps.test', 'Admin@12345', ADMIN], ['teacher', 'sharma@gps.test', 'Teach@12345', TEACHER], ['student', 'gps.adm20260001', 'Student@12345', STUDENT],
  ['finance', 'finance@gps.test', 'Finance@12345', FINANCE], ['library', 'library@gps.test', 'Library@12345', LIBRARY], ['transport', 'transport@gps.test', 'Transport@12345', TRANSPORT], ['staff', 'gps.s0001', 'Staff@12345', STAFFP],
];
const WIDTHS = (process.env.WIDTHS || '360,768').split(',').map(Number);
const OUT = process.env.AUDIT_OUT || './audit-out.json';

const probe = () => {
  const vw = document.documentElement.clientWidth;
  const found = [];
  const scrollable = (el) => { for (let n = el.parentElement; n; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''}`;
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    if ((r.right > vw + 1 || r.left < -1) && !scrollable(el)) found.push(`sticks out: ${name(el)} (${Math.round(r.left)}..${Math.round(r.right)} of ${vw}) "${(el.innerText || '').trim().slice(0, 40)}"`);
    if (['A', 'BUTTON'].includes(el.tagName) && (r.height < 32 || r.width < 32) && (el.innerText || el.getAttribute('aria-label'))) found.push(`small tap target: ${name(el)} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30)}"`);
    if (['hidden', 'clip'].includes(cs.overflowX) && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && !['IMG', 'SVG'].includes(el.tagName.toUpperCase()) && cs.textOverflow !== 'ellipsis') found.push(`clipped inside: ${name(el)} (${el.scrollWidth} in ${el.clientWidth})`);
  }
  for (const c of document.querySelectorAll('td, th')) {
    const r = c.getBoundingClientRect(); const t = (c.innerText || '').trim();
    const lh = parseFloat(getComputedStyle(c).lineHeight) || 20; const pad = parseFloat(getComputedStyle(c).paddingTop) * 2;
    if (r.width > 0 && t.length >= 6 && t.length <= 40 && r.height - pad > lh * 2.6 && !c.closest('[class*="sr-only"]')) found.push(`squeezed cell (${Math.round(r.width)}px, ${Math.round((r.height - pad) / lh)} lines): "${t.slice(0, 30)}"`);
  }
  const over = document.documentElement.scrollWidth - vw;
  if (over > 1) found.unshift(`PAGE scrolls sideways +${over}px`);
  return [...new Set(found)].slice(0, 12);
};

const SHOT_PAGES = new Set((process.env.SHOT_PAGES || '').split(',').filter(Boolean));
const SHOT_DIR = process.env.SHOT_DIR || './shots-mobile';

test('responsive audit', async ({ browser }) => {
  test.skip(!process.env.AUDIT, 'set AUDIT=1');
  test.setTimeout(3_000_000);
  const result = {};
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, hasTouch: w < 700 });
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto('/'); await page.waitForLoadState('networkidle');
    result[`${w} /`] = await page.evaluate(probe);
    if (SHOT_PAGES.size) { fs.mkdirSync(SHOT_DIR, { recursive: true }); await page.screenshot({ path: `${SHOT_DIR}/${w}-landing.png`, fullPage: true }); }
    for (const [portal, id, pw, pages] of LOGINS) {
      await page.goto(`/${portal}/login`); await page.waitForLoadState('networkidle');
      result[`${w} /${portal}/login`] = await page.evaluate(probe);
      await signIn(page, portal, id, pw);
      for (const p of pages) {
        await page.goto(p); await page.waitForLoadState('networkidle'); await page.waitForTimeout(120);
        if (SHOT_PAGES.has(p)) await page.screenshot({ path: `${SHOT_DIR}/${w}-${portal}-${p.replace(/\W+/g, '_')}.png`, fullPage: true });
        const f = await page.evaluate(probe);
        if (f.length) result[`${w} ${p}`] = f;
      }
      await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} });
      await ctx.clearCookies();
    }
    await ctx.close();
  }
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
});

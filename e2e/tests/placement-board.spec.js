import { test, expect } from '@playwright/test';
import { signIn, watch } from './helpers.js';

const API = process.env.API_URL || 'http://localhost:4010';
const login = async (loginId, password, portal) => (await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ loginId, password, portal }) })).json()).token;
const call = (token, method, path, body) => fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());

test('the office records which stream Class 10 students chose; it is saved and nobody is placed on a guess', async ({ page }) => {
  const problems = watch(page);
  const adm = await login('admin@gps.test', 'Admin@12345', 'admin');
  const years = await call(adm, 'GET', '/api/school/years');
  const cur = years.find((y) => y.isCurrent);
  const klass = async (name) => { const all = await call(adm, 'GET', '/api/school/classes'); return all.find((c) => c.name === name) || call(adm, 'POST', '/api/school/classes', { name }); };
  const c10 = await klass('Class 10'); const c11 = await klass('Class 11 Commerce'); await klass('Class 11 Medical');
  const next = await call(adm, 'POST', '/api/school/years', { name: '2031-2032 PB', startDate: '2031-04-01', endDate: '2032-03-31' });
  const s10 = await call(adm, 'POST', '/api/school/sections', { yearId: cur._id, classId: c10._id, name: 'P', capacity: 30 });
  await call(adm, 'POST', '/api/school/sections', { yearId: next._id, classId: c11._id, name: 'P', capacity: 30 });
  const kid = (name, dob, mail) => call(adm, 'POST', '/api/school/students', { name, dob, sectionId: s10._id, admissionDate: '2026-04-20', guardians: [{ name: `Parent of ${name}`, relationship: 'Father', phone: '9876500000', email: mail, isPrimary: true }] });
  await kid('Pooja Placement', '2011-04-04', 'pooja.pb@gps.test'); await kid('Qasim Placement', '2011-05-05', 'qasim.pb@gps.test');

  await signIn(page, 'admin', 'admin@gps.test', 'Admin@12345');
  await page.goto('/admin/promotion');
  await page.getByLabel('From academic year').selectOption({ label: `${cur.name} (current)` });
  await page.getByLabel('To academic year').selectOption({ label: '2031-2032 PB' });
  const card = page.locator('.card', { hasText: 'who chose what' });
  await expect(card).toBeVisible();
  await expect(card.getByText('Not decided: 2', { exact: false })).toBeVisible();

  // the student's choice of stream, then the section: saved at once
  await card.getByLabel('What Pooja Placement chose').selectOption({ label: 'Class 11 Commerce' });
  await expect(card.getByLabel('Section for Pooja Placement')).toBeVisible();
  await card.getByLabel('Section for Pooja Placement').selectOption({ index: 1 });
  await expect(card.getByText('Placed: 1')).toBeVisible();

  // it is a saved draft: still there after a reload
  await page.reload();
  await page.getByLabel('From academic year').selectOption({ label: `${cur.name} (current)` });
  await page.getByLabel('To academic year').selectOption({ label: '2031-2032 PB' });
  const again = page.locator('.card', { hasText: 'who chose what' });
  await again.getByRole('tab', { name: /^Placed/ }).click();
  await expect(again.getByText('Pooja Placement')).toBeVisible();
  await expect(again.getByText('Qasim Placement')).toHaveCount(0);

  // the preview does not guess for the other student
  await page.getByRole('checkbox', { name: 'Choose Class 10' }).check();
  await page.getByRole('button', { name: /^3\. Preview/ }).click();
  await expect(page.getByText(/students have not been placed in a stream and section yet/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Promote \d+ students/ })).toBeDisabled();
  expect(problems.filter((p) => !/HTTP 4\d\d/.test(p))).toEqual([]);
});

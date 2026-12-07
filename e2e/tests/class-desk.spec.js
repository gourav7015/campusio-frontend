import { test, expect } from '@playwright/test';
import { signIn, watch } from './helpers.js';

const API = process.env.API_URL || 'http://localhost:4010';
const login = async (loginId, password, portal) => (await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ loginId, password, portal }) })).json()).token;
const call = async (method, path, token, body) => (await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined })).json();

test('the class teacher numbers the class, switches a sign-in off and on, and moves a student; the office moves them back from its own screen', async ({ page }) => {
  const problems = watch(page);
  // Mr Sharma is the class teacher of 8-A
  await signIn(page, 'teacher', 'sharma@gps.test', 'Teach@12345');
  await page.getByRole('navigation', { name: 'Areas' }).getByRole('link', { name: 'My class' }).click();
  await page.getByRole('tab', { name: 'Manage class' }).click();
  await expect(page.getByRole('heading', { name: 'Roll numbers' })).toBeVisible();

  // how the class is numbered: choose, confirm, done
  await page.getByLabel('Number this class by').selectOption({ label: 'Name, A to Z' });
  await page.getByRole('button', { name: 'Number the class now' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Number the class' }).click();
  await expect(page.getByText(/roll numbers changed|already in that order/)).toBeVisible();
  await expect(page.getByText('Now: Name, A to Z')).toBeVisible();

  // a student's sign-in: off, then on again
  const first = page.getByRole('row').filter({ has: page.getByRole('checkbox', { name: /^Select / }) }).last(); // the last student: other specs use the first ones by name
  const who = (await first.getByRole('checkbox').getAttribute('aria-label')).replace('Select ', '');
  await first.getByRole('button', { name: 'Switch off' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Switch off' }).click();
  await expect(first.getByText('Switched off')).toBeVisible();
  await first.getByRole('button', { name: 'Switch on' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Switch on' }).click();
  await expect(first.getByText('Switched off')).toHaveCount(0);

  // the everyday details: correct the phone number and address; the date of birth is not on offer
  await first.getByRole('button', { name: 'Edit details' }).click();
  const ed = page.getByRole('dialog', { name: new RegExp(`^Edit details of ${who}`) });
  await expect(ed.getByLabel(/date of birth/i)).toHaveCount(0);
  await ed.getByLabel('Phone (optional)').fill('12');
  await ed.getByRole('button', { name: 'Save' }).click();
  await expect(ed.getByText(/^Please check: /)).toBeVisible();
  await ed.getByLabel('Phone (optional)').fill('9876512345');
  await ed.getByLabel('Address (optional)').fill('7 Garden Lane');
  await ed.getByRole('button', { name: 'Save' }).click();
  await expect(ed).toHaveCount(0);

  // pressing Move with nothing chosen says everything that is missing
  await page.getByRole('button', { name: 'Move students' }).click();
  const alert = page.getByRole('alert').filter({ hasText: 'The move cannot be made yet' });
  await expect(alert).toContainText('Tick the students to move');
  await expect(alert).toContainText('Choose the section they go to');
  await expect(alert).toContainText('Give a reason of at least 3 characters');

  // move one student to 8-B
  await first.getByRole('checkbox').check();
  await page.getByLabel('Section to move to').selectOption({ index: 1 });
  await page.getByLabel('Reason for the move').fill('Balancing the sections');
  await page.getByRole('button', { name: 'Move 1 student' }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 of 1 student moved from A to B' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: `Select ${who}` })).toHaveCount(0);

  // the office puts them back from the Students page
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await page.getByText('Sign out').click();
  await signIn(page, 'admin', 'admin@gps.test', 'Admin@12345');
  await page.goto('/admin/students');
  await page.getByRole('button', { name: 'Move students between sections' }).click();
  const dlg = page.getByRole('dialog', { name: 'Sections: move students and roll numbers' });
  const options = await dlg.getByLabel('Section', { exact: true }).locator('option').allTextContents();
  await dlg.getByLabel('Section', { exact: true }).selectOption({ label: options.find((o) => /Class 8 B/.test(o)) });
  const row = dlg.getByRole('row').filter({ has: page.getByRole('checkbox', { name: `Select ${who}` }) });
  await row.getByRole('checkbox').check();
  await dlg.getByLabel('Section to move to').selectOption({ index: 1 });
  await dlg.getByLabel('Reason for the move').fill('Back to the first section');
  await dlg.getByRole('button', { name: 'Move 1 student' }).click();
  await expect(dlg.getByRole('status').filter({ hasText: '1 of 1 student moved from B to A' })).toBeVisible();
  expect(problems.filter((p) => !p.includes('HTTP 40'))).toEqual([]);
});

test('every kind of request is on the Approvals page: teacher leave is approved from there', async ({ page }) => {
  const problems = watch(page);
  const teacher = await login('sharma@gps.test', 'Teach@12345', 'teacher');
  const monday = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() + 70 + (Date.now() % 20)); while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
  const made = await call('POST', '/api/teacher/leave', teacher, { leaveType: 'casual', startDate: monday, endDate: monday, reason: 'Family function' });
  expect(made._id).toBeTruthy();
  await signIn(page, 'admin', 'admin@gps.test', 'Admin@12345');
  await page.goto('/admin/approvals');
  await expect(page.getByText(/Teachers' leave \(\d+\)/)).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 'Rajesh Sharma' }).filter({ hasText: 'Family function' });
  await row.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Leave approved')).toBeVisible();
  // the kind filter knows about it, and the decided request stays on record
  await page.getByLabel('Kind').selectOption({ label: "Teachers' leave" });
  await page.getByLabel('Status').selectOption({ label: 'Approved' });
  await expect(page.getByRole('row').filter({ hasText: 'Family function' })).toContainText('Approved');
  expect(problems.filter((p) => !p.includes('HTTP 40'))).toEqual([]);
});

test('a form that is not right says what is wrong, in plain words', async ({ page }) => {
  const problems = watch(page);
  await signIn(page, 'admin', 'admin@gps.test', 'Admin@12345');
  await page.goto('/admin/designations');
  await page.getByRole('button', { name: /^\+ Add/ }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Save' }).click(); // nothing typed
  await expect(dlg.getByText(/^Please check: /)).toBeVisible();
  expect(problems.filter((p) => !p.includes('HTTP 40'))).toEqual([]);
});

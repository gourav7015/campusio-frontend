import { test, expect } from '@playwright/test';
import { signIn, watch } from './helpers.js';

const API = process.env.API_URL || 'http://localhost:4010';
const login = async (loginId, password, portal) => (await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ loginId, password, portal }) })).json()).token;
const call = (token, method, path, body) => fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());

test('a test the English teacher adds is seen by the class teacher, in the admin class and student file, and by the student', async ({ page }) => {
  const problems = watch(page);
  const eng = await login('gupta@gps.test', 'Teach@12345', 'teacher');
  const rows = await call(eng, 'GET', '/api/teacher/exams');
  const row = (Array.isArray(rows) ? rows : rows.rows || []).find((r) => r.className === 'Class 8' && r.section === 'A' && r.subject === 'English');
  const date = new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10);
  const made = await call(eng, 'POST', '/api/teacher/exams', { name: 'Reading Check', type: 'class_test', sectionId: row.sectionId, subjectId: row.subjectId, date, components: [{ label: 'Score', max: 20 }] });
  expect(made.exam?.name).toBe('Reading Check');

  // the class teacher (Mr Sharma teaches Maths): dashboard "Coming up", then the class page and a student's file
  await signIn(page, 'teacher', 'sharma@gps.test', 'Teach@12345');
  await expect(page.getByText(/Reading Check/).first()).toBeVisible();
  await page.goto('/teacher/my-class');
  await expect(page.getByText('Tests coming up and waiting for marks')).toBeVisible();
  await expect(page.getByText('Reading Check')).toBeVisible();
  await page.getByRole('tab', { name: 'Students' }).click();
  await page.getByRole('cell', { name: /Aarav Sharma/ }).first().click();
  await page.getByRole('tab', { name: /Exams/ }).click();
  await expect(page.getByText('Reading Check')).toBeVisible();

  // the admin: the class page and the student's file
  await page.context().clearCookies(); await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await signIn(page, 'admin', 'admin@gps.test', 'Admin@12345');
  const adm = await login('admin@gps.test', 'Admin@12345', 'admin');
  const aarav = (await call(adm, 'GET', '/api/school/students?search=Aarav')).items?.find((x) => /Aarav Sharma/.test(x.name));
  await page.goto(`/admin/students/${aarav._id}`);
  await page.getByRole('tab', { name: 'Exams and marks' }).click();
  await expect(page.getByText('Reading Check')).toBeVisible();

  // the student
  await page.context().clearCookies(); await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await signIn(page, 'student', 'gps.adm20260001', 'Student@12345');
  await expect(page.getByText(/Reading Check/).first()).toBeVisible();
  expect(problems, problems.join('\n')).toEqual([]);
});

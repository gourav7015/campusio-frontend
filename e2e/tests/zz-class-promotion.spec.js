import { test, expect } from '@playwright/test';
import { signIn, watch } from './helpers.js';

// runs last: it creates the next academic year and moves the whole school into it
test('the office moves the whole school to the next session in one go; the old session closes and the new one becomes current', async ({ page }) => {
  const problems = watch(page);
  await signIn(page, 'admin', 'admin@gps.test', 'Admin@12345');

  // the class teacher has no promotion page: moving the school is a decision of the office
  await expect(page.getByRole('link', { name: 'Move my class on' })).toHaveCount(0);

  // the next session, with its sections and subjects
  await page.goto('/admin/promotion');
  await page.getByRole('button', { name: '+ Create next year' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('2027-2028 B'); // its own name: earlier specs may have left a plain 2027-2028 behind
  await page.getByRole('dialog').getByRole('button', { name: /^Create/ }).click();
  await page.getByLabel('Moving into').selectOption({ label: '2027-2028 B' });
  await expect(page.getByText(/Is 2027-2028 B set up for the classes\?/)).toBeVisible();

  // there is no choosing of classes any more: one preview covers every class of the school
  await expect(page.getByText('2. Which classes')).toHaveCount(0);
  await page.getByRole('button', { name: /^2\. Preview the move/ }).click();
  await expect(page.getByText('What happens to each class')).toBeVisible();
  const perClass = page.locator('.card', { hasText: 'What happens to each class' });
  await expect(perClass.getByRole('row', { name: /^Class 7 / })).toBeVisible();
  await expect(perClass.getByRole('row', { name: /^Class 6 / })).toBeVisible();
  // the destination sections say which session they are in
  await expect(page.locator('select[aria-label^="Section for "] option', { hasText: '(2027-2028 B)' }).first()).toBeAttached();
  // the next session has its sections and subjects but no teachers yet: the office has to confirm on purpose
  await expect(page.getByText('The next session is not fully set up for these classes')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Move everyone to/ })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Move anyway/ }).check();
  await page.getByRole('button', { name: /^Move everyone to/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Move|Confirm|Yes/ }).last().click();
  await expect(page.getByText(/The whole school moved from/)).toBeVisible();

  // the old session is closed and the new one is current
  await page.goto('/admin/years');
  await expect(page.getByRole('row').filter({ hasText: '2027-2028 B' })).toContainText('Current');
  await expect(page.getByRole('row').filter({ hasText: /^.*2026-2027/ }).first()).toContainText(/closed/i);
  expect(problems.filter((p) => !/HTTP 4\d\d/.test(p))).toEqual([]);
});

import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: '360', width: 360, height: 800 },
  { name: '768', width: 768, height: 1024 },
  { name: '1440', width: 1440, height: 900 },
] as const;

const ROLES = [
  { name: 'customer', label: 'Customer' },
  { name: 'restaurant', label: 'Restaurant' },
  { name: 'rider', label: 'Rider' },
  { name: 'admin', label: 'Admin' },
] as const;

for (const theme of ['light', 'dark'] as const) {
  test.describe(`baseline screenshots (${theme})`, () => {
    for (const vp of VIEWPORTS) {
      test(`captures login and all roles at ${vp.name} (${theme})`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.addInitScript((t) => {
          localStorage.setItem('tomato.theme', t);
        }, theme);

        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'Tomato' })).toBeVisible();
        await page.screenshot({ path: `docs/design/shots/baseline-login-${vp.name}-${theme}.png` });

        for (const role of ROLES) {
          await page.goto('/');
          await page.evaluate(() => sessionStorage.clear());
          await page.reload();
          await page.getByRole('button', { name: role.label, exact: true }).click();
          await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
          await page.waitForTimeout(400);
          await page.screenshot({
            path: `docs/design/shots/baseline-${role.name}-${vp.name}-${theme}.png`,
          });
        }
      });
    }
  });
}

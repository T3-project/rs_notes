import { test as base } from '@playwright/test';
export { expect, type Download, type Locator, type Page } from '@playwright/test';

// Exercise the existing Vietnamese flows independently of the installation default.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      if (!localStorage.getItem('rs_notes.language')) localStorage.setItem('rs_notes.language', 'vi');
    });
    await use(page);
  },
});

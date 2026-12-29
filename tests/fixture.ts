import { test as base } from '@playwright/test';
import { initialWorkspace } from './seed';
export { expect, type Download, type Locator, type Page } from '@playwright/test';

export function withLibrary(language: 'vi' | 'en') {
  return base.extend({
    page: async ({ page }, use) => {
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.addInitScript(({language, snapshot}) => {
        if (!localStorage.getItem('notes.workspace.v2')) localStorage.setItem('notes.workspace.v2', snapshot);
        if (!localStorage.getItem('notes.language.v2')) localStorage.setItem('notes.language.v2', language);
      }, {language, snapshot:JSON.stringify(initialWorkspace(language))});
      await use(page);
    },
  });
}
export const test = withLibrary('en');

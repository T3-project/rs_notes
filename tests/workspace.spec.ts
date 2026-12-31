import { test, expect, type Page } from './fixture';

const settings = (page: Page) => page.locator('.settings-button');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('English and Pleiades are defaults, language changes preserve notes and the live editor', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByLabel('Note title')).toHaveText('A quiet space for ideas');
  const accent = () => page.locator('html').evaluate(el => getComputedStyle(el).getPropertyValue('--p-accent').trim());
  await expect.poll(accent).toBe('#bdabff');
  await page.locator('.folder-items .nav-item').first().click();
  await button(page, 'New note (Ctrl+N)').click();
  const editor = page.getByRole('textbox', { name: 'Note content' });
  const original = await editor.elementHandle();
  await expect(editor.locator('p')).toHaveAttribute('data-placeholder', 'A new idea starts here…');
  await page.getByLabel('Note title').fill('Giữ nguyên tên');
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('radio', { name: 'Pleiades' })).toBeChecked();
  await button(page, 'Light theme').click();
  await expect.poll(accent).toBe('#6146cc');
  await button(page, 'Tiếng Việt').click();
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Cài đặt');
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('textbox', { name: 'Nội dung ghi chú' }).locator('p')).toHaveAttribute('data-placeholder', 'Một ý tưởng mới bắt đầu từ đây…');
  expect(await original!.evaluate(el => el.isConnected)).toBe(true);
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.reload();
  await expect(page.getByLabel('Tiêu đề ghi chú')).toBeVisible();
  await page.locator('.note-card').filter({ hasText: 'Giữ nguyên tên' }).click();
  await expect(page.getByLabel('Tiêu đề ghi chú')).toHaveText('Giữ nguyên tên');
  await page.keyboard.press('Control+,');
  await button(page, 'English').click();
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Settings');
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Note title')).toHaveText('Giữ nguyên tên');
});

test('an existing Amber preference remains selected', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('notes.preferences.v2', JSON.stringify({ accent: 'amber' })));
  await page.goto('/');
  await expect(page.locator('.editor-title')).toBeVisible();
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('radio', { name: 'Amber' })).toBeChecked();
});

test('search stays centered and controls stay in their corners across layout and zoom changes', async ({ page }) => {
  await page.goto('/');
  const check = async () => {
    const frame = (await page.locator('.window-frame').boundingBox())!;
    const search = (await page.locator('.search-field').boundingBox())!;
    expect(Math.abs(search.x + search.width / 2 - frame.width / 2)).toBeLessThan(1);
    if (await page.locator('#notes-panel').evaluate(el => el.inert)) {
      const gear = (await settings(page).boundingBox())!;
      expect(gear.y + gear.height).toBeLessThanOrEqual((await page.locator('.editor-toolbar').boundingBox())!.y);
    } else {
      await expect(settings(page)).toHaveCount(0);
    }
    const navigation = (await page.locator('.document-navigation').boundingBox())!;
    expect(search.x).toBeGreaterThanOrEqual(navigation.x + navigation.width - 1);
  };
  await expect(page.locator('.editor-title')).toBeVisible();
  await check();
  const controls = (await page.getByRole('group', { name: 'Window controls' }).boundingBox())!;
  const toggle = (await button(page, 'Hide folders').boundingBox())!;
  expect(controls.x).toBeGreaterThan(toggle.x + toggle.width);
  await button(page, 'Hide folders').click();
  await check();
  const toolbar = page.locator('.rich-editor .editor-toolbar');
  await toolbar.getByRole('button', { name: 'Focus mode', exact: true }).click();
  await check();
  await toolbar.getByRole('button', { name: 'Exit focus mode' }).click();
  await page.setViewportSize({ width: 720, height: 480 });
  await check();
  for (let n = 0; n < 3; n++) await page.keyboard.press('Control+=');
  await expect(button(page, 'Browse folders')).toBeVisible();
  await check();
});

test('both columns slide, become inert when closed, and honor reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => localStorage.setItem('notes.preferences.v2', JSON.stringify({ folders: false })));
  await page.goto('/');
  const folder = page.locator('#folder-panel');
  const list = page.locator('#notes-panel');
  await expect(folder).toBeHidden();
  await page.evaluate(() => {
    document.addEventListener('transitionrun', event => {
      const target = event.target as HTMLElement;
      if (event.propertyName === 'margin-left') target.dataset.slides = String(Number(target.dataset.slides ?? 0) + 1);
    });
  });
  await button(page, 'Show folders').click();
  await expect(folder).toHaveAttribute('data-slides', '1');
  await expect(folder).toHaveCSS('margin-left', '0px');
  await button(page, 'Focus mode').click();
  await expect(folder).toHaveAttribute('data-slides', '2');
  await expect(list).toHaveAttribute('data-slides', '1');
  await expect(list).toBeHidden();
  await expect(list).toHaveAttribute('inert', '');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button(page, 'Exit focus mode').click();
  await expect(list).toHaveCSS('transition-duration', '0s');
  await expect(folder).toHaveCSS('transition-duration', '0s');
  await expect(folder).toHaveCSS('margin-left', '0px');
  await expect(list).toHaveCSS('margin-left', '0px');
});

test('large libraries keep 90px rows and selection across unmounted rows', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Note title')).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('notes.demo.v3'))).toBeTruthy();
  await page.evaluate(() => {
    const key = 'notes.demo.v3';
    const data = JSON.parse(localStorage.getItem(key)!);
    data.notes = Array.from({ length: 500 }, (_, i) => ({
      ...data.notes[0], id: 'note-' + i, title: 'Entry ' + i, pinned: false, archivedAt: null,
    }));
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const list = page.locator('.notes-scroll');
  await expect(list).toHaveAttribute('data-count', '500');
  await expect(list.locator('.card-folder svg').first()).toBeVisible();
  await expect(list.locator('.note-group').first()).toHaveCSS('height', '90px');
  expect(await list.locator('.note-row').count()).toBeLessThan(100);
  await list.locator('.note-card').first().click();
  await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const last = list.locator('.note-card').filter({ hasText: 'Entry 499' });
  await expect(last).toBeInViewport();
  await last.click({ modifiers: ['Shift'] });
  await expect(list.locator('.note-card:not(.selected)')).toHaveCount(0);
});

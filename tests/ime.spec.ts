import { test, expect } from '@playwright/test';

// Synthetic KeyboardEvents only test the app's own shortcut guard. They do not
// simulate Fcitx, native GTK preedit, or a full browser IME composition session.
test('folder dialog leaves IME cancellation keys alone but closes on ordinary Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Hiện thư mục', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm thư mục', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Một thư mục mới', exact: true });
  const input = page.getByRole('textbox', { name: 'Tên thư mục', exact: true });
  await input.fill('Ý tưởng riêng');

  const composingPrevented = await input.evaluate(element => {
    const event = new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', bubbles: true, cancelable: true,
      isComposing: true,
    });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(composingPrevented).toBe(false);
  await expect(dialog).toBeVisible();
  await expect(input).toHaveValue('Ý tưởng riêng');
  await expect(input).toBeFocused();

  const legacyPrevented = await input.evaluate(element => {
    const event = new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', keyCode: 229,
      bubbles: true, cancelable: true, isComposing: false,
    });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(legacyPrevented).toBe(false);
  await expect(dialog).toBeVisible();
  await expect(input).toHaveValue('Ý tưởng riêng');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Thêm thư mục', exact: true })).toBeFocused();
});

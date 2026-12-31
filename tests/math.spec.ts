import { test, expect, type Page } from './vietnamese';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const formula = async (page: Page) => {
  await button(page, 'Chèn nhanh').click();
  await page.getByRole('menuitem', {name: 'Toán học'}).click();
  await button(page, 'Công thức').click();
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.editor-title')).toBeVisible();
  await page.keyboard.press('Control+n');
  await page.locator('.editor-title').fill('Toán học thử');
  await page.locator('.moc-document').click();
});

test('symbols replace a selection and leave the caret ready for typing', async ({ page }) => {
  await page.keyboard.type('aX');
  await page.keyboard.press('Shift+ArrowLeft');
  await button(page, 'Chèn nhanh').click();
  await page.getByRole('menuitem', {name: 'Toán học'}).click();
  await button(page, 'So sánh').click();
  await button(page, '≤').click();
  await page.keyboard.type('b');
  await expect(page.locator('.moc-document')).toHaveText('a≤b');
  await button(page, 'Chèn nhanh').click();
  await page.getByRole('menuitem', {name: 'Toán học'}).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.math-dialog')).toHaveCount(0);
  await expect(page.locator('.moc-document')).toBeFocused();
});

test('inline math previews, validates, edits on double-click and survives a reload', async ({ page }) => {
  await page.keyboard.type('A ');
  await formula(page);
  const field = page.getByLabel('LaTeX', { exact: true });
  await field.fill('\\frac{');
  await expect(button(page, 'Chèn công thức')).toBeDisabled();
  await field.fill('');
  await button(page, 'Phân số').click();
  await expect(field).toHaveValue('\\frac{a}{b}');
  await expect(page.locator('.math-preview .katex')).toBeVisible();
  await page.keyboard.press('Control+Enter');
  const node = page.locator('[data-formula="inline"]');
  await expect(node.locator('.katex')).toBeVisible();
  await page.keyboard.type(' B');
  await expect(page.locator('.moc-document p').first()).toHaveText(/ B$/);
  await node.dblclick();
  await expect(field).toHaveValue('\\frac{a}{b}');
  await field.fill('x^2');
  await button(page, 'Cập nhật').click();
  await expect(node.locator('annotation')).toHaveText('x^2');
  await page.keyboard.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.reload();
  await page.locator('.note-card').filter({ hasText: 'Toán học thử' }).first().click();
  await expect(node.locator('annotation')).toHaveText('x^2');
});

test('each template renders and Escape leaves the document unchanged', async ({ page }) => {
  await page.keyboard.type('Before');
  await formula(page);
  const snippets = page.locator('.math-snippets button');
  await expect(snippets).toHaveCount(12);
  for (const snippet of await snippets.all()) {
    await page.locator('#math-source').fill('');
    await snippet.click();
    await expect(page.locator('.math-preview .katex')).toBeVisible();
    await expect(button(page, 'Chèn công thức')).toBeEnabled();
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.moc-document')).toHaveText('Before');
});

test('display math, context menu, undo, and a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 620 });
  await formula(page);
  await button(page, 'Dòng riêng').click();
  await button(page, 'Tích phân').click();
  await expect(page.locator('.math-preview .katex-display')).toBeVisible();
  await button(page, 'Chèn công thức').click();
  const block = page.locator('[data-formula="block"]');
  await expect(block.locator('.katex-display')).toBeVisible();
  await block.click({ button: 'right' });
  await page.getByText('Sửa công thức', { exact: true }).click();
  await button(page, 'Trong dòng').click();
  await button(page, 'Cập nhật').click();
  await expect(page.locator('[data-formula="inline"] .katex')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(block).toBeVisible();
});

test('typing after a display formula preserves it in its own paragraph', async ({ page }) => {
  await formula(page);
  await button(page, 'Dòng riêng').click();
  await page.locator('#math-source').fill('x+y');
  await button(page, 'Chèn công thức').click();
  await page.keyboard.type('Next');
  await expect(page.locator('[data-formula="block"] + p')).toHaveText('Next');
});

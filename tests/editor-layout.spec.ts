import { expect, test, type Page } from './vietnamese';

async function expectMenuFits(page: Page, label: string, menuName: string) {
  await page.getByRole('button', { name: label, exact: true }).click();
  const menu = page.getByRole('menu', { name: menuName, exact: true });
  await expect(menu).toBeVisible();
  const bounds = await menu.boundingBox();
  const viewport = page.viewportSize()!;
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
}

test('compact editor menus stay inside a short narrow window with folders and in focus mode', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 480 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Chọn thư mục', exact: true })).toBeVisible();
  await expectMenuFits(page, 'Kiểu văn bản', 'Kiểu văn bản');
  await expectMenuFits(page, 'Bảng', 'Thao tác bảng');
  await page.getByRole('button', { name: 'Chế độ tập trung', exact: true }).click();
  await expectMenuFits(page, 'Kiểu văn bản', 'Kiểu văn bản');
  await expectMenuFits(page, 'Bảng', 'Thao tác bảng');
});

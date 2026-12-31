import { test, expect, type Locator, type Page } from './vietnamese';

const menu = (page: Page) => page.locator('.diagram-context [role="menu"]');
const item = (page: Page, name: string) => menu(page).getByRole('menuitem', { name, exact: true });
const stage = (page: Page) => page.locator('.diagram-stage');
const object = (page: Page, i: number) => stage(page).locator('.diagram-svg [data-index="' + i + '"]');
const right = { button: 'right' } as const;
async function insert(page: Page, x: number, y: number, kind = 'Chữ nhật') {
  await stage(page).click({ ...right, position: { x, y } });
  await expect(page.locator('.action-menu')).toHaveCount(1);
  await item(page, 'Chèn hình').click();
  await item(page, kind).click();
}
async function clickWire(page: Page, wire: Locator) {
  const pos = await wire.evaluate((p) => {
    const path = p as SVGPathElement;
    const point = path.getPointAtLength(path.getTotalLength() * 0.24).matrixTransform(path.getScreenCTM()!);
    return { x: point.x, y: point.y };
  });
  await page.mouse.click(pos.x, pos.y, right);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.editor-title')).toBeVisible();
  await page.keyboard.press('Control+n');
  await page.locator('.editor-title').fill('Sơ đồ có menu');
  await page.locator('.moc-document').click();
  await page.getByRole('button', { name: 'Chèn nhanh' }).click();
  await page.getByRole('menuitem', { name: 'Sơ đồ' }).click();
  await expect(page.locator('.diagram-tools')).toBeVisible();
});

test('context menu creates, relabels and replaces shapes, clipboard pastes at cursor', async ({ page }) => {
  await insert(page, 100, 82, 'Hình thoi');
  const first = object(page, 0);
  await first.click(right);
  await item(page, 'Sửa nhãn').click();
  await page.locator('.diagram-label textarea').fill('Xác nhận');
  await page.locator('.diagram-label button[type=submit]').click();
  await first.click(right);
  await item(page, 'Đổi hình').click();
  await item(page, 'Chữ nhật').click();
  await expect(first.locator('rect')).toHaveCount(1);
  await expect(first).toContainText('Xác nhận');
  await first.click(right);
  await item(page, 'Sao chép').click();
  await stage(page).click({ ...right, position: { x: 280, y: 88 } });
  await item(page, 'Dán tại đây').click();
  const copy = object(page, 1);
  await expect(copy).toContainText('Xác nhận');
  const bounds = (await copy.boundingBox())!;
  const left = (await stage(page).boundingBox())!.x;
  expect(Math.abs(bounds.x + bounds.width / 2 - left - 280)).toBeLessThan(2);
  await copy.click(right);
  await item(page, 'Xóa').click();
  await expect(copy).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(copy).toBeVisible();
});

test('right click connects two nodes, reverses an arrow and changes routing', async ({ page }) => {
  await insert(page, 99, 70);
  await insert(page, 300, 128, 'Hình thoi');
  await object(page, 0).click(right);
  await item(page, 'Nối đến…').click();
  await object(page, 1).click();
  const edge = object(page, 2);
  await expect(edge).toBeVisible();
  const wire = edge.locator('path[stroke=transparent]');
  await clickWire(page, wire);
  await item(page, 'Đảo chiều mũi tên').click();
  await expect(edge.locator('g[transform]').first().locator('path')).toHaveCount(1);
  await clickWire(page, wire);
  await item(page, 'Kiểu nối').click();
  await item(page, 'Cong').click();
  await expect(wire).toHaveAttribute('d', /L.*L.*L.*L/);
  await clickWire(page, wire);
  await item(page, 'Thêm điểm uốn tại đây').click();
  const handle = stage(page).locator('[data-part=bend0]');
  await handle.click(right);
  await item(page, 'Bỏ điểm uốn').click();
  await page.getByRole('button', { name: 'Xong', exact: true }).click();
  await page.keyboard.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.reload();
  await page.locator('.note-card').filter({ hasText: 'Sơ đồ có menu' }).first().click();
  await expect(wire).toHaveAttribute('d', /L.*L.*L.*L/);
  await object(page, 0).click(right);
  await expect(item(page, 'Sửa nhãn')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(page.locator('.diagram-tools')).toBeVisible();
});

test('secondary click preserves a selection, grouping and keyboard movement work', async ({ page }) => {
  await insert(page, 106, 78);
  await object(page, 0).click(right);
  await item(page, 'Thêm hình nối tiếp').click();
  await item(page, 'Hình thoi').click();
  await expect(object(page, 2)).toBeVisible();
  await page.keyboard.press('Control+a');
  await object(page, 0).click(right);
  await item(page, 'Gom nhóm').click();
  await stage(page).click({ position: { x: 280, y: 85 } });
  await object(page, 2).click(right);
  await expect(item(page, 'Tách nhóm')).toBeVisible();
  await page.keyboard.press('Escape');
  const x = (await object(page, 0).boundingBox())!.x;
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => (await object(page, 0).boundingBox())!.x).toBeGreaterThan(x);
  await page.keyboard.press('Shift+F10');
  await item(page, 'Tách nhóm').click();
  await object(page, 0).click();
  await page.keyboard.press('Delete');
  await expect(stage(page).locator('.diagram-svg [data-index]')).toHaveCount(2);
});

test('free connectors take a shape at their tip, and the menu fits at the edge of a small window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 520 });
  const canvas = stage(page);
  await canvas.click({ ...right, position: { x: 70, y: 44 } });
  await item(page, 'Nối từ đây').click();
  await canvas.click({ position: { x: 74, y: 135 } });
  const wire = object(page, 0).locator('path[stroke=transparent]');
  await expect(wire).toHaveAttribute('d', /^M/);
  await clickWire(page, wire);
  await item(page, 'Gắn hình vào cuối').click();
  await item(page, 'Hình thoi').click();
  await expect(object(page, 1).locator('polygon')).toHaveCount(1);
  await object(page, 1).click(right);
  await item(page, 'Kiểu dáng').click();
  await item(page, 'Xanh lá').click();
  await expect(object(page, 1)).toHaveAttribute('stroke', '#176b52');
  const size = (await canvas.boundingBox())!;
  await canvas.click({ ...right, position: { x: size.width - 12, y: size.height - 12 } });
  await expect(item(page, 'Chèn hình')).toBeVisible();
  const bounds = (await menu(page).boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(760);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(520);
  await page.keyboard.press('Escape');
  await expect(menu(page)).not.toBeVisible();
  await expect(page.locator('.diagram-tools')).toBeVisible();
});

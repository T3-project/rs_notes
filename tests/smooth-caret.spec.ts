import { expect, test, type Page } from '@playwright/test';
import type { Editor } from '@tiptap/core';

const body = (page: Page) => page.getByRole('textbox', { name: 'Nội dung ghi chú', exact: true });
const caret = (page: Page) => page.locator('.editor-smooth-caret');

async function expectNativeCaret(page: Page) {
  await expect(caret(page)).toBeHidden();
  await expect(page.locator('.editor-page-scroll')).not.toHaveClass(/smooth-caret-active/);
  expect(await body(page).evaluate(element => getComputedStyle(element).caretColor)).not.toBe('rgba(0, 0, 0, 0)');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Ghi chú mới (Ctrl+N)', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tiêu đề ghi chú', exact: true }).fill('Thử con trỏ');
  await body(page).fill('Một trang ghi chú của tôi');
  await page.keyboard.press('End');
  await expect(body(page)).toBeFocused();
});

test('caret follows collapsed text selections without changing text or the document selection', async ({ page }) => {
  await expect(caret(page)).toBeVisible();
  await expect(page.locator('.editor-page-scroll')).toHaveClass(/smooth-caret-active/);
  await expect(body(page)).toHaveCSS('font-weight', '550');
  const before = await caret(page).boundingBox();
  // Avoid ProseMirror's independent <200ms focus-recovery heuristic for Home
  // at document start; ordinary word navigation still exercises real input.
  await page.keyboard.press('Control+ArrowLeft');
  await page.keyboard.press('Control+ArrowLeft');
  await expect.poll(async () => (await caret(page).boundingBox())?.x ?? Infinity).toBeLessThan(before!.x - 20);
  await expect(caret(page)).toHaveCSS('transition-duration', '0.15s, 0.15s');

  await page.keyboard.insertText('riêng ');
  await expect(body(page)).toHaveText('Một trang ghi chú riêng của tôi');
  await expect(caret(page)).toHaveAttribute('data-animate', 'true');
  await expect.poll(async () => caret(page).evaluate(element => {
    const selection = document.getSelection();
    if (!selection?.isCollapsed || !selection.rangeCount) return null;
    const native = selection.getRangeAt(0).getBoundingClientRect();
    const visual = element.getBoundingClientRect();
    return Math.abs(visual.left - native.left);
  })).toBeLessThan(2);

  await page.keyboard.press('Shift+ArrowRight');
  await expectNativeCaret(page);
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('c');
  await page.keyboard.press('ArrowLeft');
  await expect(caret(page)).toBeVisible();
  await expect(body(page)).toHaveText('Một trang ghi chú riêng của tôi');
});

test('continuous typing stays immediate while the caret follows and catches up', async ({ page }) => {
  await expect(caret(page)).toBeVisible();
  await body(page).evaluate(element => {
    const samples: { target: number; visual: number }[] = [];
    Object.assign(window, { __caretMotionSamples: samples });
    element.addEventListener('input', () => {
      requestAnimationFrame(() => {
        const visual = document.querySelector<HTMLElement>('.editor-smooth-caret');
        const selection = document.getSelection();
        if (!visual || visual.hidden || !selection?.isCollapsed || !selection.rangeCount) return;
        samples.push({
          target: selection.getRangeAt(0).getBoundingClientRect().left,
          visual: visual.getBoundingClientRect().left,
        });
      });
    });
  });

  await page.keyboard.type('abcdefghijkl', { delay: 24 });
  await expect(body(page)).toHaveText('Một trang ghi chú của tôiabcdefghijkl');
  const samples = await page.evaluate(() => (
    window as unknown as { __caretMotionSamples: { target: number; visual: number }[] }
  ).__caretMotionSamples);
  expect(samples.some(sample => sample.target - sample.visual > 2)).toBe(true);
  expect(samples.every(sample => sample.visual <= sample.target + 2)).toBe(true);
  await expect(caret(page)).toHaveAttribute('data-animate', 'true');
  await expect.poll(async () => caret(page).evaluate(element => {
    const selection = document.getSelection();
    if ((element as HTMLElement).hidden || !selection?.isCollapsed || !selection.rangeCount) return Infinity;
    const native = selection.getRangeAt(0).getBoundingClientRect();
    const visual = element.getBoundingClientRect();
    return Math.max(Math.abs(visual.left - native.left), Math.abs(visual.top - native.top));
  })).toBeLessThan(2);
});

// Synthetic events test only our visual fallback. They do not reproduce Fcitx,
// GTK preedit or a compositor's real focus transfer on Wayland.
test('composition and legacy key 229 immediately restore the native caret and leave input alone', async ({ page }) => {
  await expect(caret(page)).toBeVisible();
  const composition = await body(page).evaluate(element => {
    const event = new CompositionEvent('compositionstart', { bubbles: true, cancelable: true, data: 'chào' });
    element.dispatchEvent(event);
    return { prevented: event.defaultPrevented, native: !element.closest('.editor-page-scroll')!.classList.contains('smooth-caret-active') };
  });
  expect(composition).toEqual({ prevented: false, native: true });
  await expectNativeCaret(page);
  await body(page).evaluate(element => element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' })));
  await expect(caret(page)).toBeVisible();

  const legacy = await body(page).evaluate(element => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Unidentified', keyCode: 229 });
    element.dispatchEvent(event);
    return { prevented: event.defaultPrevented, native: !element.closest('.editor-page-scroll')!.classList.contains('smooth-caret-active') };
  });
  expect(legacy).toEqual({ prevented: false, native: true });
  await expectNativeCaret(page);
  await body(page).evaluate(element => element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', isComposing: false })));
  await expect(caret(page)).toBeVisible();
  await expect(body(page)).toHaveText('Một trang ghi chú của tôi');
});

test('window focus loss, reduced motion and note switching discard the overlay safely', async ({ page }) => {
  await expect(caret(page)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expectNativeCaret(page);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(caret(page)).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expectNativeCaret(page);
  await page.keyboard.insertText(' vẫn còn');
  await expect(body(page)).toHaveText('Một trang ghi chú của tôi vẫn còn');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(caret(page)).toBeVisible();

  const oldScroller = await page.locator('.editor-page-scroll').elementHandle();
  await page.getByRole('button', { name: 'Ghi chú mới (Ctrl+N)', exact: true }).click();
  expect(await oldScroller!.evaluate(element => element.classList.contains('smooth-caret-active'))).toBe(false);
  await expect(caret(page)).toHaveCount(1);
  await expectNativeCaret(page);
  await body(page).fill('Ghi chú thứ hai');
  await page.keyboard.press('End');
  await expect(caret(page)).toBeVisible();
});

test('scrolling clips the caret and trash documents keep native rendering', async ({ page }) => {
  await body(page).fill(Array.from({ length: 60 }, (_, i) => `Dòng ghi chú ${i + 1}`).join('\n'));
  await body(page).evaluate(element => {
    const editor = (element as HTMLElement & { editor: Editor }).editor;
    editor.chain().setTextSelection(1).scrollIntoView().run();
  });
  await expect(caret(page)).toBeVisible();
  await page.locator('.editor-page-scroll').evaluate(element => element.scrollTo({ top: 500, behavior: 'instant' }));
  await expectNativeCaret(page);
  await page.locator('.editor-page-scroll').evaluate(element => element.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(caret(page)).toBeVisible();

  await page.getByRole('button', { name: 'Thao tác ghi chú', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Chuyển vào thùng rác', exact: true }).click();
  await page.getByRole('button', { name: 'Hiện thư mục', exact: true }).click();
  await page.getByRole('complementary', { name: 'Thư mục' }).getByRole('button', { name: /^Thùng rác/ }).click();
  await page.getByRole('button', { name: /^Thử con trỏ(?:\s|$)/ }).click();
  await expect(body(page)).toHaveAttribute('contenteditable', 'false');
  await expectNativeCaret(page);
});

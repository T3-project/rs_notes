import { expect, test, type Page } from './vietnamese';
import type { Editor } from '@tiptap/core';

const body = (page: Page) => page.getByRole('textbox', { name: 'Nội dung ghi chú', exact: true });
const caret = (page: Page) => page.locator('.editor-smooth-caret');

async function expectNativeCaret(page: Page) {
  await expect(caret(page)).toBeHidden();
  await expect(page.locator('.editor-page-scroll')).not.toHaveClass(/smooth-caret-active/);
  expect(await body(page).evaluate(element => getComputedStyle(element).caretColor)).not.toBe('rgba(0, 0, 0, 0)');
}

async function expectCaretAtSelection(page: Page) {
  await expect.poll(async () => caret(page).evaluate(element => {
    const selection = document.getSelection();
    if (!selection?.isCollapsed || !selection.rangeCount) return null;
    const native = selection.getRangeAt(0).getBoundingClientRect();
    const visual = element.getBoundingClientRect();
    return Math.abs(visual.left - native.left);
  })).toBeLessThan(2);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.locator('.folder-items .nav-item').first().click();
  await page.getByRole('button', { name: 'Ghi chú mới (Ctrl+N)', exact: true }).click();
  const title = page.getByRole('textbox', { name: 'Tiêu đề ghi chú', exact: true });
  await expect(title).toBeFocused();
  await title.fill('Thử con trỏ');
  await body(page).fill('Một trang ghi chú của tôi');
  await page.keyboard.press('End');
  await expect(body(page)).toBeFocused();
});

test('caret follows collapsed text selections without changing text or the document selection', async ({ page }) => {
  await expect(caret(page)).toBeVisible();
  await expect(page.locator('.editor-page-scroll')).toHaveClass(/smooth-caret-active/);
  await expect(body(page)).toHaveCSS('font-weight', '400');
  // End can leave the overlay gliding toward the native selection.
  await expectCaretAtSelection(page);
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
  await expectCaretAtSelection(page);

  await page.keyboard.press('Shift+ArrowRight');
  await expectNativeCaret(page);
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('c');
  await page.keyboard.press('ArrowLeft');
  await expect(caret(page)).toBeVisible();
  await expect(body(page)).toHaveText('Một trang ghi chú riêng của tôi');
});

test('idle blink yields to typing and stops when the editor loses focus', async ({ page }) => {
  const visual = caret(page);
  await expect(visual).toHaveCSS('animation-name', 'none');
  await expect(visual).toHaveCSS('opacity', '0');
  await expect(visual).toHaveCSS('opacity', '1');
  await expect(visual).toHaveCSS('opacity', '0');
  await page.keyboard.insertText('!');
  await expect(visual).toHaveCSS('opacity', '1');
  await expectCaretAtSelection(page);
  await body(page).blur();
  await expectNativeCaret(page);
  await expect(visual).toHaveAttribute('data-blink-off', 'false');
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

// Synthetic events verify only that the visual layer leaves input alone; the
// following CDP cases exercise the browser's real composition editing path.
test('composition metadata and legacy key 229 do not cancel input or discard a usable native caret', async ({ page }) => {
  await expect(caret(page)).toBeVisible();
  const composition = await body(page).evaluate(element => {
    const event = new CompositionEvent('compositionstart', { bubbles: true, cancelable: true, data: 'chào' });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(composition).toBe(false);
  await expect(caret(page)).toBeVisible();
  await body(page).evaluate(element => element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' })));
  await expect(caret(page)).toBeVisible();

  const legacy = await body(page).evaluate(element => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Unidentified', keyCode: 229 });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(legacy).toBe(false);
  await expect(caret(page)).toBeVisible();
  await body(page).evaluate(element => element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', isComposing: false })));
  await expect(caret(page)).toBeVisible();
  await expect(body(page)).toHaveText('Một trang ghi chú của tôi');
});

async function expectCaretAtNativeSelection(page: Page) {
  await expect(caret(page)).toBeVisible();
  await expect.poll(() => caret(page).evaluate(element => {
    const selection = document.getSelection();
    if ((element as HTMLElement).hidden || !selection?.isCollapsed || !selection.rangeCount) return Infinity;
    const native = selection.getRangeAt(0).getBoundingClientRect();
    const visual = element.getBoundingClientRect();
    return Math.max(Math.abs(visual.left - native.left), Math.abs(visual.top - native.top));
  })).toBeLessThan(2.5);
}

test('real Vietnamese preedit glides through text and accent updates, then commits exactly once', async ({ page }) => {
  await body(page).fill('Xin ');
  await page.keyboard.press('End');
  await expectCaretAtNativeSelection(page);
  await body(page).evaluate(element => {
    const samples: { composing: boolean; target: number; visual: number; visible: boolean }[] = [];
    Object.assign(window, { __imeCaretSamples: samples });
    element.addEventListener('input', event => {
      const composing = (event as InputEvent).isComposing;
      requestAnimationFrame(() => {
        const visual = document.querySelector<HTMLElement>('.editor-smooth-caret');
        const selection = document.getSelection();
        if (!visual || !selection?.isCollapsed || !selection.rangeCount) return;
        samples.push({ composing, target: selection.getRangeAt(0).getBoundingClientRect().left,
          visual: visual.getBoundingClientRect().left, visible: !visual.hidden });
      });
    });
  });
  const cdp = await page.context().newCDPSession(page);
  for (const text of ['c', 'ch', 'cha', 'chao', 'chào']) {
    await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await expect(body(page)).toHaveText(`Xin ${text}`);
    await expect(caret(page)).toBeVisible();
    expect(await body(page).evaluate(element => (element as HTMLElement & { editor: Editor }).editor.view.composing)).toBe(true);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  }
  await expectCaretAtNativeSelection(page);
  await expect(caret(page)).toHaveAttribute('data-animate', 'true');
  const samples = await page.evaluate(() => (window as unknown as {
    __imeCaretSamples: { composing: boolean; target: number; visual: number; visible: boolean }[];
  }).__imeCaretSamples);
  expect(samples.some(sample => sample.composing && sample.visible && Math.abs(sample.target - sample.visual) > 2)).toBe(true);
  await cdp.send('Input.insertText', { text: 'chào' });
  await expect(body(page)).toHaveText('Xin chào');
  await expectCaretAtNativeSelection(page);
  await page.keyboard.press('Space');
  await expect(body(page)).toHaveText('Xin chào ');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  expect(await body(page).evaluate(element => (element as HTMLElement & { editor: Editor }).editor.getText())).toBe('Xin chào ');
  await cdp.detach();
});

test('preedit cursor offsets, cancellation and focus loss keep the native composition and document intact', async ({ page }) => {
  await body(page).fill('Ghi chú: ');
  await page.keyboard.press('End');
  await page.keyboard.press('Control+=');
  await page.keyboard.press('Control+=');
  await expectCaretAtNativeSelection(page);
  const cdp = await page.context().newCDPSession(page);
  const text = '👋 chào';
  // Establish the preedit first, then move its cursor. ProseMirror's existing
  // insertion reconciliation places a brand-new composition at its end even
  // when CDP initially requests offset0 (also reproduced with the old caret).
  await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await expect(body(page)).toHaveText(`Ghi chú: ${text}`);
  for (const offset of [0, 4, text.length]) {
    await cdp.send('Input.imeSetComposition', { text, selectionStart: offset, selectionEnd: offset });
    await expect(body(page)).toHaveText(`Ghi chú: ${text}`);
    await expectCaretAtNativeSelection(page);
    expect(await body(page).evaluate(() => {
      const selection = document.getSelection()!;
      return selection.focusNode!.textContent!.slice(0, selection.focusOffset);
    })).toBe(`Ghi chú: ${text.slice(0, offset)}`);
  }
  // Some IME paths expose a selected clause instead of a collapsed cursor.
  // Preserve that native range and its rendering instead of inventing a caret.
  await cdp.send('Input.imeSetComposition', { text, selectionStart: 3, selectionEnd: 4 });
  await expectNativeCaret(page);
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('c');
  await expect(body(page)).toHaveText(`Ghi chú: ${text}`);
  await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await expectCaretAtNativeSelection(page);
  // The browser owns cancellation. The visual layer must not turn the preedit
  // into permanent content or restore it after its native range is removed.
  await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
  await expect(body(page)).toHaveText('Ghi chú: ');
  await expectCaretAtNativeSelection(page);
  await cdp.send('Input.imeSetComposition', { text: 'rồi', selectionStart: 3, selectionEnd: 3 });
  await expectCaretAtNativeSelection(page);
  await page.getByRole('textbox', { name: 'Tìm ghi chú', exact: true }).click();
  await expectNativeCaret(page);
  await expect(body(page)).toHaveText('Ghi chú: rồi');
  await body(page).click();
  await page.keyboard.press('End');
  await expectCaretAtNativeSelection(page);
  await page.keyboard.insertText('!');
  await expect(body(page)).toHaveText('Ghi chú: rồi!');
  await cdp.detach();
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
  await expect(page.locator('.editor-title')).toBeFocused();
  expect(await oldScroller!.evaluate(element => element.classList.contains('smooth-caret-active'))).toBe(false);
  await expect(caret(page)).toHaveCount(1);
  await expectNativeCaret(page);
  await body(page).fill('Ghi chú thứ hai');
  await page.keyboard.press('End');
  await expect(caret(page)).toBeVisible();
});

test('scrolling clips the caret and archived documents keep native rendering', async ({ page }) => {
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
  await page.getByRole('menuitem', { name: 'Lưu trữ', exact: true }).click();
  await expect(page.locator('.folder-panel')).toBeVisible();
  await page.getByRole('complementary', { name: 'Thư mục' }).getByRole('button', { name: /^Kho lưu trữ/ }).click();
  await page.getByRole('button', { name: /^Thử con trỏ(?:\s|$)/ }).click();
  await expect(body(page)).toHaveAttribute('contenteditable', 'false');
  await expectNativeCaret(page);
});

test('title shares the smooth preedit caret and yields to selection', async ({page}) => {
  await page.goto('/');
  const title = page.locator('.editor-title');
  const caret = page.locator('.title-caret');
  await title.fill('Thử nghiệm');
  await expect(caret).toBeVisible();
  await title.press('Control+a');
  await expect(caret).toBeHidden();
  await title.press('End');
  await expect(caret).toBeVisible();
  await title.dispatchEvent('compositionstart');
  await expect(caret).toBeVisible();
  await title.dispatchEvent('compositionend');
  await expect(caret).toBeVisible();
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(caret).toBeHidden();
});

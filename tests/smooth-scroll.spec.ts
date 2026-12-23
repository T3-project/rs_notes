import { expect, test, type Page } from '@playwright/test';

async function wheel(page: Page, init: Omit<WheelEventInit, 'view' | 'relatedTarget'>, selector = '#scroll') {
  return page.locator(selector).evaluate((element, options) => {
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...options });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  }, init);
}

const top = (page: Page) => page.locator('#scroll').evaluate(element => element.scrollTop);

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/');
  await page.setContent(`
    <style>
      #scroll { height: 200px; width: 320px; overflow: auto; line-height: 20px; scroll-behavior: smooth; }
      #content { height: 2400px; }
      #nested { height: 80px; overflow: auto; }
      #nested > div { height: 400px; }
    </style>
    <div id="scroll" tabindex="0"><div id="content">
      <div id="nested"><div>Nested content</div></div>
      <p contenteditable="true">Editable content keeps its native selection.</p>
    </div></div>
  `);
  await page.evaluate(async () => {
    const helper = '/src/lib/smooth-scroll.ts';
    const { installSmoothScroll } = await import(helper);
    const stop = installSmoothScroll(document.querySelector<HTMLElement>('#scroll')!);
    Object.assign(window, { stopSmoothScroll: stop });
  });
  await page.clock.pauseAt(new Date('2026-01-01T00:10:00Z'));
});

test('coarse wheel steps animate, accumulate, reverse and stop at the boundary', async ({ page }) => {
  expect(await wheel(page, { deltaY: 240 })).toBe(true);
  expect(await top(page)).toBe(0);
  await page.clock.runFor(48);
  expect(await top(page)).toBeGreaterThan(0);
  expect(await top(page)).toBeLessThan(240);

  expect(await wheel(page, { deltaY: 240 })).toBe(true);
  await page.clock.runFor(200);
  expect(await top(page)).toBeCloseTo(480, 0);

  await wheel(page, { deltaY: 300 });
  await page.clock.runFor(32);
  const reversingAt = await top(page);
  await wheel(page, { deltaY: -120 });
  await page.clock.runFor(32);
  expect(await top(page)).toBeLessThan(reversingAt);
  await page.clock.runFor(200);
  expect(await top(page)).toBeCloseTo(reversingAt - 120, 0);

  await wheel(page, { deltaY: 10000 });
  await page.clock.runFor(200);
  expect(await top(page)).toBe(2200);
  expect(await wheel(page, { deltaY: 120 })).toBe(false);
});

test('native scrollbar or caret scrolling and direct input cancel pending wheel motion', async ({ page }) => {
  await wheel(page, { deltaY: 300 });
  await page.clock.runFor(32);
  await page.locator('#scroll').evaluate(element => element.scrollTo({ top: 900, behavior: 'instant' }));
  await page.clock.runFor(250);
  expect(await top(page)).toBe(900);

  for (const type of ['keydown', 'pointerdown', 'touchstart']) {
    await wheel(page, { deltaY: 240 });
    await page.clock.runFor(32);
    const stoppedAt = await top(page);
    const prevented = await page.evaluate(eventType => {
      const event = new Event(eventType, { bubbles: true, cancelable: true });
      document.dispatchEvent(event);
      return event.defaultPrevented;
    }, type);
    expect(prevented).toBe(false);
    await page.clock.runFor(250);
    expect(await top(page)).toBe(stoppedAt);
  }
});

// The scroll helper cancels pending frames on media changes. Wait for the
// browser to deliver that event before dispatching the next wheel gesture.
async function changeMotion(page: Page, reducedMotion: 'reduce' | 'no-preference') {
  const media = await page.evaluateHandle(reduce => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const changed = new Promise<void>(resolve => {
      if (query.matches === reduce) resolve();
      else query.addEventListener('change', () => resolve(), { once: true });
    });
    return { changed };
  }, reducedMotion === 'reduce');
  await page.emulateMedia({ reducedMotion });
  await media.evaluate(state => state.changed);
  await media.dispose();
}

test('precise input, zoom, horizontal gestures, nested scrollers and reduced motion remain native', async ({ page }) => {
  for (const init of [
    { deltaY: 12 },
    { deltaY: 120, ctrlKey: true },
    { deltaY: 120, metaKey: true },
    { deltaY: 120, shiftKey: true },
    { deltaY: 120, deltaX: 200 },
    { deltaY: 120, cancelable: false },
  ]) expect(await wheel(page, init)).toBe(false);

  expect(await wheel(page, { deltaY: 120 }, '#nested > div')).toBe(false);
  expect(await wheel(page, { deltaY: -120 })).toBe(false);
  await changeMotion(page, 'reduce');
  expect(await wheel(page, { deltaY: 120 })).toBe(false);
  await page.clock.runFor(250);
  expect(await top(page)).toBe(0);

  await changeMotion(page, 'no-preference');
  expect(await wheel(page, { deltaY: 3, deltaMode: 1 })).toBe(true);
  await page.clock.runFor(200);
  expect(await top(page)).toBe(60);
  await page.evaluate(() => (window as unknown as { stopSmoothScroll: () => void }).stopSmoothScroll());
  expect(await wheel(page, { deltaY: 120 })).toBe(false);
});

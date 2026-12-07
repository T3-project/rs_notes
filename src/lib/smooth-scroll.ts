/** Smooth coarse wheel steps without changing document content or selection.
 * Precise trackpad input, touch, horizontal scrolling and zoom stay native. */
export function installSmoothScroll(element: HTMLElement): () => void {
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  if (!view) return () => {};

  const reducedMotion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const duration = 150;
  let frame: number | null = null;
  let target = element.scrollTop;
  let from = target;
  let started = 0;
  let lastWritten = target;
  let disposed = false;

  const limit = () => Math.max(0, element.scrollHeight - element.clientHeight);
  const clamp = (value: number) => Math.max(0, Math.min(limit(), value));

  const cancel = () => {
    if (frame !== null) view.cancelAnimationFrame(frame);
    frame = null;
    target = lastWritten = element.scrollTop;
  };

  const write = (top: number) => {
    // Explicit instant writes avoid a second animation if CSS scroll-behavior
    // is smooth. The only easing here belongs to this short wheel animation.
    element.scrollTo({ top, behavior: 'instant' });
    lastWritten = element.scrollTop;
  };

  const tick = (time: number) => {
    frame = null;
    if (disposed || reducedMotion.matches) return cancel();
    // Caret scrollIntoView, a scrollbar drag, or another native scroll wins.
    if (Math.abs(element.scrollTop - lastWritten) > 1) return cancel();
    target = clamp(target);
    const progress = Math.max(0, Math.min(1, (time - started) / duration));
    const eased = 1 - Math.pow(1 - progress, 3);
    write(from + (target - from) * eased);
    if (progress >= 1 || Math.abs(element.scrollTop - target) < .5) {
      write(target);
      return;
    }
    frame = view.requestAnimationFrame(tick);
  };

  const nestedScrollerHandles = (event: WheelEvent) => {
    let node = event.target instanceof view.Element ? event.target : null;
    while (node && node !== element) {
      if (node.matches('select, input[type="number"], [data-native-scroll]')) return true;
      const style = view.getComputedStyle(node);
      const max = node.scrollHeight - node.clientHeight;
      if (max > 1 && /^(auto|scroll|overlay)$/.test(style.overflowY)) {
        const canMove = event.deltaY < 0 ? node.scrollTop > 0 : node.scrollTop < max - 1;
        if (canMove || /^(contain|none)$/.test(style.overscrollBehaviorY)) return true;
      }
      node = node.parentElement;
    }
    return false;
  };

  const wheel = (event: WheelEvent) => {
    if (event.defaultPrevented || !event.cancelable || reducedMotion.matches
      || event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY
      || Math.abs(event.deltaX) >= Math.abs(event.deltaY)
      || nestedScrollerHandles(event)) {
      cancel();
      return;
    }

    // Small pixel deltas already describe continuous movement. Preserve that
    // precision instead of adding another inertial tail to a trackpad gesture.
    if (event.deltaMode === 0 && Math.abs(event.deltaY) < 32) {
      cancel();
      return;
    }

    const style = view.getComputedStyle(element);
    const line = Number.parseFloat(style.lineHeight) || (Number.parseFloat(style.fontSize) || 16) * 1.5;
    const multiplier = event.deltaMode === 1 ? line : event.deltaMode === 2 ? element.clientHeight : 1;
    const delta = event.deltaY * multiplier;
    const current = element.scrollTop;
    if (!Number.isFinite(delta) || !element.clientHeight || !limit()) return cancel();
    if (frame !== null && Math.abs(current - lastWritten) > 1) cancel();

    // Reverse immediately, rather than first finishing an accumulated downward
    // target when the user has already started scrolling upward (or vice versa).
    const reversing = frame !== null && (target - current) * delta < 0;
    const next = clamp((frame === null || reversing ? current : target) + delta);
    if (Math.abs(next - current) < .5) return cancel();

    event.preventDefault();
    from = current;
    target = next;
    lastWritten = current;
    started = view.performance.now();
    if (frame === null) frame = view.requestAnimationFrame(tick);
  };

  const scroll = () => {
    if (frame !== null && Math.abs(element.scrollTop - lastWritten) > 1) cancel();
  };

  element.addEventListener('wheel', wheel, { passive: false });
  element.addEventListener('scroll', scroll, { passive: true });
  doc.addEventListener('pointerdown', cancel, true);
  doc.addEventListener('touchstart', cancel, { passive: true, capture: true });
  doc.addEventListener('keydown', cancel, true);
  reducedMotion.addEventListener('change', cancel);

  return () => {
    disposed = true;
    cancel();
    element.removeEventListener('wheel', wheel);
    element.removeEventListener('scroll', scroll);
    doc.removeEventListener('pointerdown', cancel, true);
    doc.removeEventListener('touchstart', cancel, true);
    doc.removeEventListener('keydown', cancel, true);
    reducedMotion.removeEventListener('change', cancel);
  };
}

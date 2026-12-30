import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

const CARET_MOTION_DURATION = 150;
const CARET_MOTION_EASING = 'cubic-bezier(.2, .75, .2, 1)';

interface SmoothCaretProps {
  editor: Editor | null;
  scrollRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  title?: boolean;
}

/** A visual companion to the native selection. Never writes to the document,
 * selection, focus or IME; native rendering takes over whenever it is safer. */
export function SmoothCaret({ editor, scrollRef, enabled, title }: SmoothCaretProps) {
  const caretRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    const caret = caretRef.current;
    if (!editor || editor.isDestroyed || !enabled || !scroller || !caret) return;

    const dom = editor.view.dom;
    const active = title ? 'title-caret-active' : 'smooth-caret-active';
    const doc = dom.ownerDocument;
    const win = doc.defaultView;
    if (!win) return;
    const reducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)');
    let disposed = false;
    let composing = editor.view.composing;
    let windowFocused = doc.hasFocus();
    let frame: number | null = null;
    let blinkTimer: number | null = null;
    let visible = false;
    let lastPosition = '';
    let interruptedPosition: { transform: string; height: string } | null = null;
    let resumeAnimation: Animation | null = null;

    const visualPosition = () => {
      const style = win.getComputedStyle(caret);
      return { transform: style.transform, height: style.height };
    };

    const hide = () => {
      // Remove the native-caret override synchronously on focus loss or when
      // geometry is unavailable. A hidden overlay cannot enlarge the scroll area.
      scroller.classList.remove(active);
      caret.hidden = true;
      visible = false;
      caret.dataset.blinkOff = 'false';
      interruptedPosition = null;
      resumeAnimation?.cancel();
      resumeAnimation = null;
      if (blinkTimer !== null) win.clearTimeout(blinkTimer);
      blinkTimer = null;
    };

    const canShow = (verifyPosition = true) => {
      if (disposed || editor.isDestroyed || !editor.isEditable || reducedMotion.matches
        || !windowFocused || !dom.isConnected
        || doc.visibilityState !== 'visible' || !doc.hasFocus() || !editor.view.hasFocus()) return false;
      const nativeSelection = doc.getSelection();
      if (!nativeSelection?.rangeCount || !nativeSelection.isCollapsed
        || !nativeSelection.focusNode || !dom.contains(nativeSelection.focusNode)) return false;
      // Preedit lives in the browser's editable DOM and can precede the document
      // model. Its collapsed native selection is the authority while composing;
      // mapping it through a stale ProseMirror position would hide/jump the caret.
      if (composing || editor.view.composing) return true;
      const selection = editor.state.selection;
      if (!(selection instanceof TextSelection) || !selection.empty || !selection.$head.parent.isTextblock) return false;
      if (!verifyPosition) return true;
      try {
        // Native selectionchange can precede the editor transaction. Keep the
        // real caret until both agree, rather than drawing at a stale position.
        return editor.view.posAtDOM(nativeSelection.focusNode, nativeSelection.focusOffset) === selection.head;
      } catch {
        return false;
      }
    };

    // An infinite opacity animation makes WebKit composite on every refresh
    // even with step-end. Blink only when the visible phase actually changes.
    const blink = () => {
      blinkTimer = null;
      if (disposed || !visible) return;
      caret.dataset.blinkOff = caret.dataset.blinkOff === 'true' ? 'false' : 'true';
      blinkTimer = win.setTimeout(blink, 500);
    };

    const update = () => {
      frame = null;
      if (!canShow(false)) return hide();
      if (!canShow()) {
        // Yield to the native caret while model/DOM selection reconcile, but
        // retain the last visual origin for a smooth return on the next event.
        const origin = interruptedPosition ?? (visible ? visualPosition() : null);
        hide();
        interruptedPosition = origin;
        return;
      }

      let rect: { left: number; right: number; top: number; bottom: number };
      try {
        if (composing || editor.view.composing) {
          // Reading a Range does not move the selection, insert marker nodes or
          // commit the IME. UTF-16 offsets, accents and inline marks stay owned
          // by the browser. If it cannot expose a caret box, retain its caret.
          const range = doc.getSelection()!.getRangeAt(0);
          const rectangles = Array.from(range.getClientRects());
          rect = rectangles.reverse().find(box => box.bottom > box.top) ?? range.getBoundingClientRect();
        } else {
          rect = editor.view.coordsAtPos(editor.state.selection.head, 1);
        }
      } catch {
        // A native selection can briefly lead the editor's DOM reconciliation.
        return hide();
      }
      if (![rect.left, rect.right, rect.top, rect.bottom].every(Number.isFinite)
        || rect.bottom <= rect.top) return hide();

      const scrollRect = scroller.getBoundingClientRect();
      // Native webview zoom keeps viewport coordinates in CSS pixels. The web
      // preview uses CSS zoom instead: DOM rects are scaled, but scroll/client
      // offsets and the overlay's transform are still local CSS pixels.
      const scaleX = scroller.offsetWidth ? scrollRect.width / scroller.offsetWidth : 1;
      const scaleY = scroller.offsetHeight ? scrollRect.height / scroller.offsetHeight : 1;
      if (scaleX <= 0 || scaleY <= 0) return hide();
      const originX = scrollRect.left + scroller.clientLeft * scaleX;
      const originY = scrollRect.top + scroller.clientTop * scaleY;
      let left = originX;
      let right = originX + scroller.clientWidth * scaleX;
      let top = originY;
      let bottom = originY + scroller.clientHeight * scaleY;

      // The overlay lives outside contenteditable, so honor the clipping of
      // nested table/code scrollers as well as the main document viewport.
      const focusNode = doc.getSelection()?.focusNode;
      let ancestor = focusNode?.nodeType === 1 ? focusNode as Element : focusNode?.parentElement;
      while (ancestor && ancestor !== scroller) {
        const style = win.getComputedStyle(ancestor);
        const clipsX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX);
        const clipsY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY);
        if (clipsX || clipsY) {
          const bounds = ancestor.getBoundingClientRect();
          const element = ancestor as HTMLElement;
          const clipScaleX = element.offsetWidth ? bounds.width / element.offsetWidth : scaleX;
          const clipScaleY = element.offsetHeight ? bounds.height / element.offsetHeight : scaleY;
          if (clipsX) {
            left = Math.max(left, bounds.left + ancestor.clientLeft * clipScaleX);
            right = Math.min(right, bounds.left + (ancestor.clientLeft + ancestor.clientWidth) * clipScaleX);
          }
          if (clipsY) {
            top = Math.max(top, bounds.top + ancestor.clientTop * clipScaleY);
            bottom = Math.min(bottom, bounds.top + (ancestor.clientTop + ancestor.clientHeight) * clipScaleY);
          }
        }
        ancestor = ancestor.parentElement;
      }
      if (rect.left < left || rect.left + 2 * scaleX > right || rect.top < top || rect.bottom > bottom) return hide();

      const x = (rect.left - originX) / scaleX + scroller.scrollLeft;
      const y = (rect.top - originY) / scaleY + scroller.scrollTop;
      const height = (rect.bottom - rect.top) / scaleY;
      const position = `${x}:${y}:${height}`;
      const resumeFrom = interruptedPosition
        ?? (resumeAnimation && position !== lastPosition ? visualPosition() : null);
      caret.dataset.animate = visible || resumeFrom ? 'true' : 'false';
      caret.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      caret.style.height = `${height}px`;
      caret.hidden = false;
      scroller.classList.add(active);
      if (resumeFrom) {
        interruptedPosition = null;
        resumeAnimation?.cancel();
        // display:none correctly removes a hidden caret from scroll overflow,
        // but resets CSS transitions; an explicit short animation bridges that
        // single reconciliation gap without keeping an offscreen element alive.
        const animation = caret.animate([
          resumeFrom,
          { transform: caret.style.transform, height: caret.style.height },
        ], { duration: CARET_MOTION_DURATION, easing: CARET_MOTION_EASING });
        resumeAnimation = animation;
        animation.onfinish = () => {
          if (resumeAnimation === animation) resumeAnimation = null;
        };
      }

      if (!visible || position !== lastPosition) {
        caret.dataset.blinkOff = 'false';
        if (blinkTimer !== null) win.clearTimeout(blinkTimer);
        blinkTimer = win.setTimeout(blink, 550);
      }
      lastPosition = position;
      visible = true;
    };

    const schedule = () => {
      // Range/cell/node selections must immediately regain their native caret.
      // Input capture runs before the editor reconciles its model. Check position
      // agreement in the measurement frame, so normal typing keeps its animation.
      // During compositionupdate WebKit may still select the old preedit before
      // inserting its replacement and restoring the IME cursor. Defer that
      // transient range check until paint instead of resetting every keystroke.
      if (!composing && !editor.view.composing && !canShow(false)) return hide();
      if (frame === null) frame = win.requestAnimationFrame(update);
    };
    const startComposition = () => {
      composing = true;
      // compositionupdate fires before the browser applies its latest preedit.
      // Read the resulting native caret on the next animation frame and keep
      // the previous visual origin so each update glides instead of resetting.
      schedule();
    };
    const endComposition = () => {
      composing = false;
      // The editor's own compositionend handler runs after this capture hook.
      if (frame === null) frame = win.requestAnimationFrame(update);
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) startComposition();
    };
    const input = (event: Event) => {
      const inputEvent = event as InputEvent;
      if (inputEvent.isComposing) return startComposition();
      if (!editor.view.composing && inputEvent.inputType !== 'insertCompositionText') composing = false;
      schedule();
    };
    const focus = () => {
      windowFocused = doc.hasFocus();
      if (!editor.view.composing) composing = false;
      schedule();
    };
    const windowBlur = () => {
      windowFocused = false;
      hide();
    };
    const visibility = () => {
      if (doc.visibilityState === 'hidden') hide();
      else schedule();
    };
    const motion = () => {
      if (reducedMotion.matches) hide();
      else schedule();
    };

    editor.on('selectionUpdate', schedule);
    editor.on('transaction', schedule);
    editor.on('focus', focus);
    editor.on('blur', hide);
    editor.on('destroy', hide);
    dom.addEventListener('compositionstart', startComposition, true);
    dom.addEventListener('compositionupdate', startComposition, true);
    dom.addEventListener('compositionend', endComposition, true);
    dom.addEventListener('keydown', keydown, true);
    dom.addEventListener('input', input, true);
    dom.addEventListener('focusout', hide, true);
    doc.addEventListener('selectionchange', schedule);
    doc.addEventListener('visibilitychange', visibility);
    scroller.addEventListener('scroll', schedule, { capture: true, passive: true });
    win.addEventListener('blur', windowBlur);
    win.addEventListener('focus', focus);
    win.addEventListener('resize', schedule);
    win.addEventListener('pleiades:app-zoom', schedule);
    reducedMotion.addEventListener('change', motion);
    const resize = new ResizeObserver(schedule);
    resize.observe(scroller);
    resize.observe(dom);
    schedule();

    return () => {
      disposed = true;
      if (frame !== null) win.cancelAnimationFrame(frame);
      hide();
      editor.off('selectionUpdate', schedule);
      editor.off('transaction', schedule);
      editor.off('focus', focus);
      editor.off('blur', hide);
      editor.off('destroy', hide);
      dom.removeEventListener('compositionstart', startComposition, true);
      dom.removeEventListener('compositionupdate', startComposition, true);
      dom.removeEventListener('compositionend', endComposition, true);
      dom.removeEventListener('keydown', keydown, true);
      dom.removeEventListener('input', input, true);
      dom.removeEventListener('focusout', hide, true);
      doc.removeEventListener('selectionchange', schedule);
      doc.removeEventListener('visibilitychange', visibility);
      scroller.removeEventListener('scroll', schedule, true);
      win.removeEventListener('blur', windowBlur);
      win.removeEventListener('focus', focus);
      win.removeEventListener('resize', schedule);
      win.removeEventListener('pleiades:app-zoom', schedule);
      reducedMotion.removeEventListener('change', motion);
      resize.disconnect();
    };
  }, [editor, enabled, scrollRef, title]);

  return <span ref={caretRef} className={title ? 'title-caret' : 'editor-smooth-caret'} aria-hidden="true" hidden style={{
    '--caret-motion-duration': `${CARET_MOTION_DURATION}ms`,
    '--caret-motion-easing': CARET_MOTION_EASING,
  } as CSSProperties} />;
}

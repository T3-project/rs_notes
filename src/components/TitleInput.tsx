import { useEffect, useRef, type ComponentProps } from 'react';

export function TitleInput(props: ComponentProps<'input'>) {
  const input = useRef<HTMLInputElement>(null);
  const mirror = useRef<HTMLSpanElement>(null);
  const caret = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const field = input.current!;
    const measure = mirror.current!;
    const line = caret.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let composing = false;
    let frame = 0;
    const hide = () => {
      field.style.removeProperty('caret-color');
      line.hidden = true;
    };
    const draw = () => {
      const end = field.selectionStart;
      if (composing || field.readOnly || reduced.matches || !document.hasFocus() ||
          document.activeElement !== field || end === null || end !== field.selectionEnd ||
          /[\u0590-\u08ff]/.test(field.value)) return hide();
      const style = getComputedStyle(field);
      if (style.direction !== 'ltr') return hide();
      Object.assign(measure.style, {font: style.font, fontSize: style.fontSize,
        fontWeight: style.fontWeight, fontFamily: style.fontFamily, letterSpacing: style.letterSpacing});
      measure.textContent = field.value.slice(0, end);
      const x = measure.getBoundingClientRect().width - field.scrollLeft;
      if (x < 0 || x >= field.clientWidth || (end && x === 0)) return hide();
      line.style.transform = 'translateX(' + x + 'px)';
      line.hidden = false;
      field.style.caretColor = 'transparent';
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    const begin = () => { composing = true; hide(); };
    const finish = () => { composing = false; schedule(); };
    const events = ['focus', 'input', 'keyup', 'scroll', 'click', 'select'];
    for (const event of events) field.addEventListener(event, schedule);
    document.addEventListener('selectionchange', schedule);
    window.addEventListener('blur', hide);
    window.addEventListener('focus', schedule);
    field.addEventListener('blur', hide);
    field.addEventListener('compositionstart', begin);
    field.addEventListener('compositionend', finish);
    reduced.addEventListener('change', schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(field);
    return () => {
      observer.disconnect();
      for (const event of events) field.removeEventListener(event, schedule);
      document.removeEventListener('selectionchange', schedule);
      window.removeEventListener('blur', hide);
      window.removeEventListener('focus', schedule);
      field.removeEventListener('blur', hide);
      field.removeEventListener('compositionstart', begin);
      field.removeEventListener('compositionend', finish);
      reduced.removeEventListener('change', schedule);
      cancelAnimationFrame(frame);
      hide();
    };
  }, []);
  return <div className="title-field">
    <input {...props} ref={input} />
    <span aria-hidden className="title-measure" ref={mirror} />
    <span aria-hidden className="title-caret" hidden ref={caret} />
  </div>;
}

// Only injected by the GTK module in a fresh test profile.
(async () => {
  if (window.printStarted) return;
  window.printStarted = true;
  const send = data => window.webkit.messageHandlers.bench.postMessage(JSON.stringify(data));
  const get = selector => document.querySelector(selector);
  async function wait(ready) {
    for (let i = 0; i < 360; i++) {
      if (ready()) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error(document.body.innerText.slice(-350));
  }
  try {
    const mode = window.cycles;
    await wait(() => get('.editor-title') && get('.moc-document'));
    if (mode === 2 || mode === 3) {
      document.querySelectorAll('.note-card')[1].dispatchEvent(
        new MouseEvent('click', { ctrlKey: true, bubbles: true })
      );
      await wait(() => document.querySelectorAll('.note-card[aria-pressed=true]').length === 2);
    }
    document.dispatchEvent(new KeyboardEvent('keydown', {
      ctrlKey: true, shiftKey: true, key: 'E', bubbles: true,
    }));
    await wait(() => get('.print-options'));
    const set = (name, value) => {
      const field = get('.print-options [aria-label="' + name + '"]');
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const toggle = name => {
      const label = [...document.querySelectorAll('.print-options label')].find(l => l.textContent === name);
      label.querySelector('input').click();
    };
    if (mode === 2) toggle('Merge into one PDF');
    if (mode === 3) toggle('ZIP archive');
    if (mode === 1) {
      set('Page size', 'Letter');
      toggle('Landscape');
    }
    set('Page theme', ['', 'white', 'dark', 'dark', 'light', 'auto'][mode]);
    toggle('Page numbers');
    await new Promise(resolve => requestAnimationFrame(resolve));
    get('.dialog-actions button:last-child').click();
    await wait(() => get('.toast') || get('.dialog [role=alert]'));
    if (get('.dialog [role=alert]')) throw Error(get('.dialog [role=alert]').innerText);
    send({event:'done', text:get('.toast').innerText});
  } catch (e) {
    send({event:'error', message:String(e)});
  }
})();

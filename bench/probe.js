(async () => {
  if (window.benchStarted) return;
  window.benchStarted = true;
  const send = data => window.webkit.messageHandlers.bench.postMessage(JSON.stringify(data));
  const get = selector => document.querySelector(selector);
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const now = () => performance.now();
  const wait = async predicate => {
    const start = now();
    while (!predicate()) {
      if (now() - start > 30000) throw Error(document.body.innerText.slice(0, 150));
      await frame();
    }
  };
  try {
    await wait(() => get('.setup-panel') || get('.editor-title'));
    if (get('.setup-panel')) {
      for (const step of [1,2,3]) {
        await wait(() => get('.setup-progress').querySelectorAll('[data-active=true]').length === step);
        if (step === 3 && !get('.data-path').textContent.endsWith('/Documents/Notes')) throw Error('Unexpected fixture path');
        get('.setup-panel .dialog-actions button:last-child').click();
        await frame();
      }
    }
    await wait(() => get('.moc-document[contenteditable=true]') && get('.editor-title'));
    const editor = get('.moc-document');
    editor.focus();
    await frame();
    await frame();
    if (document.activeElement !== editor) throw Error('editor focus');
    send({event:'ready', title:get('.editor-title').textContent});
    const input = get('.search-field input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (let i = 0; i < Math.abs(window.cycles); i++) {
      for (const query of ['dacbiet', 'missingxyz', 'điện', '']) {
        const start = now();
        set.call(input, query);
        input.dispatchEvent(new Event('input', {bubbles:true}));
        await frame();
        await frame();
        const elapsed = now() - start;
        const count = Number(get('.matches')?.dataset.count ?? get('.notes-scroll')?.dataset.count ?? document.querySelectorAll('.note-card').length);
        send({event:'search', query, count, elapsed});
      }
      await wait(() => get('.moc-document[contenteditable=true]'));
      const body = get('.moc-document');
      body.focus();
      const start = now();
      if (!document.execCommand('insertText', false, 'x')) throw Error('insert');
      await frame();
      await frame();
      const typing = now() - start;
      if (!get('.save-state.saving')) throw Error('no pending save');
      const save = now();
      if ((i + Number(window.cycles < 0)) % 2 === 0)
        document.dispatchEvent(new KeyboardEvent('keydown', {key:'s', ctrlKey:true, bubbles:true}));
      await wait(() => get('.save-state.saved'));
      send({event:(i + Number(window.cycles < 0)) % 2 ? 'auto' : 'flush', typing, elapsed:now() - ((i + Number(window.cycles < 0)) % 2 ? start : save)});
    }
    send({event:'done'});
  } catch (error) { send({event:'error', message:String(error)}); }
})();

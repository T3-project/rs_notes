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
    await wait(() => get('.moc-document[contenteditable=true]') && get('.editor-title'));
    const editor = get('.moc-document');
    editor.focus();
    await frame();
    await frame();
    if (document.activeElement !== editor) throw Error('editor focus');
    send({event:'ready', title:get('.editor-title').textContent});
    if (window.cycles) {
      const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
      const idle = window.cycles === 40 && !localStorage.benchIdle;
      if (idle) {
        localStorage.benchIdle = 'done';
        await pause(5000);
        send({event:'idle5'});
        await pause(55000);
        send({event:'idle60'});
      } else await pause(750);
      for (let i = 0; i < Math.abs(window.cycles); i++) {
        await wait(() => get('.save-state.saved'));
        editor.focus();
        const auto = (i + Number(window.cycles < 0)) % 2;
        const start = now();
        if (!document.execCommand('insertText', false, 'x')) throw Error('insert');
        await wait(() => get('.save-state.saving'));
        const save = now();
        if (!auto)
          document.dispatchEvent(new KeyboardEvent('keydown', {key:'s', ctrlKey:true, bubbles:true}));
        await wait(() => get('.save-state.saved'));
        send({event:auto ? 'auto' : 'flush', elapsed:now() - (auto ? start : save)});
      }
    }
    send({event:'done'});
  } catch (error) { send({event:'error', message:String(error)}); }
})();

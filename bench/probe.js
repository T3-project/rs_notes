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
    if(window.cycles) {await new Promise(r=>setTimeout(r,1000));send({event:'idle1'})}
    const input = get('.search-field input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (let i = 0; i < Math.abs(window.cycles); i++) {
      for(const j of [1,0]){
        const item=document.querySelectorAll('.note-card')[j];
        const before=now();item.click();
        await wait(()=>get('.moc-document')&&get('.editor-title').textContent===item.querySelector('.note-card-title span').textContent);
        await frame();send({event:'switch',elapsed:now()-before});
      }
      input.focus();
      for (const query of ['dacbiet', 'missingxyz', 'điện', '']) {
        const start = now();
        set.call(input, query);
        input.dispatchEvent(new Event('input', {bubbles:true}));
        await frame();
        if(query)await wait(()=>get('.matches')?.dataset.ready==='true');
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
    if (window.cycles) {
      // Measure the heavy case separately from ordinary text switches.
      const item = document.querySelectorAll('.note-card')[2];
      if (item?.querySelector('.note-card-title span')?.textContent?.endsWith('998')) {
        const start = now();
        item.click();
        await wait(() => get('.moc-document .note-image img'));
        const image = get('.moc-document .note-image img');
        await frame();
        send({event:'long', elapsed:now()-start});
        if (image.hasAttribute('src')) throw Error('eager offscreen image');
        const scroll = now();
        image.scrollIntoView({block:'center'});
        await wait(() => image.naturalWidth === 3840);
        await image.decode();
        await frame();
        send({event:'image', elapsed:now()-scroll});
      }
    }
    send({event:'done'});
  } catch (error) { send({event:'error', message:String(error)}); }
})();

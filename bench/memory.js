// Time interaction on the native WebView. Run with the 100,000-note fixture.
(async () => {
  if (window.benchStarted) return;
  window.benchStarted = true;
  const send = (event, data = {}) => window.webkit.messageHandlers.bench.postMessage(JSON.stringify({ event, ...data }));
  const get = selector => document.querySelector(selector);
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function wait(ok) {
    const start = performance.now();
    while (!ok()) {
      if (performance.now() - start > 15000) throw Error(String(ok));
      await frame();
    }
  }
  async function measure(event, action, count) {
    const samples = [];
    let last = await frame();
    for (let i = 0; i < count; i++) {
      action(i);
      const next = await frame();
      samples.push(next - last);
      last = next;
    }
    send(event, { samples });
  }
  // A previous 60-second trial may have bumped the edited long note up one row.
  function longNoteIndex() {
    const titles = [...document.querySelectorAll('.note-card .note-card-title span')];
    const index = titles.findIndex(title => title.textContent === 'Note19998');
    if (index < 0) throw Error('missing long note');
    return index;
  }
  async function open(index) {
    const card = document.querySelectorAll('.note-card')[index];
    const title = card.querySelector('.note-card-title span').textContent;
    card.click();
    await wait(() => get('.editor-title')?.textContent === title);
    await frame();
  }
  try {
    await wait(() => get('.moc-document[contenteditable=true]') && get('.editor-title'));
    const editor = get('.moc-document');
    editor.focus();
    await frame();
    await frame();
    if (document.activeElement !== editor) throw Error('focus');
    send('ready');
    await delay(1000);
    send('idle1');
    if (Math.abs(window.cycles) >= 60) {
      await delay(4000);
      send('idle5');
      await delay(55000);
      send('idle60');
    }
    await delay(150);
    const list = get('.notes-scroll');
    await measure('scroll', i => { list.scrollTop = (i < 120 ? i + 1 : 239 - i) * 165; }, 240);
    await wait(() => list.scrollTop === 0 && get('.note-card[aria-current=true]'));
    editor.focus();
    const before = editor.textContent.length;
    await measure('typing', () => {
      if (!document.execCommand('insertText', false, 'x')) throw Error('insert');
    }, 60);
    await wait(() => get('.save-state.saved'));
    if (editor.textContent.length !== before + 60) throw Error('missing input');
    send('typed');
    for (let i = 0; i < 3; i++) {
      await open(longNoteIndex());
      await wait(() => get('.note-image img'));
      const image = get('.note-image img');
      image.scrollIntoView({ block: 'center' });
      await wait(() => image.naturalWidth === 3840);
      await image.decode();
      await frame();
      send('imageOpen', { index: i });
      await delay(100);
      await open(0);
    }
    if (get('.note-image')) throw Error('image still mounted');
    await delay(1000);
    send('after1');
    await delay(4000);
    send('after5');
    if (Math.abs(window.cycles) >= 60) {
      await delay(55000);
      send('after60');
      await open(longNoteIndex());
      const long = get('.moc-document');
      const length = long.textContent.length;
      if (length < 65536) throw Error('short fixture');
      long.focus();
      await measure('longTyping', () => {
        if (!document.execCommand('insertText', false, 'x')) throw Error('long insert');
      }, 120);
      await wait(() => get('.save-state.saved'));
      if (long.textContent.length !== length + 120) throw Error('missing long input');
    }
    await delay(160);
    send('done');
  } catch (error) {
    send('error', { message: String(error) });
  }
})();

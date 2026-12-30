// Verify that several visible instances share a single asset URL.
(async () => {
  if (window.benchStarted) return;
  window.benchStarted = true;
  const send = (event, data = {}) => window.webkit.messageHandlers.bench.postMessage(JSON.stringify({ event, ...data }));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  try {
    const start = performance.now();
    while (performance.now() - start < 30000) {
      const images = [...document.querySelectorAll('.moc-document .note-image img')];
      if (images.length === 6 && images.every(img => img.naturalWidth === 3840)) {
        await Promise.all(images.map(img => img.decode()));
        await frame();
        await frame();
        send('ready', { urls: new Set(images.map(img => img.src)).size, count: images.length });
        await delay(1000);
        send('idle1');
        await delay(4000);
        send('idle5');
        await delay(100);
        send('done');
        return;
      }
      await frame();
    }
    throw Error('Repeated images did not load');
  } catch (error) {
    send('error', { message: String(error) });
  }
})();

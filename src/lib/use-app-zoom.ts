import { t } from './i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { APP_ZOOM_LEVELS, AppZoomController, normalizeZoom, stepZoom } from './app-zoom';
import { native } from './storage';

export { normalizeZoom } from './app-zoom';

/** Page zoom in Tauri; CSS zoom is only the standalone browser preview fallback. */
export function useAppZoom(initialZoom: number, onError: (message: string) => void) {
  const initial = useRef(normalizeZoom(initialZoom));
  const errorHandler = useRef(onError);
  errorHandler.current = onError;
  const controller = useRef<AppZoomController | null>(null);
  const [zoom, setZoom] = useState(1);
  // Keep an existing stored preference intact while its initial native IPC
  // request is pending. A failed initial request then settles at the old 100%.
  const [ready, setReady] = useState(initial.current === 1);

  useEffect(() => {
    const root = document.documentElement;
    const previousZoom = root.style.zoom;
    const previousVariable = root.style.getPropertyValue('--app-zoom');
    const previousCssVariable = root.style.getPropertyValue('--app-css-zoom');
    const publish = (level: number) => {
      // The native GTK outer radius stays eight physical logical pixels even
      // when the web content is zoomed. Frame CSS can compensate with this.
      root.style.setProperty('--app-zoom', String(level));
      root.style.setProperty('--app-css-zoom', String(native ? 1 : level));
      setZoom(level);
      window.dispatchEvent(new Event('moc:app-zoom'));
      // CSS zoom does not fire a browser resize event. Caret/toolbar geometry
      // needs the same notification as native page zoom and a window resize.
      window.dispatchEvent(new Event('resize'));
    };
    const next = new AppZoomController(async level => {
      if (native) await getCurrentWebview().setZoom(level);
      else root.style.zoom = String(level);
    }, publish, () => {
      errorHandler.current(t('Could not change zoom. The previous level is still active. Try again.', 'Không thể đổi mức thu phóng. Mức đã áp dụng được giữ lại. Hãy thử lại.'));
    }, () => setReady(true));
    controller.current = next;
    root.style.setProperty('--app-zoom', '1');
    root.style.setProperty('--app-css-zoom', '1');
    next.request(initial.current);

    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      let level: number;
      if (event.key === '-' || event.code === 'NumpadSubtract') level = stepZoom(next.requested, -1);
      else if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd') level = stepZoom(next.requested, 1);
      else if (event.key === '0' || event.code === 'Digit0' || event.code === 'Numpad0') level = 1;
      else return;
      event.preventDefault();
      event.stopPropagation();
      next.request(level);
    };
    document.addEventListener('keydown', shortcut, true);
    return () => {
      document.removeEventListener('keydown', shortcut, true);
      next.dispose();
      if (controller.current === next) controller.current = null;
      if (!native) root.style.zoom = previousZoom;
      if (previousVariable) root.style.setProperty('--app-zoom', previousVariable);
      else root.style.removeProperty('--app-zoom');
      if (previousCssVariable) root.style.setProperty('--app-css-zoom', previousCssVariable);
      else root.style.removeProperty('--app-css-zoom');
    };
  }, []);

  const zoomIn = useCallback(() => {
    if (controller.current) controller.current.request(stepZoom(controller.current.requested, 1));
  }, []);
  const zoomOut = useCallback(() => {
    if (controller.current) controller.current.request(stepZoom(controller.current.requested, -1));
  }, []);
  const resetZoom = useCallback(() => controller.current?.request(1), []);

  return { zoom, ready, zoomIn, zoomOut, resetZoom, canZoomIn: zoom < APP_ZOOM_LEVELS.at(-1)!, canZoomOut: zoom > APP_ZOOM_LEVELS[0] };
}

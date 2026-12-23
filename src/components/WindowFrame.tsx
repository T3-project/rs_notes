import { t } from '../lib/i18n';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, X } from 'lucide-react';
import './window-frame.css';

interface WindowFrameProps {
  children: ReactNode;
  onError?: (message: string) => void;
  /** Startup/recovery has no panel toolbar in which to place the controls. */
  fallbackTitlebar?: boolean;
}

interface WindowChrome {
  native: boolean;
  close: () => void;
  minimize: () => void;
  drag: (event: MouseEvent<HTMLElement>) => void;
}

interface NativeFrameState {
  tiled: boolean;
}

const WindowChromeContext = createContext<WindowChrome | null>(null);

function useWindowChrome() {
  const chrome = useContext(WindowChromeContext);
  if (!chrome) throw new Error('Window controls must be rendered inside WindowFrame.');
  return chrome;
}

/** Render once in the shared titlebar or the startup window. */
export function WindowControls({ className = '' }: { className?: string }) {
  const chrome = useWindowChrome();
  const browserHint = t('Available in the desktop app', 'Chỉ dùng trong ứng dụng desktop');
  return <div className={`window-controls ${className}`} role="group" aria-label={t('Window controls', 'Điều khiển cửa sổ')}
    data-window-no-drag onMouseDown={event => event.stopPropagation()}>
    <button
      type="button" className="window-control window-close"
      aria-label={t('Close window', 'Đóng cửa sổ')} title={chrome.native ? t('Close window', 'Đóng cửa sổ') : browserHint}
      disabled={!chrome.native} onClick={chrome.close}
    ><X size={14} strokeWidth={2} aria-hidden="true" /></button>
    <button
      type="button" className="window-control window-minimize"
      aria-label={t('Minimize window', 'Thu nhỏ cửa sổ')} title={chrome.native ? t('Minimize window', 'Thu nhỏ cửa sổ') : browserHint}
      disabled={!chrome.native} onClick={chrome.minimize}
    ><Minus size={14} strokeWidth={2} aria-hidden="true" /></button>
  </div>;
}

interface WindowDragRegionProps extends HTMLAttributes<HTMLElement> {
  as?: 'header' | 'div';
}

/** Interactive descendants keep their normal behavior; only empty chrome drags. */
export function WindowDragRegion({ as: Element = 'div', className = '', onMouseDown, ...props }: WindowDragRegionProps) {
  const chrome = useWindowChrome();
  return <Element {...props} className={`window-drag-region ${className}`} data-window-drag-region
    onMouseDown={event => {
      onMouseDown?.(event);
      if (!event.defaultPrevented) chrome.drag(event);
    }} />;
}

type ResizeDirection = Parameters<ReturnType<typeof getCurrentWindow>['startResizeDragging']>[0];

const resizeDirections: ResizeDirection[] = [
  'North', 'NorthEast', 'East', 'SouthEast',
  'South', 'SouthWest', 'West', 'NorthWest',
];

/** Native operations belong to the actual window; the browser preview is inert. */
export function WindowFrame({ children, onError, fallbackTitlebar = false }: WindowFrameProps) {
  const [appWindow] = useState(() => isTauri() ? getCurrentWindow() : null);
  const [windowState, setWindowState] = useState({ maximized: false, fullscreen: false });
  const [tiled, setTiled] = useState(false);
  const errorRef = useRef(onError);
  const refreshRef = useRef<() => void>(() => {});
  errorRef.current = onError;

  useEffect(() => {
    if (!appWindow) return;
    let disposed = false;
    let eventRevision = 0;
    let unlisten: (() => void) | undefined;

    // Subscribe before reading the initial GTK state. A newer tile/untile event
    // must win over an earlier snapshot whose IPC response arrives later.
    void appWindow.listen<NativeFrameState>('moc:window-state', ({ payload }) => {
      if (disposed) return;
      eventRevision++;
      setTiled(payload.tiled);
    }).then(async dispose => {
      if (disposed) return Promise.resolve(dispose());
      unlisten = dispose;
      const queryRevision = eventRevision;
      const state = await invoke<NativeFrameState>('window_frame_state');
      if (!disposed && queryRevision === eventRevision) setTiled(state.tiled);
    }).catch(error => {
      if (!disposed) errorRef.current?.(`${t('Could not monitor the window frame', 'Không theo dõi được trạng thái khung cửa sổ')}: ${String(error)}`);
    });

    return () => {
      disposed = true;
      void Promise.resolve(unlisten?.()).catch(() => {});
    };
  }, [appWindow]);

  useEffect(() => {
    if (!appWindow) return;
    let disposed = false;
    let request = 0;
    let frame: number | null = null;
    let unlisten: (() => void) | undefined;
    let reportedStateError = false;

    const refresh = () => {
      if (disposed || frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        const currentRequest = ++request;
        void Promise.all([appWindow.isMaximized(), appWindow.isFullscreen()])
          .then(([maximized, fullscreen]) => {
            if (disposed || currentRequest !== request) return;
            setWindowState(previous => previous.maximized === maximized && previous.fullscreen === fullscreen
              ? previous : { maximized, fullscreen });
          })
          .catch(error => {
            if (!disposed && !reportedStateError) {
              reportedStateError = true;
              errorRef.current?.(`${t('Could not read the window state', 'Không đọc được trạng thái cửa sổ')}: ${String(error)}`);
            }
          });
      });
    };

    refreshRef.current = refresh;
    refresh();
    void appWindow.onResized(refresh)
      .then(dispose => {
        if (disposed) return Promise.resolve(dispose());
        unlisten = dispose;
      })
      .catch(error => {
        if (!disposed) errorRef.current?.(`${t('Could not monitor the window size', 'Không theo dõi được kích thước cửa sổ')}: ${String(error)}`);
      });

    return () => {
      disposed = true;
      refreshRef.current = () => {};
      if (frame !== null) cancelAnimationFrame(frame);
      void Promise.resolve(unlisten?.()).catch(() => {});
    };
  }, [appWindow]);

  const perform = useCallback((action: () => Promise<void>, failure: string, refresh = false) => {
    // Call synchronously from the mouse event. Wayland needs the current input
    // serial for move/resize; do not defer the native invocation through a timer.
    void action()
      .then(() => { if (refresh) refreshRef.current(); })
      .catch(error => errorRef.current?.(`${failure}: ${String(error)}`));
  }, []);

  const drag = useCallback((event: MouseEvent<HTMLElement>) => {
    if (!appWindow || event.button !== 0 || event.defaultPrevented) return;
    const target = event.target;
    if (target instanceof Element && target.closest('button, input, textarea, select, a, [contenteditable="true"], [role="button"], [role="textbox"], [role="menu"], [data-window-no-drag]')) return;
    event.preventDefault();
    if (event.detail === 2) {
      if (!windowState.fullscreen) perform(() => appWindow.toggleMaximize(), t('Could not toggle maximization', 'Không thay đổi được kích thước cửa sổ'), true);
    } else if (event.detail === 1 && !windowState.fullscreen) {
      perform(() => appWindow.startDragging(), t('Could not drag the window', 'Không kéo được cửa sổ'));
    }
  }, [appWindow, windowState.fullscreen, perform]);

  const close = useCallback(() => {
    // close() emits CloseRequested so App can save pending edits first.
    // destroy() would bypass that safeguard and must not be used here.
    if (appWindow) perform(() => appWindow.close(), t('Could not close the window', 'Không đóng được cửa sổ'));
  }, [appWindow, perform]);
  const minimize = useCallback(() => {
    if (appWindow) perform(() => appWindow.minimize(), t('Could not minimize the window', 'Không thu nhỏ được cửa sổ'));
  }, [appWindow, perform]);
  const chrome = useMemo(() => ({ native: !!appWindow, close, minimize, drag }), [appWindow, close, minimize, drag]);

  const resize = (event: MouseEvent<HTMLDivElement>, direction: ResizeDirection) => {
    if (!appWindow || event.button !== 0 || tiled || windowState.maximized || windowState.fullscreen) return;
    event.preventDefault();
    event.stopPropagation();
    perform(() => appWindow.startResizeDragging(direction), t('Could not resize the window', 'Không đổi được kích thước cửa sổ'));
  };

  const stateClass = `${windowState.maximized ? ' is-maximized' : ''}${windowState.fullscreen ? ' is-fullscreen' : ''}${tiled ? ' is-tiled' : ''}`;

  return <WindowChromeContext.Provider value={chrome}><div className={`window-frame${stateClass}`} data-native={appWindow ? 'true' : 'false'}>
    {fallbackTitlebar && <WindowDragRegion as="header" className="window-startup-toolbar" aria-label={t('Window toolbar', 'Thanh công cụ cửa sổ')}>
      <WindowControls />
      <span className="window-startup-title">rs_notes</span>
    </WindowDragRegion>}
    <div className="window-content">{children}</div>
    {appWindow && !tiled && !windowState.maximized && !windowState.fullscreen && resizeDirections.map(direction =>
      <div key={direction} className="window-resize-handle" data-direction={direction}
        aria-hidden="true" onMouseDown={event => resize(event, direction)} />,
    )}
  </div></WindowChromeContext.Provider>;
}

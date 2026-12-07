import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, X } from 'lucide-react';
import './window-frame.css';

interface WindowFrameProps {
  children: ReactNode;
  onError?: (message: string) => void;
}

type ResizeDirection = Parameters<ReturnType<typeof getCurrentWindow>['startResizeDragging']>[0];

const resizeDirections: ResizeDirection[] = [
  'North', 'NorthEast', 'East', 'SouthEast',
  'South', 'SouthWest', 'West', 'NorthWest',
];

/** Native operations belong to the actual window; the browser preview is inert. */
export function WindowFrame({ children, onError }: WindowFrameProps) {
  const [appWindow] = useState(() => isTauri() ? getCurrentWindow() : null);
  const [windowState, setWindowState] = useState({ maximized: false, fullscreen: false });
  const errorRef = useRef(onError);
  const refreshRef = useRef<() => void>(() => {});
  errorRef.current = onError;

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
              errorRef.current?.(`Không đọc được trạng thái cửa sổ: ${String(error)}`);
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
        if (!disposed) errorRef.current?.(`Không theo dõi được kích thước cửa sổ: ${String(error)}`);
      });

    return () => {
      disposed = true;
      refreshRef.current = () => {};
      if (frame !== null) cancelAnimationFrame(frame);
      void Promise.resolve(unlisten?.()).catch(() => {});
    };
  }, [appWindow]);

  const perform = (action: () => Promise<void>, failure: string, refresh = false) => {
    // Call synchronously from the mouse event. Wayland needs the current input
    // serial for move/resize; do not defer the native invocation through a timer.
    void action()
      .then(() => { if (refresh) refreshRef.current(); })
      .catch(error => errorRef.current?.(`${failure}: ${String(error)}`));
  };

  const drag = (event: MouseEvent<HTMLElement>) => {
    if (!appWindow || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    if (event.detail === 2) {
      if (!windowState.fullscreen) perform(() => appWindow.toggleMaximize(), 'Không thay đổi được kích thước cửa sổ', true);
    } else if (event.detail === 1 && !windowState.fullscreen) {
      perform(() => appWindow.startDragging(), 'Không kéo được cửa sổ');
    }
  };

  const resize = (event: MouseEvent<HTMLDivElement>, direction: ResizeDirection) => {
    if (!appWindow || event.button !== 0 || windowState.maximized || windowState.fullscreen) return;
    event.preventDefault();
    event.stopPropagation();
    perform(() => appWindow.startResizeDragging(direction), 'Không đổi được kích thước cửa sổ');
  };

  const stateClass = `${windowState.maximized ? ' is-maximized' : ''}${windowState.fullscreen ? ' is-fullscreen' : ''}`;
  const browserHint = 'Chỉ dùng trong ứng dụng desktop';

  return <div className={`window-frame${stateClass}`} data-native={appWindow ? 'true' : 'false'}>
    <header className="window-titlebar" aria-label="Thanh tiêu đề cửa sổ" onMouseDown={drag}>
      <div className="window-controls" role="group" aria-label="Điều khiển cửa sổ">
        <button
          type="button" className="window-control window-close"
          aria-label="Đóng cửa sổ" title={appWindow ? 'Đóng cửa sổ' : browserHint}
          disabled={!appWindow} onMouseDown={event => event.stopPropagation()}
          onClick={() => {
            // close() emits CloseRequested so App can save pending edits first.
            // destroy() would bypass that safeguard and must not be used here.
            if (appWindow) perform(() => appWindow.close(), 'Không đóng được cửa sổ');
          }}
        ><X size={13} strokeWidth={1.9} aria-hidden="true" /></button>
        <button
          type="button" className="window-control window-minimize"
          aria-label="Thu nhỏ cửa sổ" title={appWindow ? 'Thu nhỏ cửa sổ' : browserHint}
          disabled={!appWindow} onMouseDown={event => event.stopPropagation()}
          onClick={() => { if (appWindow) perform(() => appWindow.minimize(), 'Không thu nhỏ được cửa sổ'); }}
        ><Minus size={13} strokeWidth={1.9} aria-hidden="true" /></button>
      </div>
      <span className="window-title" aria-hidden="true">Mộc Notes</span>
    </header>
    <div className="window-content">{children}</div>
    {appWindow && !windowState.maximized && !windowState.fullscreen && resizeDirections.map(direction =>
      <div key={direction} className="window-resize-handle" data-direction={direction}
        aria-hidden="true" onMouseDown={event => resize(event, direction)} />,
    )}
  </div>;
}

import type { ReactNode } from 'react';
import {
  WindowFrame as DesktopFrame, WindowControls as DesktopControls,
  WindowDragRegion, useBeforeClose, type BeforeClose,
} from '@pleiades/desktop';
import { t } from '../lib/i18n';
import './window-frame.css';

export { WindowDragRegion };

export function WindowControls({ side }: { side?: 'left' | 'right' }) {
  return <DesktopControls side={side} labels={{
    group: t('Window controls', 'Điều khiển cửa sổ'),
    close: t('Close window', 'Đóng cửa sổ'),
    minimize: t('Minimize window', 'Thu nhỏ cửa sổ'),
    maximize: t('Maximize window', 'Phóng to cửa sổ'),
    restore: t('Restore window', 'Khôi phục cửa sổ'),
    unavailable: t('Available in the desktop app', 'Chỉ dùng trong ứng dụng desktop'),
  }} />;
}

function SaveGuard({ beforeClose }: { beforeClose: BeforeClose }) {
  useBeforeClose(beforeClose);
  return null;
}

interface WindowFrameProps {
  children: ReactNode;
  onError: (message: string) => void;
  beforeClose: BeforeClose;
  fallbackTitlebar?: boolean;
}

export function WindowFrame({ children, onError, beforeClose, fallbackTitlebar }: WindowFrameProps) {
  return <DesktopFrame className="window-frame" onError={onError}>
    <SaveGuard beforeClose={beforeClose} />
    {fallbackTitlebar && <WindowDragRegion as="header" className="window-startup-toolbar"
      aria-label={t('Window toolbar', 'Thanh công cụ cửa sổ')}>
      <WindowControls side="left" />
      <span className="window-startup-title app-brand">Notes</span>
      <WindowControls side="right" />
    </WindowDragRegion>}
    {children}
  </DesktopFrame>;
}

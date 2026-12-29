import { Columns3, FileText, Folder, List, Check } from 'lucide-react';
import { panelOrders, type PanelOrder } from '../lib/column-layout';
import { t } from '../lib/i18n';

const icons = { folder: Folder, list: List, editor: FileText };

export const layoutOptions = Object.keys(panelOrders) as PanelOrder[];

export function describeLayout(order: PanelOrder) {
  const names = { folder: t('Folders', 'Thư mục'), list: t('List', 'Danh sách'), editor: t('Editor', 'Nội dung') };
  return panelOrders[order].map(panel => names[panel]).join(' · ');
}

export function PanelPicker({ value, onChange }: { value: PanelOrder; onChange: (order: PanelOrder) => void }) {
  return <section className="settings-section layout-section" aria-labelledby="panel-order-label">
    <h3 id="panel-order-label"><Columns3 size={16}/>{t('Panel layout', 'Bố cục các cột')}</h3>
    <div className="panel-choices">
      {layoutOptions.map(order => {
        const panels = panelOrders[order];
        return <button type="button" key={order} aria-pressed={value === order} onClick={() => onChange(order)}>
          <span className="panel-diagram" aria-hidden>
            {panels.map(panel => {
              const Icon = icons[panel];
              return <span key={panel} data-panel={panel}><Icon size={14}/></span>;
            })}
          </span>
          <span className="panel-description">{describeLayout(order)}</span>
          {value === order && <Check size={14} aria-hidden/>}
        </button>;
      })}
    </div>
  </section>;
}

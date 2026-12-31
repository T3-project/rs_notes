import { Columns3, FileText, Folder, List, Check, Tags } from 'lucide-react';
import { panelOrders, type PanelOrder } from '../lib/column-layout';
import { t } from '../lib/i18n';

const icons = { tags: Tags, folder: Folder, list: List, editor: FileText };

export const layoutOptions = Object.keys(panelOrders) as PanelOrder[];

export function describeLayout(order: PanelOrder) {
  const names = { tags: t('Tags', 'Thẻ'), folder: t('Folders', 'Thư mục'), list: t('List', 'Danh sách'), editor: t('Editor', 'Nội dung') };
  const sequence = panelOrders[order].map(panel => names[panel]);
  const joined = order === 'folder-list-editor-tags' ? 0 : 2;
  sequence.splice(joined, 2, sequence.slice(joined, joined + 2).join(' & '));
  return sequence.join(' · ');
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

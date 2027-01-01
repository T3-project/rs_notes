import { useState } from 'react';
import { Check, ChevronRight, Minus, Plus } from 'lucide-react';
import { t } from '../lib/i18n';
import { normalizeSearch, toggleId } from '../lib/model';
import { groupTags, KindIcon } from './TagGroups';
import type { Tag } from '../types';

export function TagPicker({
  sections,
  recent,
  total,
  count,
  toggle,
  create,
}: {
  sections: ReturnType<typeof groupTags>;
  recent: string[];
  total: number;
  count: (id: string) => number;
  toggle: (tag: Tag, remove: boolean) => void;
  create: (name: string) => void;
}) {
  const [q, search] = useState('');
  const [kind, choose] = useState('');
  const [folded, fold] = useState<string[]>([]);
  const term = normalizeSearch(q);
  const groups = new Map<string, { tag: Tag; kind: (typeof sections)[number]['kind']; n: number }[]>();
  const assigned = 'assigned',
    last = 'recent';
  const labels = new Map([
    [assigned, t('Assigned', 'Đã gắn')],
    [last, t('Recent', 'Gần đây')],
  ]);
  groups.set(assigned, []);
  groups.set(last, []);
  for (const section of sections) {
    if (kind && section.kind !== kind) continue;
    for (const tag of section.tags) {
      if (term && !normalizeSearch(section.name + ' ' + tag.name).includes(term)) continue;
      const n = count(tag.id);
      const key = n ? assigned : recent.includes(tag.id) ? last : 'group:' + section.name;
      if (!labels.has(key)) labels.set(key, section.name || t('Ungrouped', 'Chưa có nhóm'));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push({ tag, kind: section.kind, n });
    }
  }
  groups.get(last)!.sort((a, b) => recent.indexOf(a.tag.id) - recent.indexOf(b.tag.id));
  const empty = ![...groups.values()].some((list) => list.length);
  return (
    <>
      <input
        type="search"
        className="tag-search"
        aria-label={t('Find a tag', 'Tìm thẻ trong menu')}
        placeholder={t('Find tags or groups', 'Tìm thẻ hoặc nhóm')}
        value={q}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && empty && term && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            e.stopPropagation();
            create(q.trim());
          }
        }}
        onChange={(e) => {
          fold([]);
          search(e.target.value);
          e.target.parentElement!.querySelector('.picker-body')!.scrollTop = 0;
        }}
      />
      <div className="tag-types">
        {['', 'temporal', 'dynamic', 'static'].map((key, i) => (
          <button key={key} aria-pressed={kind === key} onClick={() => choose(key)}>
            {[t('All', 'Tất cả'), t('Time', 'Thời gian'), t('State', 'Trạng thái'), t('Static', 'Phân loại')][i]}
          </button>
        ))}
      </div>
      <div className="picker-body">
        {empty && (
          <div className="menu-heading" role="status">
            {t('No matching tags', 'Không tìm thấy thẻ')}
          </div>
        )}
        {[...groups].map(
          ([name, items]) =>
            !!items.length && (
              <div key={name}>
                <button
                  className="tag-group-heading"
                  aria-expanded={!folded.includes(name)}
                  onClick={() => fold(toggleId(folded, name))}
                >
                  <ChevronRight size={13} />
                  {labels.get(name)}
                </button>
                {!folded.includes(name) &&
                  items.map(({ tag, kind, n }) => (
                    <button
                      role="menuitem"
                      key={tag.id}
                      data-hint-tag={tag.id}
                      aria-label={tag.id.startsWith('builtin:')?tag.group+' · '+tag.name:tag.name}
                      aria-current={n === total}
                      aria-description={n + ' / ' + total}
                      onClick={(event) => {
                        if (kind === 'static')
                          event.currentTarget
                            .closest('.tag-picker')
                            ?.querySelector('input')
                            ?.focus({ preventScroll: true });
                        toggle(tag, n === total);
                      }}
                    >
                      <KindIcon tag={tag} kind={kind} />
                      <span>{tag.name}</span>
                      {(name === assigned || name === last) && <small>{tag.group}</small>}
                      {n === total ? (
                        <Check size={15} />
                      ) : (
                        n > 0 && (
                          <>
                            <small>
                              {n}/{total}
                            </small>
                            <Minus size={14} />
                          </>
                        )
                      )}
                    </button>
                  ))}
              </div>
            )
        )}
      </div>
      <button className="tag-create" role="menuitem" onClick={() => create(q.trim())}>
        <Plus size={15} />
        {term ? t('Create ', 'Tạo ') + '“' + q.trim() + '”' : t('New tag…', 'Thẻ mới…')}
      </button>
    </>
  );
}

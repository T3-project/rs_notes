import { Fragment, useState, type ReactNode } from 'react';
import { CalendarClock, Search, X, CircleDot, Tag as TagIcon, ChevronDown } from 'lucide-react';
import { toggleId, normalizeSearch } from '../lib/model';
import type { Tag, TagGroup, TagKind } from '../types';
import { t } from '../lib/i18n';

import { tagSwatch } from '../lib/palette';
import { builtin, groupKey } from '../lib/tag-groups';

export const tagIcons = { static: TagIcon, temporal: CalendarClock, dynamic: CircleDot };
export function KindIcon({ kind = 'static', tag, size = 16 }: { kind?: TagKind; tag: Tag; size?: number }) {
  const Icon = tagIcons[kind];
  return <Icon size={size} aria-hidden style={{ color: tagSwatch(tag).tone }} />;
}
export function groupTags(tags: Tag[], policies?: TagGroup[]) {
  const groups = new Map<string, { name: string; tags: Tag[] }>();
  const ungrouped: Tag[] = [];
  for (const tag of tags) {
    const name = tag.group?.trim();
    if (!name) {
      ungrouped.push(tag);
      continue;
    }
    const key = groupKey(name);
    if (!groups.has(key)) groups.set(key, { name, tags: [] });
    groups.get(key)!.tags.push(tag);
  }
  for (const policy of policies ?? []) {
    if (policy.kind !== 'dynamic') continue;
    const index = new Map(policy.order.map((id, i) => [id, i]));
    groups.get(policy.key)?.tags.sort((a, b) => (index.get(a.id) ?? Infinity) - (index.get(b.id) ?? Infinity));
  }
  const sections = [...groups.values()];
  if (ungrouped.length) sections.push({ name: '', tags: ungrouped });
  sections.sort((a,b)=>Number(builtin(a.tags[0].id))-Number(builtin(b.tags[0].id)));
  return sections.map(({ name, tags }) => ({
    name,
    kind: policies?.find(group => group.key === groupKey(name))?.kind ?? 'static',
    tags,
    heading: name || (groups.size ? t('Ungrouped', 'Chưa có nhóm') : undefined),
  }));
}

export function TagSections({ sections, children, filters }: {
  sections: ReturnType<typeof groupTags>;
  children: (tag: Tag, kind: TagKind) => ReactNode;
  // The sidebar can collapse sections. Menus and search always show every tag.
  filters?: string[];
}) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return sections.map(({ name, heading, tags, kind }) => {
    const hidden = !!heading && !!filters && collapsed.includes(name);
    const active = hidden && filters?.some((id) => tags.some((tag) => tag.id === id));
    return (
      <Fragment key={name}>
        {heading && (filters ? (
          <button
            className={active ? 'tag-group-heading tag-toggle active' : 'tag-group-heading tag-toggle'}
            aria-expanded={!hidden}
            data-hint-overflow="" data-hint-text={heading}
            onClick={() => setCollapsed(toggleId(collapsed, name))}
          >
            <ChevronDown size={13} aria-hidden="true" />
            <span>{heading}</span>
          </button>
        ) : <div className="tag-group-heading" data-hint-text={heading}>{heading}</div>)}
        {!hidden && tags.map(tag => children(tag, kind))}
      </Fragment>
    );
  });
}

export function TagBrowser({ sections, filters, add, children }: {
  add: ReactNode;
  sections: ReturnType<typeof groupTags>;
  filters: string[];
  children: (tag: Tag, kind: TagKind) => ReactNode;
}) {
  const [kind, choose] = useState<TagKind>();
  const [query, search] = useState<string>();
  const term = normalizeSearch(query ?? '');
  const matching = kind ? sections.filter(section => section.kind === kind) : sections;
  const shown = !term ? matching : matching.map(section => ({
    ...section,
    tags: section.tags.filter(tag => normalizeSearch(section.name + ' ' + tag.name).includes(term)),
  })).filter(section => section.tags.length);
  const searchLabel = t('Search tags', 'Tìm thẻ');
  const types = [
    ['temporal', CalendarClock, t('Temporal tags', 'Thẻ thời gian')],
    ['dynamic', CircleDot, t('Dynamic tags', 'Thẻ động')],
    ['static', TagIcon, t('Static tags', 'Thẻ tĩnh')],
  ] as const;
  return <>
    <div className="tags-heading">
      <div role="group" aria-label={t('Tag type', 'Loại thẻ')}>
        {types.map(([type, Icon, label]) => (
          <button key={type} aria-label={label} aria-pressed={type === kind}
            data-hint-text={type === kind ? t('Show all tags', 'Hiện tất cả thẻ') : label}
            onClick={() => choose(type === kind ? undefined : type)}>
            <Icon size={16} aria-hidden />
          </button>
        ))}
      </div>
      <button className="tag-find" aria-expanded={query !== undefined} aria-label={searchLabel}
        onClick={() => search(query === undefined ? '' : undefined)}><Search size={16}/></button>
      {add}
    </div>
    {query !== undefined && <div className="search-row">
      <input autoFocus aria-label={searchLabel} placeholder={searchLabel} value={query} onChange={e => search(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.stopPropagation();
            search(undefined);
            document.querySelector<HTMLButtonElement>('.tag-find')?.focus();
          }
        }}/>
      <button aria-label={t('Close search','Đóng tìm kiếm')} onClick={()=>search(undefined)}><X size={15}/></button>
    </div>}
    <nav className="folder-navigation tag-list">
      {term && !shown.length && <p role="status">{t('No matching tags','Không tìm thấy thẻ')}</p>}
      {!term && kind && !shown.length && <p>{t('No tags of this type', 'Chưa có thẻ loại này')}</p>}
      <TagSections sections={shown} filters={term ? undefined : filters}>{children}</TagSections>
    </nav>
  </>;
}

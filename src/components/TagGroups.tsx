import { Fragment, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { toggleId } from '../lib/model';
import type { Tag, TagGroup } from '../types';
import { t } from '../lib/i18n';

import { groupKey } from '../lib/tag-groups';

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
  return sections.map(({ name, tags }) => ({
    name,
    tags,
    heading: name || (groups.size ? t('Ungrouped', 'Chưa có nhóm') : undefined),
  }));
}

export function TagSections({ sections, children, filters }: {
  sections: ReturnType<typeof groupTags>;
  children: (tag: Tag) => ReactNode;
  // The sidebar can collapse sections. Menus and search always show every tag.
  filters?: string[];
}) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return sections.map(({ name, heading, tags }) => {
    const hidden = !!heading && collapsed.includes(name);
    const active = hidden && filters?.some((id) => tags.some((tag) => tag.id === id));
    return (
      <Fragment key={name}>
        {heading && (filters ? (
          <button
            className={active ? 'tag-group-heading tag-toggle active' : 'tag-group-heading tag-toggle'}
            aria-expanded={!hidden}
            data-hint-text={heading}
            onClick={() => setCollapsed(toggleId(collapsed, name))}
          >
            <ChevronDown size={13} aria-hidden="true" />
            <span>{heading}</span>
          </button>
        ) : <div className="tag-group-heading" data-hint-text={heading}>{heading}</div>)}
        {!hidden && tags.map(children)}
      </Fragment>
    );
  });
}

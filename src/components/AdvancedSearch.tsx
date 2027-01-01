import { useState } from 'react';
import { groupTags, TagSections, KindIcon } from './TagGroups';
import type { View, LibraryInfo } from '../types';
import { t } from '../lib/i18n';
import { toggleFilter } from '../lib/tag-groups';
import type { Filters } from '../lib/model';

export default function AdvancedSearch({
  workspace,
  view,
  filters,
  query,
  apply,
}: {
  workspace: LibraryInfo;
  view: View;
  filters: Filters;
  query: string;
  apply: (scope: View, filters: Filters, query: string) => void;
}) {
  const [text, setText] = useState(query);
  const [scope, setScope] = useState(view);
  const [draft, setDraft] = useState(filters);
  const dates = [
    ['created', t('Created', 'Ngày tạo')],
    ['updated', t('Modified', 'Ngày chỉnh sửa')],
  ] as const;
  const invalid = dates.some(([field]) => (draft[`${field}From`] || '') > (draft[`${field}To`] || '9999-12-31'));
  return (
    <form
      className="advanced"
      onSubmit={(event) => {
        event.preventDefault();
        if (!invalid) apply(scope, draft, text.trim());
      }}
    >
      <input
        autoFocus
        type="search"
        className="dialog-input"
        aria-label={t('Keywords', 'Từ khoá')}
        placeholder={t('Keywords', 'Từ khoá')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <label>
        {t('Search in', 'Tìm trong')}
        <select
          value={scope}
          onChange={(e) => {
            setScope(e.target.value as View);
            setDraft({ ...draft, folder: undefined });
          }}
        >
          <option value="all">{t('All notes', 'Tất cả ghi chú')}</option>
          <option value="pinned">{t('Pinned', 'Đã ghim')}</option>
          <option value="archive">{t('Archive', 'Kho lưu trữ')}</option>
          {workspace.folders.map((f) => (
            <option key={f.id} value={'folder:' + f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('Match', 'Nội dung')}
        <select
          disabled={scope === 'archive'}
          value={scope === 'archive' ? 'title' : draft.field || 'both'}
          onChange={(e) => setDraft({ ...draft, field: e.target.value as Filters['field'] })}
        >
          <option value="both">{t('Title and body', 'Tiêu đề và nội dung')}</option>
          <option value="title">{t('Title only', 'Chỉ tiêu đề')}</option>
          <option value="body">{t('Body only', 'Chỉ nội dung')}</option>
        </select>
      </label>
      {(['static','dynamic','temporal'] as const).map(category=>{
        const sections=groupTags(workspace.tags,workspace.tagGroups).filter(s=>s.kind===category&&s.tags[0].id!=='builtin:draft');
        if(!sections.length)return null;
        const title=category==='static'?t('Tags','Thẻ'):category==='dynamic'?t('Status','Trạng thái'):t('Time','Thời gian');
        return <div key={category} role="group" aria-label={title}>
          <strong>{title}</strong>
          <TagSections sections={sections}>
            {(tag, kind) => (
              <button
                key={tag.id}
                data-hint-tag={tag.id}
                type="button"
                aria-pressed={draft.tags.includes(tag.id)}
                onClick={() => setDraft({ ...draft, tags: toggleFilter(draft.tags, workspace.tagGroups, tag.id) })}
              >
                <KindIcon kind={kind} tag={tag} size={14} />
                {tag.name}
              </button>
            )}
          </TagSections>
        </div>
      })}
      {(draft.deadline || workspace.tagGroups?.some((g) => g.kind === 'temporal')) && (
        <label>
          {t('Deadline', 'Hạn')}
          <select value={draft.deadline ?? ''}
            onChange={(e) => setDraft({ ...draft, deadline: (e.target.value || undefined) as Filters['deadline'] })}>
            <option value="">{t('Any', 'Tất cả')}</option>
            <option value="unlimited">{t('No deadline','Vô thời hạn')}</option>
            <option value="running">{t('Running','Đang đếm xuôi')}</option>
            <option value="stopped">{t('Stopped','Đã dừng')}</option>
            <option value="open">{t('Incomplete', 'Chưa hoàn thành')}</option>
            <option value="soon">{t('Due in 24 hours', 'Đến hạn trong 24 giờ')}</option>
            <option value="overdue">{t('Overdue', 'Quá hạn')}</option>
            <option value="completed">{t('Completed', 'Đã hoàn thành')}</option>
          </select>
        </label>
      )}
      {dates.map(([field, label]) => (
        <fieldset key={field}>
          <legend>{label}</legend>
          {(['From', 'To'] as const).map((edge, i) => (
            <label key={edge}>
              {i ? t('To', 'Đến') : t('From', 'Từ')}
              <input
                type="date"
                aria-invalid={invalid && (draft[`${field}From`] || '') > (draft[`${field}To`] || '9999-12-31')}
                aria-describedby={invalid ? 'date-error' : undefined}
                aria-label={label + ' ' + (i ? t('to', 'đến') : t('from', 'từ'))}
                value={draft[`${field}${edge}`] || ''}
                onChange={(e) => setDraft({ ...draft, [field + edge]: e.target.value })}
              />
            </label>
          ))}
        </fieldset>
      ))}
      {invalid && (
        <small role="alert" id="date-error">{t('End date precedes start date.', 'Ngày kết thúc trước ngày bắt đầu.')}</small>
      )}
      {scope !== 'pinned' && (
        <label>
          <input
            type="checkbox"
            checked={!!draft.pinned}
            onChange={(e) => setDraft({ ...draft, pinned: e.target.checked })}
          />
          {t('Pinned only', 'Chỉ ghi chú đã ghim')}
        </label>
      )}
      {scope === 'archive' && (
        <select
          aria-label={t('Folder', 'Thư mục')}
          value={draft.folder ?? ''}
          onChange={(e) => setDraft({ ...draft, folder: e.target.value })}
        >
          <option value="">{t('All folders', 'Tất cả thư mục')}</option>
          {workspace.folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      )}
      <div className="dialog-actions">
        <button
          type="button"
          onClick={() => {
            setScope('all');
            setDraft({ tags: [] });
            setText('');
          }}
        >
          {t('Reset', 'Đặt lại')}
        </button>
        <button type="submit" disabled={invalid}>
          {t('Search', 'Tìm kiếm')}
        </button>
      </div>
    </form>
  );
}

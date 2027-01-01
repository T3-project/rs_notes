import type { LibraryInfo, Tag, Folder } from '../types';
import { t } from './i18n';
import type { Filters } from './model';
import { normalizeSearch as fold } from './model';
import { builtin, policyFor } from './tag-groups';
import type { Template } from './workspace';

export type Command =
  | { op: 'notes'; filters: Filters }
  | { op: 'tags'; items: Tag[] }
  | { op: 'folders'; items: Folder[] }
  | {
      op: 'create';
      entity: string;
      name: string;
      desc?: string;

      group?: string;
      folder?: Folder;
      template?: Template;
    };
export const fields: Record<string, string[]> = {
  'find note': ['folder', 'tag', 'status', 'group', 'title', 'text', 'deadline'],
  'find tag': ['name', 'group'],
  'find folder': ['name'],
  'create note': ['title', 'folder', 'template'],
  'create folder': ['name', 'desc'],
  'create tag': ['name', 'group', 'desc'],
};
const classificationTags=(lib:LibraryInfo)=>lib.tags.filter(tag=>!builtin(tag.id)&&(policyFor(lib.tagGroups,tag.id)?.kind??'static')==='static');
const states=(lib:LibraryInfo)=>lib.tags.filter(tag=>policyFor(lib.tagGroups,tag.id)?.kind==='dynamic');
const deadlines = ['open', 'soon', 'overdue', 'completed', 'unlimited', 'running', 'stopped'];
const eq = (a: string, b: string) => a.normalize().toLowerCase() === b.normalize().toLowerCase();
function resolve<T extends { name: string }>(list: T[], value: string) {
  const exact = list.filter((x) => eq(x.name, value));
  const found = exact.length ? exact : list.filter((x) => fold(x.name) === fold(value));
  if (found.length !== 1)
    throw Error(
      (found.length ? t('Ambiguous name', 'Tên trùng') : t('Unknown name', 'Không tìm thấy tên')) + ' · ' + value
    );
  return found[0];
}
export function parseCommand(raw: string, lib: LibraryInfo, templates: Template[]): Command {
  const tokens: string[] = [];
  const source = raw.trim();
  if (source.length > 4096) throw Error(t('Command too long', 'Lệnh quá dài'));
  for (const match of source.matchAll(/"(?:\\.|[^"\\])*"|[^\s",:]+|[",:]/gu)) {
    const token = match[0];
    const before = source[match.index - 1];
    if (before && !/[\s,:]/.test(before) && ![',', ':'].includes(token))
      throw Error(t('Expected a space before', 'Cần khoảng trắng trước') + ' · ' + token);
    if (token.startsWith('"') && token.length > 1 && !token.slice(1, -1).trim())
      throw Error(t('Empty value', 'Giá trị trống'));
    tokens.push(token);
  }
  const read = () => {
    const word = tokens.shift() ?? '';
    if (!word || ['"', ':', ',', '""'].includes(word))
      throw Error(t('Missing value or closing quote', 'Thiếu giá trị hoặc dấu nháy đóng'));
    return word.startsWith('"') ? word.slice(1, -1).replace(/\\(["\\])/g, '$1') : word;
  };
  const create = tokens[0] === 'create';
  if (create || tokens[0] === 'find') tokens.shift();
  const entity = read();
  const allowed = fields[(create ? 'create ' : 'find ') + entity];
  if (!allowed) throw Error(t('Choose note, tag or folder', 'Chọn note, tag hoặc folder'));
  const clauses: Record<string, string[][]> = {};
  while (tokens.length) {
    let field = entity === 'note' ? 'title' : 'name';
    if (tokens[1] === ':') {
      field = read();
      tokens.shift();
    }
    if (!allowed.includes(field)) throw Error(t('Unknown field', 'Trường không hợp lệ') + ' · ' + field);
    const values = [read()];
    while (tokens[0] === ',') {
      tokens.shift();
      values.push(read());
    }
    if (create && (values.length !== 1 || clauses[field]))
      throw Error(t('Choose one value', 'Chọn một giá trị') + ' · ' + field);
    if (field === 'deadline') {
      const opts = deadlines;
      for (const v of values) if (!opts.includes(v)) throw Error(field + ' · ' + opts.join(', '));
    }
    (clauses[field] ??= []).push(values);
  }
  const first = (key: string) => clauses[key]?.[0]?.[0];
  if (create) {
    const group = first('group')?.trim();
    if(group && lib.tagGroups?.some(g=>eq(g.key,group)&&g.kind!=='static'))
      throw Error(t('Choose another group name','Hãy chọn tên nhóm khác'));
    return {
      op: 'create',
      entity,
      name: (first('name') ?? first('title') ?? '').trim(),
      desc: first('desc'),
      group,

      folder: first('folder') ? resolve(lib.folders, first('folder')) : undefined,
      template: first('template') ? resolve(templates, first('template')) : undefined,
    };
  }
  const matches = (key: string, name: string) =>
    (clauses[key] ?? []).every((row) => row.some((s) => fold(name).includes(fold(s))));
  const tags = classificationTags(lib).filter(
    (tag) =>
      matches('group', tag.group ?? '') &&

      matches('name', tag.name)
  );
  if (entity === 'tag') return { op: 'tags', items: tags };
  if (entity === 'folder') return { op: 'folders', items: lib.folders.filter((f) => matches('name', f.name)) };
  const filters: Filters = { tags: [], expression: raw.trim(), titles: clauses.title, texts: clauses.text };
  filters.folders = clauses.folder?.map((set) => set.map((name) => resolve(lib.folders, name).id));
  if (clauses.tag)
    filters.tagSets = clauses.tag.map((set) =>
      set
        .map((name) => resolve(tags.some(tag=>fold(tag.name)===fold(name)) ? tags : classificationTags(lib), name))
        .filter((tag) => tags.includes(tag))
        .map((tag) => tag.id)
    );
  else if (clauses.group) filters.tagSets = [tags.map((tag) => tag.id)];
  if(clauses.status) (filters.tagSets??=[]).push(...clauses.status.map(set=>set.map(name=>resolve(states(lib),name).id)));
  if (clauses.deadline) {
    if (clauses.deadline.flat().length === 1) filters.deadline = first('deadline') as Filters['deadline'];
    else filters.deadlineSets = clauses.deadline as Filters['deadlineSets'];
  }
  return { op: 'notes', filters };
}

export function complete(raw: string, lib: LibraryInfo, templates: Template[]) {
  const commands = Object.keys(fields);
  const labels = [
    t('Find notes', 'Tìm ghi chú'),
    t('Find tags', 'Tìm thẻ'),
    t('Find folders', 'Tìm thư mục'),
    t('Create note', 'Tạo ghi chú'),
    t('Create folder', 'Tạo thư mục'),
    t('Create tag', 'Tạo thẻ'),
  ];
  const key = commands.find(
    (cmd) =>
      raw === cmd ||
      raw.startsWith(cmd + ' ') ||
      (cmd.startsWith('find ') && (raw === cmd.slice(5) || raw.startsWith(cmd.slice(5) + ' ')))
  );
  if (!key) {
    const vi = ['Tìm ghi chú', 'Tìm thẻ', 'Tìm thư mục', 'Tạo ghi chú', 'Tạo thư mục', 'Tạo thẻ'];
    return commands
      .map((value, i) => ({ label: labels[i], value: value + ' ' }))
      .filter((x, i) => fold(x.value + ' ' + vi[i]).includes(fold(raw)));
  }
  const values: Record<string, string[]> = {
    tag: classificationTags(lib).map((x) => x.name),
    folder: lib.folders.map((x) => x.name),
    template: templates.map((x) => x.name),
    group: [...new Set(classificationTags(lib).flatMap((x) => (x.group ? [x.group] : [])))],
    status: states(lib).map(x=>x.name),
    deadline: deadlines,
    name:
      key === 'find tag'
        ? classificationTags(lib).map((x) => x.name)
        : key === 'find folder'
          ? lib.folders.map((x) => x.name)
          : [],
  };
  const current = /(?:^|\s)(\w+):(?:(?:"(?:\\.|[^"\\])*"|[^\s",]+),\s*)*("(?:\\.|[^"\\])*|[^\s",]*)$/.exec(raw);
  if (current) {
    const [, name, tail] = current;
    const prefix = raw.slice(0, raw.length - tail.length);
    if (!Object.hasOwn(values, name) || !fields[key].includes(name)) return [];
    return values[name]
      .filter((s) => fold(s).includes(fold(tail.replace(/^"/, '').replace(/\\(["\\])/g, '$1'))))
      .slice(0, 20)
      .map((label) => ({
        label,
        value: prefix + (/[\s,:"\\]/.test(label) ? JSON.stringify(label) : label) + ' ',
      }));
  }
  const partial = /\s([a-z]+)$/.exec(raw)?.[1] ?? '';
  if (partial && !key.endsWith(' ' + partial) && !fields[key].some((f) => f.startsWith(partial))) return [];
  const suffix = fields[key].some((f) => f.startsWith(partial)) && !key.endsWith(' ' + partial) ? partial : '';
  const start = raw.slice(0, raw.length - suffix.length).trimEnd() + ' ';
  return fields[key].filter((f) => f.startsWith(suffix)).map((f) => ({ label: f + ':', value: start + f + ':' }));
}

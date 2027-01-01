import { dayKey, eachTask, within, type Overview } from './planner';
// Isolated browser demo. Desktop always uses Rust and never reads browser notes.
import type { Draft } from './workspace';
import type { NoteDocument, Session, Folder, Tag, Move, TagGroup, Deadline } from '../types';
import { type Filters, normalizeSearch as fold } from './model';
import { docToPlainText } from './export';
import { builtin, systemGroups, systemTags, normalizeTags, nextState, assignTag, groupKey, matchesDeadline, policyFor } from './tag-groups';
import { QUICK } from './storage';
type Demo = NoteDocument & { moves?: number; history?:Session[] };
const key = 'notes.demo.v3';
const decode = () =>
  JSON.parse(localStorage.getItem(key) || 'null') ?? {
    folders: [{ id: QUICK, name: 'QuickNotes' }],
    tags: [],
    notes: [],
  };
const db: { folders: Folder[]; tags: Tag[]; tagGroups: TagGroup[]; notes: Demo[]; templates: (Draft & {source?:Pick<Demo,'createdAt'|'updatedAt'|'pinned'|'deadlines'|'sprints'|'history'|'timers'>})[]; prefs?: unknown } = decode();
db.tags ??= [];
db.tagGroups ??= [];
db.templates ??= [];
db.tags=[...db.tags.filter(t=>!builtin(t.id)),...systemTags];
db.tagGroups=[...db.tagGroups.filter(g=>!g.key.startsWith('\x01')),...systemGroups];
function normalize(n:Demo) {
  n.history=n.history?.filter(s=>n.tagIds.includes(s.tag) && policyFor(db.tagGroups,s.tag)?.kind==='temporal');
  n.timers=Object.fromEntries((n.history??[]).filter(s=>s.current).map(s=>[s.tag,{started:s.started,ended:s.ended}]));
  normalizeTags(n,db.tagGroups,n.history?.map(s=>s.tag));
}
for (const n of db.notes) {
  n.tagIds ??= [];
  n.revision ??= 1;
  normalize(n);
}
function summary({ content, history:_history, ...meta }: Demo) {
  return { ...meta, preview: docToPlainText(content).replace(/\s+/g, ' ').slice(0, 160) };
}
function configure(tags: Tag[], tag: Tag, policy?: TagGroup) {
  const key = groupKey(tag.group);
  const groups = db.tagGroups
    .map((g) => ({ ...g, order: g.order.filter((id) => id !== tag.id || g.key === key) }))
    .filter((g) => g.order.length && g.key !== key);
  const next = policy ?? db.tagGroups.find((g) => g.key === key);
  if (key && next && next.kind !== 'static') {
    const actual = tags.filter((t) => groupKey(t.group) === key).map((t) => t.id);
    const order = [...new Set([...next.order.filter((id) => actual.includes(id)), ...actual])];
    groups.push({ ...next, key, kind: next.kind, cycle: next.kind === 'dynamic' && next.cycle, order });
  }
  for (const item of db.templates) {
    if (groups.some(g=>g.kind==='dynamic' && item.tagIds?.filter(id=>g.order.includes(id)).length!>1))
      throw Error('Multiple states in one group');
  }
  for (const n of db.notes) {
    if (n.history?.some(s=>policyFor(groups,s.tag)?.kind!=='temporal')) throw Error('A timer still uses this group');
    if (groups.some((g) => g.kind === 'dynamic' && n.tagIds.filter((id) => g.order.includes(id)).length > 1))
      throw Error('Multiple states in one group');
    for (const [id, d] of Object.entries(n.deadlines ?? {})) {
      if (policyFor(groups, id)?.kind !== 'temporal' ||
          (d.finishTag && policyFor(groups, d.finishTag)?.kind !== 'dynamic'))
        throw Error('A deadline still uses this group');
    }
  }
  return groups;
}

function syncDeadlines(n: Demo) {
  for (const [id, d] of Object.entries(n.deadlines ?? {})) {
    if (!n.tagIds.includes(id)) delete n.deadlines![id];
    else if (d.finishTag) d.completedAt = n.tagIds.includes(d.finishTag) ? d.completedAt ?? Date.now() : null;
  }
}

export function preview(r: Record<string, any>): unknown {
  const find = (id: string) => db.notes.find((n) => n.id === id)!;
  const id = r.id;
  const ids = new Set<string>(r.ids);
  const rows = db.notes.filter((n) => ids.has(n.id));
  let result: unknown = null;
  switch (r.op) {
    case 'toTemplate': {
      if(rows.length!==ids.size||rows.some(n=>n.archivedAt)) throw Error('Note unavailable');
      const copies=rows.map(({id,title,folderId,content,tagIds,revision,createdAt,updatedAt,pinned,deadlines,timers,history,sprints})=>({
        id,folderId,content,title,tagIds,revision:revision+1,source:{createdAt,updatedAt,pinned,deadlines,timers,history,sprints},
        name:Array.from(title.trim().replace(/\s+/g,' ')).slice(0,64).join('').trim()||r.untitled,
      }));
      db.templates=db.templates.concat(copies);
      db.notes=db.notes.filter(n=>!ids.has(n.id));
      result=Object.fromEntries(copies.map(x=>[x.id,x.revision]));
      break;
    }
    case 'toNote': {
      const items=db.templates.filter(x=>ids.has(x.id));
      if(items.length!==ids.size||items.some(x=>r.versions[x.id]!==x.revision))throw Error('Template changed');
      const now=new Date().toISOString();
      const restored=items.map(({id,title,content,folderId,tagIds=[],source,revision})=>{
        const deadlines=structuredClone(source?.deadlines??{});
        for(const [tag,d] of Object.entries(deadlines)){
          if(!tagIds.includes(tag)||policyFor(db.tagGroups,tag)?.kind!=='temporal') delete deadlines[tag];
          if(d.finishTag&&policyFor(db.tagGroups,d.finishTag)?.kind!=='dynamic') d.finishTag=null;
        }
        const n={id,title,content,folderId,tagIds,history:source?.history,sprints:source?.sprints,preview:'',archivedAt:null,revision:revision+1,deadlines,
          createdAt:source?.createdAt??now,updatedAt:r.undo?source?.updatedAt??now:now,pinned:!!source?.pinned};
        syncDeadlines(n);
        normalize(n);
        return n;
      });
      db.notes=db.notes.concat(restored);
      db.templates=db.templates.filter(x=>!ids.has(x.id));
      break;
    }
    case 'templates':
      return db.templates.map(({content, source, ...rest})=>rest).sort((a,b)=>a.name.localeCompare(b.name));
    case 'templateContent':
      return structuredClone(db.templates.find((n) => n.id === id && n.revision === r.revision)!.content);
    case 'saveTemplate': {
      const old = db.templates.find((n) => n.id === r.item.id);
      if ((old?.revision ?? 0) !== r.item.revision || (old && old.folderId !== r.item.folderId))
        throw Error('Template conflict');
      const tags:string[]=r.item.tagIds??[];
      if(tags.some(id=>!db.tags.some(t=>t.id===id))||new Set(tags).size!==tags.length) throw Error('Invalid template tags');
      if(db.tagGroups.some(g=>g.kind==='dynamic'&&tags.filter(id=>g.order.includes(id)).length>1))
        throw Error('Multiple states in one group');
      const item = { ...structuredClone(r.item), revision: r.item.revision + 1 };
      if (old) Object.assign(old, item);
      else db.templates.push(item);
      break;
    }
    case 'deleteTemplate':
      if (!db.templates.some((item) => item.id === id && item.revision === r.revision))
        throw Error('Template conflict');
      db.templates = db.templates.filter((item) => item.id !== id);
      break;
    case 'prefs':
      return JSON.parse(localStorage.getItem('notes.preferences.v2') || 'null');
    case 'preferences':
      localStorage.setItem('notes.preferences.v2', JSON.stringify(r.value));
      return;
    case 'overview': {
      const result: Overview = { tasks: [], deadlines: [], notes: [], projects: [], scheduled: [] };
      const period = { from: r.from, until: r.until };
      const inPeriod = (value: number | string) => within(dayKey(new Date(value)), period);
      for (const note of db.notes) {
        if (note.archivedAt) continue;
        const {id, title, folderId, revision, createdAt, updatedAt} = note;
        const source = {id, title, folderId};
        if (inPeriod(createdAt) || inPeriod(updatedAt))
          result.notes.push({...source,createdAt,updatedAt,preview:summary(note).preview});
        for (const [tag,d] of Object.entries(note.deadlines ?? {})) {
          if (d.completedAt == null || inPeriod(d.completedAt))
            result.deadlines.push({...source,tag,...d,label:db.tags.find(t=>t.id===tag)?.name ?? ''});
        }
        let ordinal = 0, scheduled = false;
        eachTask(note.content, item => {
          const position = ordinal++;
          const plan = item.attrs?.plan;
          if (!plan) return;
          const finished = item.attrs?.checked ? item.attrs.finished ?? plan.split(':')[1] : null;
          if(folderId===QUICK && !scheduled)result.scheduled.push(id);
          scheduled=true;
          let stats=result.projects.find(x=>x.id===folderId);
          if(!stats)result.projects.push(stats={id:folderId,total:0,done:0});
          stats.total++;
          if(finished)stats.done++;
          if (finished && !within(finished,period)) return;
          result.tasks.push({...source,revision,ordinal:position,plan,finished,
            label:item.content?.[0]?.content?.map(node=>node.text ?? node.attrs?.label ?? '').join('').slice(0,200) ?? ''});
        });
      }
      result.notes.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
      result.deadlines.sort((a,b)=>a.dueAt-b.dueAt);
      return result;
    }
    case 'info': {
      const live = db.notes.filter((n) => !n.archivedAt);
      const scope = r.archive ? db.notes.filter((n) => n.archivedAt) : live;
      return {
        tagGroups: structuredClone(db.tagGroups),
        live: live.length,
        archived: db.notes.length - live.length,
        pinned: live.filter((n) => n.pinned).length,
        folders: db.folders.map((f) => ({ ...f, count: scope.filter((n) => n.folderId === f.id).length })),
        tags: db.tags.slice().sort((a,b)=>Number(builtin(a.id))-Number(builtin(b.id))).map((t) => ({ ...t, count: scope.filter((n) => n.tagIds.includes(t.id)).length })),
      };
    }
    case 'selection': {
      const tags: Record<string, number> = {};
      for (const n of rows) for (const id of n.tagIds) tags[id] = (tags[id] ?? 0) + 1;
      return { pinned: rows.filter((n) => n.pinned).length, tags };
    }
    case 'titles':
      return Object.fromEntries(rows.map((n) => [n.id, n.title]));
    case 'quick': {
      const term=fold(r.term);
      const recent: string[] = r.ids;
      return db.notes.filter(n=>!n.archivedAt).map(n=>{
        const title=fold(n.title);
        let i=-1;
        const rank=!term||title===term?0:title.startsWith(term)?1:title.includes(term)?2:
          [...term.replace(/\s/g,'')].every(ch=>(i=title.indexOf(ch,i+1))>=0)?3:4;
        const pos=recent.indexOf(n.id);
        return {n,rank,pos:pos<0?Infinity:pos};
      }).filter(x=>x.rank<4).sort((a,b)=>a.rank-b.rank||a.pos-b.pos||b.n.updatedAt.localeCompare(a.n.updatedAt)||a.n.id.localeCompare(b.n.id))
        .slice(0,40).map(({n})=>({id:n.id,title:n.title,folderId:n.folderId}));
    }
    case 'excerpt': {
      const text=docToPlainText(find(id).content).normalize();
      const pos=Math.max(0,fold(text).indexOf(fold(r.term))-35);
      return text.slice(pos,pos+160);
    }
    case 'page': {
      const f = r.filters || {},
        v = r.view,
        arch = v === 'archive';
      const words = fold(r.query || '').split(/\s+/);
      const now = Date.now();
      const all = db.notes.filter((n) => {
        if (!matchesDeadline(n, f.deadline, now,db.tagGroups) ||
            f.deadlineSets?.some((set:NonNullable<Filters['deadline']>[]) =>
              !set.some(condition => matchesDeadline(n,condition,now,db.tagGroups)))) return false;
        if (
          !!n.archivedAt !== arch ||
          ((v === 'pinned' || f.pinned) && !n.pinned)
        )
          return false;
        if ((v?.startsWith('folder:') && v.slice(7) !== n.folderId) || (f.folder && f.folder !== n.folderId))
          return false;
        if (f.folders?.some((set:string[])=>!set.includes(n.folderId)) ||
            f.tagSets?.some((set:string[])=>!n.tagIds.some(tag=>set.includes(tag))) ||
            f.titles?.some((set:string[])=>!set.some(word=>fold(n.title).includes(fold(word)))) ||
            f.texts?.some((set:string[])=>arch||!set.some(word=>fold(docToPlainText(n.content)).includes(fold(word))))) return false;
        if (f.tags?.some((t: string) => !n.tagIds.includes(t))) return false;
        if (r.linksTo && !JSON.stringify(n.content).includes('"id":"' + r.linksTo + '"')) return false;
        for (const date of ['created', 'updated'] as const) {
          const d = new Date(n[(date + 'At') as 'createdAt' | 'updatedAt']).toLocaleDateString('sv-SE');
          if (d < (f[date + 'From'] || '') || d > (f[date + 'To'] || '9999')) return false;
        }
        return (
          !r.query ||
          words.every(
            (w) =>
              ((arch || f.field !== 'body') && fold(n.title).includes(w)) ||
              (!arch && f.field !== 'title' && fold(docToPlainText(n.content)).includes(w))
          )
        );
      });
      const order = (n: Demo) => (arch ? n.archivedAt! : r.sort === 'updated' ? n.updatedAt : n.createdAt);
      all.sort(
        (a, b) =>
          (arch ? 0 : Number(b.pinned) - Number(a.pinned)) ||
          (r.sort === 'title' ? fold(a.title).localeCompare(fold(b.title)) : order(b).localeCompare(order(a)))
      );
      if (r.idsOnly) return all.map((n) => n.id);
      const index = all.findIndex((n) => n.id === r.locate);
      const offset = index < 0 ? r.offset || 0 : Math.floor(index / 100) * 100;
      return {
        items: all.slice(offset, offset + 100).map(summary),
        total: all.length,
        index: index < 0 ? null : index,
        offset,
      };
    }
    case 'get': {
      if (r.optional && !find(id)) return null;
      if (!find(id)) throw Error('Missing note');
      const {history:_history,...note}=find(id);
      return {note:structuredClone(note),dimensions:{}};
    }
    case 'starter': {
      const pack = r as ReturnType<typeof import('./starter').starterPack>;
      const folders = db.folders.slice();
      const tags = db.tags.slice();
      const groups = db.tagGroups.slice();
      for (const item of pack.items) {
        if (item.op === 'folder') {
          const { op, ...folder } = item;
          const existing = folders.findIndex(f => f.id === folder.id);
          if (existing === -1) folders.push(folder);
          else if (folder.id === QUICK && !folders[existing].description) folders[existing] = folder;
        } else {
          const { op, policy, ...tag } = item;
          if (policy) groups.push(policy);
          tags.push(tag);
        }
      }
      Object.assign(db, { folders, tags, tagGroups: groups, notes: [...db.notes, pack.note] });
      normalize(pack.note);
      break;
    }
    case 'create':
    case 'import':
      if (r.note && find(r.note.id)) throw Error('Note already exists');
      db.notes.push(...(r.notes || [r.note]).map((n: Demo) => {
        if (db.tagGroups.some((g) => g.kind === 'dynamic' && n.tagIds.filter((id) => g.order.includes(id)).length > 1))
          throw Error('Multiple states in one group');
        const note = { ...structuredClone(n), revision: 1 };
        syncDeadlines(note);
        normalize(note);
        return note;
      }));
      result = 1;
      break;
    case 'save': {
      const n = find(r.note.id);
      if (n.archivedAt || n.revision !== r.note.revision) throw Error('Edit conflict');
      Object.assign(n, { title: r.note.title, content: r.note.content, updatedAt: r.note.updatedAt });
      result = ++n.revision;
      break;
    }
    case 'removeFolder':
      if (id === QUICK) throw Error(QUICK);
      for (const item of db.templates)
        if (item.folderId === id) {
          item.folderId = r.target;
          item.revision++;
        }
      db.folders = db.folders.filter((f) => f.id !== id);
      db.notes.forEach((n) => {
        if (n.folderId === id) n.folderId = n.archivedAt ? QUICK : r.target;
      });
      break;
    case 'folder':
      if (id === QUICK && r.name !== 'QuickNotes') throw Error(QUICK);
      if (db.folders.some((f) => f.id !== id && f.name.toLowerCase() === r.name.toLowerCase()))
        throw Error('Duplicate folder');
      {
        const f = db.folders.find((f) => f.id === id);
        const folder = { id, name: r.name, description: r.description ?? f?.description };
        if (f) Object.assign(f, folder);
        else db.folders.push(folder);
      }
      break;
    case 'removeTag':
      if(builtin(id)) throw Error('Protected tag');
      if(db.notes.some(n=>n.timers?.[id]?.ended===null)) throw Error('Stop the timer first');
      db.tags = db.tags.filter((t) => t.id !== id);
      db.tagGroups = db.tagGroups.map((g) => ({ ...g, order: g.order.filter((t) => t !== id) }))
        .filter((g) => g.order.length);
      for(const item of db.templates) item.tagIds=item.tagIds?.filter(t=>t!==id);
      for (const n of db.notes) {
        n.tagIds = n.tagIds.filter((t) => t !== id);
        if (n.deadlines) delete n.deadlines[id];
        for (const d of Object.values(n.deadlines ?? {})) if (d.finishTag === id) d.finishTag = null;
      }
      break;
    case 'tag':
    case 'assign':
      if(rows.some(n=>!n.archivedAt && (
        (r.remove && r.remove!==r.add && n.timers?.[r.remove]?.ended===null) ||
        ((r.deadline||r.unlimited||r.startTimer) && n.timers?.[r.add]?.ended===null)
      ))) throw Error('Stop the timer first');
      if (r.op === 'tag') {
        if(builtin(id)) throw Error('Protected tag');
        const prev = db.tags.find((t) => t.id === id);
        const tag = {
          id,
          name: r.name,
          color: r.color,
          shade: r.shade,
          group: r.group === undefined ? prev?.group : r.group,
          description: r.description ?? prev?.description,
        };
        const tags = prev ? db.tags.map((t) => t.id === id ? tag : t) : [...db.tags, tag];
        db.tagGroups = configure(tags, tag, r.policy);
        db.tags = tags;
      }
      for (const n of rows) {
        if (n.archivedAt) continue;
        if((r.deadline||r.unlimited) && r.add) {
          if(n.deadlines) delete n.deadlines[r.add];
          n.history?.filter(s=>s.tag===r.add).forEach(s=>s.current=false);
        }
        n.tagIds = assignTag(n.tagIds, db.tagGroups, r.remove, r.add);
        if(r.startTimer && r.add) {
          (n.history??=[]).unshift({tag:r.add,started:Date.now(),ended:null,current:true,markers:[]});
        }
        if (r.deadline && r.add) {
          n.deadlines = { ...n.deadlines, [r.add]: structuredClone(r.deadline as Deadline) };
        }
        syncDeadlines(n);
      }
      break;
    case 'history':
      return structuredClone((find(id).history??[]).filter(s=>s.tag===r.tag));
    case 'timer':
    case 'advance':
    case 'resetSprints':
      for(const n of rows) {
        const g=policyFor(db.tagGroups,r.tag);
        if(n.archivedAt || !n.tagIds.includes(r.tag) || !g) throw Error('Tag changed');
        if(r.op!=='timer') {
          n.sprints??={};
          if(r.op==='resetSprints') { delete n.sprints[g.key]; continue; }
          const next=nextState(g,r.tag);
          if(!next) throw Error('State changed');
          if(g.countSprints && g.order.at(-1)===r.tag) n.sprints[g.key]=(n.sprints[g.key]??0)+1;
          n.tagIds=assignTag(n.tagIds,db.tagGroups,r.tag,next);
          syncDeadlines(n);
          continue;
        }
        if(g.kind!=='temporal') throw Error('Expected time tag');
        const history=n.history??=[];
        const current=history.find(s=>s.tag===r.tag && s.current);
        const now=Date.now();
        if(r.action==='start') {
          if(current?.ended===null) throw Error('Already running');
          if(current) current.current=false;
          if(n.deadlines) delete n.deadlines[r.tag];
          history.unshift({tag:r.tag,started:Math.max(now,(history.find(s=>s.tag===r.tag)?.started??0)+1),ended:null,current:true,markers:[]});
        } else {
          const session=history.find(s=>s.tag===r.tag && s.started===r.started);
          if(!session) throw Error('Timer changed');
          const at=Math.max(session.started,now);
          if(r.action==='stop' && session.ended===null) session.ended=at;
          else if(r.action==='mark' && session.ended===null) {
            if(r.name?.length>500) throw Error('Milestone too long');
            session.markers.push({id:crypto.randomUUID(),at,name:r.name?.trim()??''});
          }
          else {
            const index=session.markers.findIndex(m=>m.id===r.marker);
            if(index<0) throw Error('Missing milestone');
            if(r.action==='rename') session.markers[index].name=r.name.trim();
            else session.markers.splice(index,1);
          }
        }
      }
      break;
    case 'move':
      result = rows
        .filter((n) => n.folderId !== r.target)
        .map((n) => {
          const from = n.folderId;
          n.folderId = r.target;
          n.moves = (n.moves || 0) + 1;
          return { id: n.id, from, token: n.moves };
        });
      break;
    case 'undo':
      result = (r.moves as Move[]).filter((m) => {
        const n = find(m.id);
        if (!n || n.moves !== m.token || !db.folders.some((f) => f.id === m.from)) return false;
        n.folderId = m.from;
        n.moves++;
        return true;
      }).length;
      break;
    case 'pin':
      rows.forEach((n) => (n.pinned = r.value));
      break;
    case 'archive':
    case 'unarchive':
      rows.forEach((n) => {
        n.archivedAt = r.op === 'archive' ? new Date().toISOString() : null;
        n.revision++;
      });
      break;
    case 'affected':
      return db.notes.filter(
        (n) =>
          !ids.has(n.id) && [...ids].some((id) => JSON.stringify(n.content).includes('"id":"' + id + '"'))
      ).length;
    case 'delete':
      db.notes = db.notes.filter((n) => !ids.has(n.id));
      break;
    case 'duplicate': {
      const keys = new Map(rows.map((n) => [n.id, crypto.randomUUID()]));
      for (const n of rows) {
        const id = keys.get(n.id)!;
        result ??= id;
        const content = JSON.parse(JSON.stringify(n.content), (k, v) =>
          k === 'id' && keys.has(v) ? keys.get(v) : v
        );
        db.notes.push({
          ...n,
          deadlines: structuredClone(n.deadlines),history:[],timers:{},sprints:{},tagIds:[...n.tagIds],
          id,
          content,
          title: n.title + (r.suffix ?? ' (copy)'),
          pinned: false,
          createdAt: new Date().toISOString(),
        });
        normalize(db.notes.at(-1)!);
      }
      break;
    }
    default:
      return null;
  }
  if(r.op==='tag'||r.op==='removeTag') {
    for(const group of db.tagGroups) {
      if(group.order.length<2) group.cycle=false;
      if(!group.order.slice(0,-1).includes(group.cycleStartTagId??'')) group.cycleStartTagId=null;
    }
    for(const n of db.notes) {
      for(const key of Object.keys(n.sprints??{})) {
        if(!db.tagGroups.some(g=>g.key===key && g.kind==='dynamic')) delete n.sprints![key];
      }
      normalize(n);
    }
  } else if(['assign','advance','timer'].includes(r.op)) rows.forEach(normalize);
  try {
    localStorage.setItem(key, JSON.stringify(db));
  } catch (error) {
    Object.assign(db, decode());
    throw error;
  }
  return result;
}

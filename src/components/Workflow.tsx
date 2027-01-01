import {useEffect,useState} from 'react';
import {Archive, ArrowRight, CalendarDays, Check, CheckCheck, ChevronRight, FolderOpen, Inbox, ListPlus, Search, Tag as TagIcon} from 'lucide-react';
import {currentLanguage,t} from '../lib/i18n';
import {getNote,queryPage,request,QUICK} from '../lib/storage';
import {newNote,normalizeSearch} from '../lib/model';
import type {Folder,NoteSummary,Tag} from '../types';
import {pretty,scheduleInbox} from '../lib/planner';

export const paragraph=(value:string)=>({type:'paragraph',content:value?[{type:'text',text:value}]:[]});
export const referenceTags=(tags:Tag[],tab:string)=>tags.filter(tag=>
  (tab==='docs'?['tai lieu','document','documents','reference']:tab==='decisions'?['quyet dinh','decision','decisions']:[])
    .includes(normalizeSearch(tag.name.trim())));

type CaptureProps={
  folders:Folder[]; destination:string; tags:Tag[]; initialTags:string[];
  save:(work:()=>Promise<void>)=>void;
};
export function Capture({folders,destination,tags,initialTags,save}:CaptureProps){
  const [folder,setFolder]=useState(destination);
  const [body,setBody]=useState('');
  const [selected,select]=useState(initialTags);
  const [expanded,expand]=useState(false);
  const [search,find]=useState('');
  const matches=tags.filter(tag=>normalizeSearch((tag.group??'')+' '+tag.name).includes(normalizeSearch(search)));
  function toggle(id:string){
    select(ids=>ids.includes(id)?ids.filter(i=>i!==id):[...ids,id]);
  }
  return <form className="capture" onSubmit={e=>{
    e.preventDefault();
    if(!body.trim())return;
    save(async()=>{
      const [title,...lines]=body.trim().split('\n');
      const note=newNote(folder);
      note.title=title.slice(0,240);
      if(title.length>240)lines.unshift(title.slice(240));
      if(lines.length)note.content.content=lines.map(paragraph);
      note.tagIds=tags.filter(tag=>selected.includes(tag.id)).map(tag=>tag.id);
      await request({op:'create',note});
    });
  }}>
    <textarea autoFocus required rows={5} value={body} aria-label={t('Quick note','Ghi nhanh')}
      placeholder={t('First line is the title. Write the details below.','Dòng đầu là tiêu đề. Viết nội dung bên dưới.')}
      onChange={e=>setBody(e.target.value)} onKeyDown={e=>{if(e.ctrlKey&&e.key==='Enter'&&!e.nativeEvent.isComposing)e.currentTarget.form?.requestSubmit()}}/>
    <div className="plan-actions capture-destination">
      <label><FolderOpen size={16}/><select aria-label={t('Save in','Lưu vào')} value={folder} onChange={e=>setFolder(e.target.value)}>
        {folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
      {!!tags.length && <button type="button" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        <TagIcon size={15}/>{t('Tags','Thẻ')}{selected.length?' · '+selected.length:''}</button>}
      {!expanded&&tags.filter(tag=>selected.includes(tag.id)).map(tag=>
        <button type="button" key={tag.id} aria-pressed="true" onClick={()=>toggle(tag.id)}>{tag.name} ×</button>)}
    </div>
    {expanded&&<div className="capture-tags">
      <label><Search size={15}/><input autoFocus type="search" aria-label={t('Find a tag','Tìm thẻ')} placeholder={t('Find a tag','Tìm thẻ')}
        value={search} onChange={e=>find(e.target.value)} onKeyDown={e=>{
          if(e.key==='Enter'){e.preventDefault();if(!e.nativeEvent.isComposing&&matches.length===1)toggle(matches[0].id)}
        }}/></label>
      <div>{matches.map(tag=><button type="button" key={tag.id} aria-pressed={selected.includes(tag.id)} onClick={()=>toggle(tag.id)}>
        {selected.includes(tag.id)&&<Check size={13}/>}{tag.name}</button>)}
      {!matches.length&&<small>{t('No matching tags','Không tìm thấy thẻ')}</small>}</div>
    </div>}
    <div className="plan-actions"><small>Ctrl + Enter</small>
      <button className="plan-primary" disabled={!body.trim()}>{t('Save and return','Lưu và trở lại')}<ArrowRight size={16}/></button></div>
  </form>
}

type Props={
  folder:string; folders:Folder[]; tags:Tag[]; open:(id:string)=>void;
  run:(work:()=>Promise<void>)=>Promise<void>; refresh:()=>void;
  workDay:string; scheduled:string[]; tab:string; setTab:(tab:string)=>void;
};
export function FolderPanel({folder,folders,tags,open,run,refresh,workDay,scheduled,tab,setTab}:Props){
  const [notes,setNotes]=useState<NoteSummary[]>([]);
  const [pending,setPending]=useState(true);
  const [error,setError]=useState('');
  const [keep,setKeep]=useState<string[]>([]);
  const [dest,setDest]=useState('');
  const [limit,more]=useState(6);
  const [date,setDate]=useState(workDay);
  const locale=currentLanguage()==='vi'?'vi-VN':'en-US';
  const [feedback,notify]=useState('');
  useEffect(()=>{setDate(workDay);notify('')},[workDay]);
  useEffect(()=>{
    let live=true;
    setError('');
    void (async()=>{
      const entries:NoteSummary[]=[];
      do{
        const page=await queryPage({view:'folder:'+folder as `folder:${string}`,query:'',sort:'updated',filters:{tags:[]}},entries.length,undefined,entries.at(-1));
        entries.push(...page.items);
        if(!page.items.length||entries.length>=page.total)break;
      }while(live);
      if(live){
        setNotes(entries.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));
        setPending(false);
      }
    })().catch(e=>{if(live)setError(String(e))});
    return ()=>{live=false};
  },[folder,folders]);
  if(error)return <p role="alert">{error}</p>;
  if(pending)return <p>{t('Loading…','Đang tải…')}</p>;
  const inbox=folder===QUICK;
  const processed=new Set(scheduled);
  const list=notes.filter(n=>!processed.has(n.id)&&!keep.includes(n.id));
  const first=list[0];
  function process(action:'archive'|'move'|'task'){
    void run(async()=>{
      const {note}=await getNote(first.id);
      if(note.folderId!==QUICK||note.archivedAt||note.revision!==first.revision){
        refresh();
        throw Error(t('Note changed. Please review it again.','Ghi chú đã thay đổi. Hãy xem lại.'));
      }
      if(action==='task'){
        const added=scheduleInbox(note,date);
        if(added)await request({op:'save',note});
        notify(added?t('Scheduled for ','Đã lên lịch ngày ')+date.split('-').reverse().join('/'):t('Already scheduled','Bài này đã có lịch'));
      }else{
        await request({op:action,ids:[first.id],target:dest});
        notify(action==='move'?t('Moved to ','Đã chuyển đến ')+folders.find(f=>f.id===dest)?.name:t('Archived','Đã lưu trữ'));
      }
      refresh();
    });
  }
  const ids=referenceTags(tags,tab).map(tag=>tag.id);
  const filtered=notes.filter(n=>tab==='recent'||(tab==='pin'?n.pinned:tab==='scheduled'?processed.has(n.id):n.tagIds.some(id=>ids.includes(id))));
  const tabs=[['recent',t('Recent notes','Gần đây')],['pin',t('Pinned','Đã ghim')],['docs',t('Documents','Tài liệu')],
    inbox?['scheduled',t('Scheduled','Đã lên lịch')]:['decisions',t('Decisions','Quyết định')]];
  return <section className="folder-work">
    {inbox && <details className="triage" open><summary><Inbox size={17}/>{t('Process inbox','Dọn hộp thư đến')} · {list.length}</summary>
      {feedback&&<p role="status"><CheckCheck size={15}/> {feedback}</p>}
      {first ? <div><button className="plan-link" onClick={()=>open(first.id)}><strong>{first.title||t('Untitled','Chưa đặt tên')}</strong><small>{first.preview}</small></button>
        <div className="plan-actions">
          <select value={dest} onChange={e=>setDest(e.target.value)} aria-label={t('Destination','Thư mục đích')}><option value="">{t('Choose folder','Chọn thư mục')}</option>
            {folders.filter(f=>f.id!==QUICK).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
          <button disabled={!dest} onClick={()=>process('move')}><ArrowRight size={14}/>{t('Move','Chuyển')}</button>
        </div>
        <div className="plan-actions">
          <label className="inbox-date"><span><CalendarDays size={14}/> {date?pretty(date,{day:'numeric',month:'long',year:'numeric'}):t('Work date','Ngày làm')}</span><input type="date" min="0001-01-01" max="9999-12-31" value={date} aria-label={t('Work date','Ngày làm')} onChange={e=>setDate(e.target.value)}/></label>
          <button disabled={!date||!(first.title.trim()||first.preview.trim())} onClick={()=>process('task')}><ListPlus size={15}/>{t('Add task to note','Thêm việc vào bài')}</button>
        </div>
        <div className="plan-actions">
          <button onClick={()=>process('archive')}><Archive size={14}/>{t('Archive','Lưu trữ')}</button>
          <button onClick={()=>{setKeep(old=>[...old,first.id]);notify(t('Skipped for now','Đã bỏ qua lần này'))}}>{t('Skip for now','Để sau')}<ChevronRight size={14}/></button>
        </div></div>:<p>{t('Inbox reviewed','Đã xem hết hộp thư')}</p>}
      {keep.length>0&&<button className="planner-more" onClick={()=>{setKeep([]);notify('')}}>{t('Review skipped','Xem lại bài để sau')} · {keep.length}</button>}
    </details>}
    <div className="plan-tabs">{tabs.map(([id,label])=>
      <button key={id} aria-pressed={tab===id} onClick={()=>{setTab(id);more(6)}}>{label}</button>)}</div>
    {tab==='docs'&&<p>{t('Notes tagged “Documents”','Các ghi chú gắn thẻ “Tài liệu”')}</p>}
    {tab==='decisions'&&<p>{t('Notes tagged “Decision”','Các ghi chú gắn thẻ “Quyết định”')}</p>}
    {tab==='scheduled'&&<p>{t('Notes with scheduled tasks, including completed ones.','Bài có việc đã lên lịch, kể cả việc đã xong.')}</p>}
    {!filtered.length&&<p>{t('No notes here yet.','Chưa có ghi chú ở đây.')}</p>}
    {filtered.slice(0,limit).map(n=><button key={n.id} className="plan-link" onClick={()=>open(n.id)}>
      <strong>{n.title||n.preview||t('Untitled','Chưa đặt tên')}</strong>
      <small>{new Date(n.updatedAt).toLocaleDateString(locale)} · {n.preview}</small></button>)}
    {filtered.length>limit&&<button className="planner-more" onClick={()=>more(limit+12)}>{t('More','Xem thêm')} · {filtered.length-limit}</button>}
  </section>
}

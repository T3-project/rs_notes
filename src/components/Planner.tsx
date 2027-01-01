import {FolderPanel,paragraph,referenceTags} from './Workflow';
import type {Tag} from '../types';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, FileText, Plus, SquarePen, Star, ListChecks, History, Inbox, ArrowUpRight, CircleCheck, CalendarCheck, ArrowLeft, FolderOpen, Flag } from 'lucide-react';
import type { Folder } from '../types';
import { currentLanguage, t } from '../lib/i18n';
import { getNote, QUICK, request } from '../lib/storage';
import { newNote } from '../lib/model';
import {
  dayKey, interval, journalId, periodLabel, planLabel, presets, pretty, range, schedule, shift,
  updateTask, within, periodTasks, priorityKey, priorityDate, priorityIndex, type Overview, type Planned, type Span,
} from '../lib/planner';
import './planner.css';

export function SchedulePicker({ plan, choose }: { plan: string; choose: (value: string | null) => void }) {
  const today = dayKey();
  const items = presets(today);
  const [custom, setCustom] = useState(false);
  return <div className="plan-picker">
    <select aria-label={t('Plan for','Lên lịch làm')} value={custom ? 'custom' : plan}
      onChange={event => {
        const value = event.target.value;
        setCustom(value === 'custom');
        if (value !== 'custom') choose(value || null);
      }}>
      <option value="">{plan ? t('Remove from plan','Bỏ khỏi kế hoạch') : t('Plan this task…','Lên lịch cho việc này…')}</option>
      {plan && !items.some(([key]) => key === plan) && <option value={plan}>{planLabel(plan,today)}</option>}
      {items.map(([key,label]) => <option value={key} key={key}>{label}</option>)}
      <option value="custom">{t('Pick a date…','Chọn ngày…')}</option>
    </select>
    {custom && <input type="date" autoFocus aria-label={t('Work date','Ngày dự định làm')}
      onChange={e => { if (e.target.value) { choose(schedule(e.target.value,'day')); setCustom(false); } }} />}
  </div>;
}

// Group quick entries by folder and period. Never look up a note by its editable title.
async function listId(folder: string, plan: string) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode('notes/plan/'+folder+'/'+plan));
  const hex = [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
}

function Rows<T>({items, render}: {items: T[]; render: (entry: T)=>ReactNode}) {
  const [limit,setLimit] = useState(8);
  return <>{items.slice(0,limit).map(render)}
    {limit < items.length && <button className="planner-more" onClick={()=>setLimit(limit+20)}>
      {t('Show more','Xem thêm')} · {items.length-limit}
    </button>}</>;
}

type RecentNote={id:string;folderId:string;title:string};
type Props = {
  active:boolean;
  recent:string[];
  drafts:Record<string,string>;
  remember:(key:string,value:string)=>void;
  reset: number;
  folders: Folder[];
  refresh: () => void;
  open: (id:string,task?:Planned)=>void;
  capture: (folder:string,labels:string[]) => void;
  tags:Tag[];
  project:string;
  priorities:Record<string,string[]>;
  prioritize:(date:string,keys:string[],today:string)=>void;
  run: (work: () => Promise<void>) => Promise<void>;
  startHere: boolean;
  setStart: (on:boolean) => void;
};

export default function Planner({ active,recent,drafts,remember,project,tags,priorities,prioritize,reset, folders, refresh, open, capture, run, startHere, setStart }: Props) {
  const [now,setNow] = useState(Date.now);
  const today = dayKey(new Date(now));
  const [target,setTarget] = useState(project?schedule(today,'week'):'');
  const [folder,setFolder] = useState(project);
  const [tab,setTab]=useState('recent');
  const [onlyStars,showStars]=useState(false);
  const [fullReport,setFullReport]=useState(false);
  const [visited,setVisited]=useState<RecentNote[]>([]);
  const scroller=useRef<HTMLElement>(null);
  const offset=useRef(0);
  const [data,setData] = useState<Overview>();
  const [error,setError] = useState('');
  const [version,retry] = useState(0);
  const [review,setReview] = useState(false);
  function chooseFolder(id:string){
    setFolder(id);setTab('recent');showStars(false);
  }
  useEffect(()=>{
    setTarget(project?schedule(dayKey(),'week'):'');setReview(false);chooseFolder(project);
    offset.current=0;
    scroller.current?.scrollTo(0,0);
  },[reset,project]);

  const [closed,setClosed]=useState('');

  const [span,day] = (target || 'day:'+today).split(':') as [Span,string];
  const period = range(day,span);
  const plan = schedule(day,span);
  const options = presets(today);
  const names = new Map(folders.map(f=>[f.id,f.name]));
  const filter = names.has(folder) ? folder : '';
  const destination = filter || QUICK;
  const draftKey=day+'/'+filter;
  const currentDraft=drafts[plan+'/'+filter+'/add']??'';
  const setDraft=(value:string)=>remember(plan+'/'+filter+'/add',value);
  const reflection=drafts[draftKey]??'';
  const write=(value:string)=>remember(draftKey,value);
  const nextTask=drafts[draftKey+'/next']??'';
  const setNextTask=(value:string)=>remember(draftKey+'/next',value);
  const journalFolder = folders.find(f=>['journal','nhật ký'].includes(f.name.trim().toLowerCase()))?.id ?? QUICK;
  const locale = currentLanguage()==='vi'?'vi-VN':'en-US';
  const dayTitle = options.find(([key])=>key===plan)?.[1] ?? t('Plan','Kế hoạch');
  useLayoutEffect(()=>{
    if(active && scroller.current)scroller.current.scrollTop=offset.current;
  },[active]);
  useLayoutEffect(()=>{
    offset.current=0;
    scroller.current?.scrollTo(0,0);
    showStars(false);
    setFullReport(false);
  },[plan,filter,review]);
  useEffect(()=>{
    if(!active)return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick,30000);
    window.addEventListener('focus',tick);
    return () => {clearInterval(timer); window.removeEventListener('focus',tick)};
  },[active]);
  useEffect(()=>{
    if(!active)return;
    let live=true;
    void request<RecentNote[]>({op:'quick',term:'',ids:recent})
      .then(list=>{if(live)setVisited(list)})
      .catch(()=>{if(live)setVisited([])});
    return ()=>{live=false};
  },[active,recent,folders]);
  useEffect(()=>{
    if(!active)return;
    let live = true;
    setError('');
    void request<Overview>({op:'overview',from:period.from,until:period.until})
      .then(value=>{if(live)setData(value)})
      .catch(err=>{if(live)setError(String(err))});
    return ()=>{live=false};
  },[period.from,period.until,folders,version,active]);

  const pick = (value:string) => {setTarget(value==='day:'+today?'':value);setReview(false);if(value!==plan)setData(undefined)};
  const scope = (entry:{folderId:string}) => !filter || entry.folderId===filter;
  const tasks=(data?.tasks??[]).filter(scope);
  const {planned,waiting,done,total,remaining}=periodTasks(tasks,day,span,today);
  const openTasks=[...planned,...waiting];
  const due = (data?.deadlines ?? []).filter(entry=>{
    if(!scope(entry)) return false;
    if(entry.completedAt!=null) return true;
    const date=dayKey(new Date(entry.dueAt));
    return within(date,period) || (date<today && within(today,period));
  });
  const tomorrow=shift(day,1);
  const nextItems=(data?.tasks??[]).filter(item=>!item.finished&&item.plan==='day:'+tomorrow&&scope(item));
  const index=priorityIndex(data?.tasks??[],priorities,today);
  const stars=(date:string)=>index.get(date)??[];
  const starred=(item:Planned)=>stars(priorityDate(item,today)).includes(priorityKey(item));
  const top=stars(day);
  const allPriorityDone=(data?.tasks??[]).filter(x=>x.finished===day&&starred(x)).length;
  const localTop=done.filter(starred).length+openTasks.filter(starred).length;
  const showOnly=onlyStars&&localTop>0&&span==='day';
  const visible=(items:Planned[])=>showOnly?items.filter(starred):items;
  const attention=new Set([...waiting,...due.filter(d=>d.completedAt==null&&d.dueAt<=now+86400000)].map(x=>x.folderId));
  const activity=(data?.notes??[]).filter(x=>scope(x)&&x.id!==journalId(day));
  const stats=data?.projects.find(p=>p.id===filter);
  const upcoming=tasks.filter(x=>!x.finished).sort((a,b)=>
    Number(starred(b))-Number(starred(a))||interval(a.plan).from.localeCompare(interval(b.plan).from));
  const next=upcoming.find(x=>priorityDate(x,today)===today&&starred(x))??
    upcoming.reduce<Planned|undefined>((first,x)=>!first||interval(x.plan).from<interval(first.plan).from?x:first,undefined);
  const resumes=visited.filter(n=>scope(n)&&n.title.trim()&&
    (recent.includes(n.id)||upcoming.some(task=>task.id===n.id))).slice(0,filter?1:3);
  const workDay=span==='day'||!within(today,period)?day:today;
  const progress=total?Math.round(done.length*100/total):0;
  const save = (work:()=>Promise<void>)=>void run(async()=>{
    try {await work()} finally {refresh()}
  });
  const change = (item:Planned, patch:Parameters<typeof updateTask>[2])=>save(async()=>{
    const {note}=await getNote(item.id);
    await request({op:'save',note:updateTask(note,item,patch)});
  });
  const journal = async () => {
    let ready = false;
    const id = journalId(day);
    await run(async()=>{
      if(!await getNote(id,true)) {
        const note = {...newNote(journalFolder),id,title:t('Journal · ','Nhật ký · ')+pretty(day,{dateStyle:'medium'})};
        await request({op:'create',note});
      }
      ready = true;
    });
    if(ready) open(id);
  };
  const finish=()=>save(async()=>{
    const id=journalId(day);
    const old=await getNote(id,true);
    const note=old?.note??{...newNote(journalFolder),id,title:t('Journal · ','Nhật ký · ')+pretty(day,{dateStyle:'medium'})};
    const lines=[
      t('Day review','Chốt ngày')+' · '+day+(filter?' · '+names.get(filter):''),
      ...reflection.trim().split('\n'),
      t('Completed','Đã làm')+' '+done.length+'/'+total+'   ·   '+t('Still open','Còn dở')+' '+remaining+
        '   ·   '+t('Notes','Ghi chú')+' '+activity.length,
      ...(fullReport?[
        ...done.map(x=>'✓ '+x.label),...openTasks.map(x=>'– '+x.label),
        ...due.map(x=>(x.completedAt!=null?'✓ ':'◷ ')+x.title+' · '+new Date(x.dueAt).toLocaleString(locale)),
        ...activity.map(x=>x.title||x.preview)
      ]:[]),
      t('Tomorrow','Ngày mai')+' · '+pretty(tomorrow)+' · '+nextItems.length+' '+t('tasks','việc'),
      ...nextItems.filter(x=>fullReport||starred(x)).map(x=>(starred(x)?'★ ':'– ')+x.label)
    ];
    (note.content.content??=[]).push(...lines.filter(Boolean).map(paragraph));
    note.updatedAt=new Date().toISOString();
    await request({op:old?'save':'create',note});
    setClosed(draftKey);write('');setReview(false);
  });
  const add = (next=false) => save(async()=>{
    const plan=schedule(next?tomorrow:day,next?'day':span);
    const draft=next?nextTask:currentDraft;
    const labelDay=next?tomorrow:day;
    let id = await listId(destination,plan);
    let existing = await getNote(id,true);
    // Filing an inbox list elsewhere must not block the next quick entry.
    for (let copy=1;existing && (existing.note.archivedAt || existing.note.folderId!==destination);copy++) {
      id = await listId(destination,plan+'/'+copy);
      existing = await getNote(id,true);
    }
    const note = existing?.note ?? {...newNote(destination),id,title:t('Plan · ','Kế hoạch · ')+periodLabel(labelDay,next?'day':span),
      content:{type:'doc',content:[]}};
    const item = {type:'taskItem',attrs:{plan,checked:false},content:[
      {type:'paragraph',content:[{type:'text',text:draft.trim()}]},
    ]};
    const blocks = note.content.content ??= [];
    const last = blocks.at(-1);
    if(last?.type==='taskList') (last.content ??= []).push(item);
    else blocks.push({type:'taskList',content:[item]});
    note.updatedAt = new Date().toISOString();
    await request({op:existing?'save':'create',note});
    if(next)setNextTask('');else setDraft('');
  });
  const draft=currentDraft;
  function row(item:Planned) {
    const date=priorityDate(item,today);
    const selected=stars(date);
    const star=starred(item);
    const key=priorityKey(item);
    const overdue=!item.finished&&interval(item.plan).until<=today;
    return <div className="plan-row" key={item.id+':'+item.ordinal} data-star={star} data-overdue={overdue}>
      <button className="plan-check" role="checkbox" aria-checked={!!item.finished} aria-label={item.label || item.title}
        onClick={()=>change(item,{checked:!item.finished})}>{item.finished && <Check size={14}/>}</button>
      <button className="plan-link" onClick={()=>open(item.id,item)}>
        <strong title={item.label}>{item.label || t('Untitled task','Việc chưa đặt tên')}</strong>
        <small>{names.get(item.folderId)} · {item.title || t('Untitled','Không tiêu đề')}</small>
      </button>
      {date>=today && (!item.finished||star) && <button className="plan-star"
        aria-label={t('Priority','Ưu tiên')+' · '+item.label} aria-pressed={star}
        title={overdue?t('Prioritize today without changing the original date','Ưu tiên hôm nay, giữ nguyên lịch gốc'):
          t('Choose up to 3 priorities per day','Chọn tối đa 3 ưu tiên mỗi ngày')}
        disabled={!star&&selected.length>=3}
        onClick={()=>prioritize(date,star?selected.filter(k=>k!==key):[...selected,key],today)}>
        <Star size={17} fill={star?'currentColor':'none'}/></button>}
      {!item.finished && <SchedulePicker plan={item.plan} choose={plan=>change(item,{plan})}/>}
    </div>;
  }

  const doneList=<section className="plan-done">
    <h2><CircleCheck/>{t('Completed','Đã làm')} <small>{visible(done).length}</small></h2>
    <Rows items={visible(done)} render={row}/>
  </section>;
  const taskList=<section className="tasks-panel">
    <h2><ListChecks/>{showOnly?t('Priorities','Việc ưu tiên'):review?t('Still open','Còn dở'):t('Planned tasks','Việc dự định làm')}
      <small>{visible(openTasks).length}</small></h2>
    {!review&&!showOnly && <form className="plan-add" onSubmit={e=>{e.preventDefault();if(draft.trim())add()}}>
      <Plus size={17}/><input aria-label={t('New task','Việc mới')} maxLength={500} value={draft}
        placeholder={t('Add a task to ','Thêm việc vào ')+names.get(destination)} onChange={e=>setDraft(e.target.value)}/>
      <button disabled={!draft.trim()}>{t('Add','Thêm')}</button>
    </form>}
    <Rows items={visible(planned)} render={row}/>
    {!!visible(waiting).length && <>
      <h3><History size={14}/>{t('Unfinished from earlier','Còn dở từ trước')} · {visible(waiting).length}</h3>
      <Rows items={visible(waiting)} render={row}/>
    </>}
    {!visible(openTasks).length && <p>{review||done.length||showOnly?t('Nothing left on this list.','Không còn việc dở trong danh sách này.'):
      t('Add a task above or type /check in a note and schedule the line.',
      'Thêm việc ở trên hoặc gõ /check trong ghi chú rồi đặt lịch cho dòng cần làm.')}</p>}
  </section>;

  const notesList=<section className="activity-panel">
    <h2><FileText/>{t('Notes created or edited','Ghi chú mới hoặc đã sửa')} <small>{activity.length}</small></h2>
    {!activity.length && <p>{t('Notes from this period appear here.','Ghi chú trong kỳ này sẽ hiện ở đây.')}</p>}
    <Rows items={activity} render={n=><div key={n.id} className="plan-row">
      <button className="plan-link" onClick={()=>open(n.id)}>
        <strong>{n.title || n.preview || t('Untitled','Không tiêu đề')}</strong>
        <small>{names.get(n.folderId)} · {within(dayKey(new Date(n.createdAt)),period)?t('Created','Tạo mới'):t('Edited','Đã sửa')}</small>
      </button></div>}/>
  </section>;

  const resumeList=!!resumes.length&&<section className="resume-panel">
    <h2><History/>{t('Continue working','Tiếp tục công việc')}</h2>
    {resumes.map(n=>{
      const task=filter?undefined:upcoming.find(x=>x.id===n.id);
      return <button key={n.id} className="resume-link" onClick={()=>open(n.id,task)}>
        <span className="resume-copy"><strong>{task?.label||n.title}</strong>
          <small>{names.get(n.folderId)} · {task?n.title:recent.includes(n.id)?t('Recently opened','Vừa mở'):t('Recently updated','Vừa cập nhật')}</small></span>
        <ArrowUpRight size={15}/>
      </button>;
    })}
  </section>;

  const dayReview=<section className="close-day">
    <h2><BookOpen/>{t('Journal','Nhật ký')} · {pretty(day)}</h2>
    <textarea rows={4} aria-label={t('Reflection','Ghi lại ngày')} placeholder={t('What changed today?','Hôm nay có gì đáng nhớ?')}
      value={reflection} onChange={e=>write(e.target.value)}/>
    <h2><CalendarDays/>{t('Tomorrow','Ngày mai')} · {pretty(tomorrow)} <small>{nextItems.length}</small></h2>
    <form className="plan-add" onSubmit={e=>{e.preventDefault();if(nextTask.trim())add(true)}}>
      <Plus size={16}/><input aria-label={t('Tomorrow task','Việc ngày mai')} maxLength={500} placeholder={t('Add a task','Thêm việc ngày mai')}
        value={nextTask} onChange={e=>setNextTask(e.target.value)}/>
      <button disabled={!nextTask.trim()}>{t('Add','Thêm')}</button>
    </form>
    <div className="report-options">
      <label><input type="checkbox" checked={fullReport} onChange={e=>setFullReport(e.target.checked)}/>
        {t('Include full task and note lists','Kèm danh sách việc và ghi chú')}</label>
      <p>{nextTask.trim()?t('Add the task before saving.','Bấm Thêm để lưu việc trước khi chốt.'):
        t('Append your reflection, totals and tomorrow’s priorities.','Ghi thêm cảm nhận, số liệu và ưu tiên ngày mai vào nhật ký.')}</p>
      <button className="plan-primary" disabled={!!nextTask.trim()} onClick={finish}><CalendarCheck size={16}/>{t('Finish day','Hoàn tất ngày')}</button>
    </div>
    <div className="next-tasks"><h3><Star size={15}/>{t('Priorities','Ưu tiên')} · {stars(tomorrow).length}/3</h3>
      <Rows items={nextItems} render={row}/></div>
    <button className="planner-more" onClick={()=>pick(schedule(tomorrow,'day'))}>{t('Plan the next day','Lên kế hoạch ngày tiếp theo')}<ChevronRight size={15}/></button>
  </section>;

  return <main className="planner panel-surface" ref={scroller} hidden={!active} aria-label={t('Planner','Kế hoạch')}
    onScroll={e=>{if(active)offset.current=e.currentTarget.scrollTop}} onContextMenu={e=>e.stopPropagation()}>
    <div className="planner-inner">
      <div className="plan-head">
        <div><h1>{review?t('Day review','Chốt ngày'):filter?names.get(filter):dayTitle}</h1>
          <p>{periodLabel(day,span)}{review&&filter?' · '+names.get(filter):''}</p></div>
        <div className="plan-actions">
          {review && <button onClick={()=>setReview(false)}><ArrowLeft size={16}/>{t('Back to plan','Về kế hoạch')}</button>}
          {!review && filter!==QUICK && <button onClick={()=>chooseFolder(QUICK)}><Inbox size={16}/>{t('Process inbox','Dọn hộp thư đến')}</button>}
          {span==='day' && !review && <button onClick={journal}><BookOpen size={16}/>{t('Write journal','Viết nhật ký')}</button>}
          <button className="plan-primary capture-button" onClick={()=>capture(destination,review?[]:referenceTags(tags,tab).slice(0,1).map(tag=>tag.id))}>
            <SquarePen size={16}/>{t('Quick note','Ghi nhanh')}</button>
        </div>
      </div>
      {!review&&<div className="plan-tabs period-tabs">
        <div>{options.map(([key,label])=><button key={key} aria-pressed={key===plan} onClick={()=>pick(key)}>{label}</button>)}</div>
        <button aria-label={t('Previous period','Kỳ trước')} onClick={()=>pick(schedule(shift(period.from,-1),span))}><ChevronLeft size={16}/></button>
        <button aria-label={t('Next period','Kỳ sau')} onClick={()=>pick(schedule(period.until,span))}><ChevronRight size={16}/></button>
        <label><FolderOpen size={16}/><select value={filter} aria-label={t('Filter by folder','Lọc theo thư mục')} onChange={e=>chooseFolder(e.target.value)}>
          <option value="">{t('All folders','Mọi thư mục')}</option>
          {folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
        </select></label>
      </div>}
      {closed===draftKey && !review && <p role="status"><CircleCheck size={16}/> {t('Review saved to journal','Đã lưu tổng kết vào nhật ký')}</p>}
      {error ? <p role="alert">{error} <button onClick={()=>retry(x=>x+1)}>{t('Try again','Thử lại')}</button></p> :
        !data ? <p role="status">{t('Loading…','Đang tải…')}</p> : <>
        <div className="progress-strip" aria-live="polite">
          <div className="progress-metric">
            <div><strong>{filter&&(dayTitle+' · ')}{total?t('Completed','Đã làm')+' '+done.length+'/'+total:t('No scheduled tasks','Chưa có việc theo lịch')}</strong>{!!total&&<b>{progress}%</b>}</div>
            <progress value={done.length} max={total||1} aria-label={t('Task progress','Tiến độ công việc')}/>
          </div>
          <div className="progress-count"><span>{t('Still open','Còn dở')}</span><b>{remaining}</b></div>
          <div className="progress-count"><span>{t('Of these, carried over','Trong đó từ trước')}</span><b>{waiting.length}</b></div>
          {span==='day'&&<button className="priority-filter" aria-pressed={showOnly} disabled={!localTop}
            onClick={()=>showStars(!showOnly)} title={t('Show only priorities. Up to three across all folders.','Chỉ xem ưu tiên. Tối đa ba việc cho mọi thư mục.')}>
            <Star size={17} fill={top.length?'currentColor':'none'}/>
            <span><strong>{filter?t('Daily priorities','Ưu tiên trong ngày'):t('Priorities','Ưu tiên')} · {top.length}/3</strong>
            <small>{filter?localTop+' '+t('in this folder','trong thư mục này'):allPriorityDone+' '+t('done','đã xong')}</small></span>
          </button>}
        </div>
        <div className={'plan-columns'+(review?' reviewing':'')} key={plan+filter+review}>
          <div className="plan-main">
            {!!filter && !review && filter!==QUICK && <section className="project-status">
              <h2><FolderOpen/>{t('Project overview','Tổng quan dự án')}</h2>
              <p>{t('All scheduled tasks','Tất cả việc đã lên lịch')} · {stats?.done??0}/{stats?.total??0} {t('done','đã xong')} · {(stats?.total??0)-(stats?.done??0)} {t('open','còn dở')}</p>
              <progress aria-label={t('Project progress','Tiến độ dự án')} value={stats?.done??0} max={stats?.total||1}/>
              {next&&<button className="resume-link" onClick={()=>open(next.id,next)}>
                <Flag size={16}/><span className="plan-link"><small>{t('Next task','Việc tiếp theo')} · {planLabel(next.plan,today)}</small><strong>{next.label||next.title}</strong></span><ArrowUpRight size={16}/>
              </button>}
            </section>}
            {taskList}
            {!!due.length && !showOnly && <section className="deadline-panel"><h2><Clock3/>{t('Note deadlines','Hạn của ghi chú')} <small>{due.length}</small></h2>
              <Rows items={due} render={d=><div className="plan-row" key={d.id+d.tag}>
                <button className="plan-link" onClick={()=>open(d.id)}>
                  <strong>{d.title || t('Untitled','Không tiêu đề')}</strong>
                  <small>{names.get(d.folderId)} · {d.tag==='builtin:time'?t('Deadline','Hạn'):d.label}</small>
                </button>
                <small className={d.completedAt==null && d.dueAt<now?'plan-late':''}>
                  {d.completedAt!=null?t('Done','Đã xong'):d.dueAt<now?t('Overdue · ','Quá hạn · '):''}
                  {d.completedAt==null && new Date(d.dueAt).toLocaleString(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                </small></div>}/>
            </section>}
            {review?<><details><summary>{t('Completed','Đã làm')} · {done.length}</summary>{doneList}</details>
              <details><summary>{t('Notes created or edited','Ghi chú mới hoặc đã sửa')} · {activity.length}</summary>{notesList}</details></>:!!visible(done).length&&doneList}
          </div>
          <div className="plan-side">
            {review?dayReview:<>
              {span==='day' && day<=today && <section className="plan-review">
                <h2><CalendarCheck/>{t('Day review','Chốt ngày')}</h2>
                <button onClick={()=>{setTarget(plan);setReview(true)}}>{t('Review day','Xem lại ngày')} <ChevronRight size={15}/></button>
              </section>}
              {filter!==QUICK&&resumeList}
              {!filter && !!attention.size && <section className="attention">
                <h2><Flag/>{t('Needs attention','Cần chú ý')}</h2>
                <div className="plan-actions">{[...attention].map(id=><button key={id} onClick={()=>chooseFolder(id)}>{names.get(id)}</button>)}</div>
              </section>}
              {filter?<FolderPanel key={filter} folder={filter} folders={folders} tags={tags} open={open} run={run} refresh={refresh}
                workDay={workDay} scheduled={data.scheduled} tab={tab} setTab={setTab}/>:notesList}
            </>}
          </div>
        </div></>}
      <div className="plan-foot">
        <details open={folders.length===1}><summary>{t('How to organize notes','Cách sắp xếp ghi chú')}</summary>
          <p>{t('Write first in QuickNotes. Each note lives in one folder, such as a project. Use optional tags like “meeting” to find related notes across projects. Only scheduled checklist items appear here.',
            'Chưa biết để đâu, cứ viết vào QuickNotes. Mỗi ghi chú ở một thư mục, chẳng hạn tên dự án. Dùng thẻ như “họp” để tìm biên bản ở nhiều dự án. Chỉ dòng checklist đã lên lịch mới vào kế hoạch.')}</p>
        </details>
        <label><input type="checkbox" checked={startHere} onChange={e=>setStart(e.target.checked)}/>{t('Open Today on startup','Mở Hôm nay khi khởi động')}</label>
      </div>
    </div>
  </main>;
}

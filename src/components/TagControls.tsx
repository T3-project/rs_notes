import { useEffect, useState, type CSSProperties, type MouseEventHandler } from 'react';
import { CalendarClock, Check, ChevronRight, CircleDot, Infinity as Unlimited, Timer } from 'lucide-react';
import { tagIcons } from './TagGroups';
import { Button, Input } from '@pleiades/ui';
import type { Session, Timer as Clock, Deadline, Tag, TagGroup, TagKind } from '../types';
import { t } from '../lib/i18n';
import { tagSwatch, tone } from '../lib/palette';
import { request } from '../lib/storage';
import { elapsed, deadlineLabel, durationMs, localDateTime } from '../lib/tag-groups';

export function GroupFields({ policy, members, draft }: {
  policy?: TagGroup;
  members: Tag[];
  draft: Tag;
}) {
  const [kind, setKind] = useState<TagKind>(policy?.kind ?? 'static');
  const [cycle,setCycle]=useState(!!policy?.cycle);
  const current = members.findIndex((tag) => tag.id === draft.id);
  const [position, setPosition] = useState(current < 0 ? members.length : current);
  const order = members.filter((tag) => tag.id !== draft.id);
  order.splice(position, 0, draft);
  return (
    <div className="tag-policy">
      <label className="tag-group-picker">
        {t('Group type', 'Loại nhóm')}
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as TagKind)}>
          <option value="static">{t('Static', 'Static · Phân loại')}</option>
          <option value="dynamic">{t('Dynamic', 'Dynamic · Trạng thái')}</option>
          <option value="temporal">{t('Temporal', 'Temporal · Thời gian')}</option>
        </select>
      </label>
      <small>
        {kind === 'dynamic'
          ? t('One state per note in this group.', 'Mỗi ghi chú chỉ có một trạng thái trong nhóm này.')
          : kind === 'temporal'
            ? t('Track elapsed time or set a deadline per note.', 'Đếm xuôi hoặc đặt hạn riêng cho từng ghi chú.')
            : t('Use several tags from this group together.', 'Có thể gắn nhiều thẻ của nhóm này cùng lúc.')}
      </small>
      {kind === 'dynamic' && (
        <>
          {order.length > 1 && (
            <label className="tag-group-picker">
              {t('State position', 'Vị trí trạng thái')}
              <select name="position" value={position} onChange={(e) => setPosition(Number(e.target.value))}>
                {order.map((tag, i) => <option key={tag.id} value={i}>{i + 1}</option>)}
              </select>
            </label>
          )}
          <div className="state-order">
            {order.map((tag, i) => (
              <span key={tag.id}>
                {i > 0 && <ChevronRight size={12} aria-hidden="true" />}
                <CircleDot size={13} style={{ color: tagSwatch(tag).tone }} aria-hidden="true" />
                {tag.name.trim() || t('New state', 'Trạng thái mới')}
              </span>
            ))}
          </div>
          <label className="tag-check">
            <input type="checkbox" name="cycle" checked={cycle} disabled={order.length<2} onChange={e=>setCycle(e.target.checked)} />
            {t('Repeat after the last state', 'Lặp lại sau trạng thái cuối')}
          </label>
          {cycle && order.length>1 && <>
            <label className="tag-group-picker">{t('Restart at','Quay lại từ')}
              <select name="restart" defaultValue={policy?.cycleStartTagId??order[0].id}>
                {order.slice(0,-1).map(tag=><option key={tag.id} value={tag.id}>{tag.name || t('New state','Trạng thái mới')}</option>)}
              </select>
            </label>
            <label className="tag-check">
              <input name="countSprints" type="checkbox" defaultChecked={policy?.countSprints}/>
              {t('Sprint Count · Count repeats','Sprint Count · Đếm số vòng lặp')}
            </label>
          </>}
        </>
      )}
      {members.length > 0 && (policy?.kind ?? 'static') !== kind && (
        <small role="status">{t('This changes the entire group.', 'Thay đổi này áp dụng cho cả nhóm.')}</small>
      )}
    </div>
  );
}

export function readPolicy(form: HTMLFormElement, key: string, members: Tag[], id: string): TagGroup {
  const data = new FormData(form);
  const kind = (data.get('kind') ?? 'static') as TagKind;
  const order = members.map((t) => t.id).filter((other) => other !== id);
  order.splice(Number(data.get('position') ?? order.length), 0, id);
  const cycle=kind==='dynamic' && order.length>1 && data.has('cycle');
  return { key, kind, order, cycle, countSprints:cycle && data.has('countSprints'),
    cycleStartTagId:cycle ? String(data.get('restart')||id) : null };
}

export function DeadlineForm({ value, states, save, count, cancel }: {
  cancel: () => void;
  value?: Deadline;
  states: Tag[];
  count: number;
  save: (deadline: Deadline) => void;
}) {
  const [mode, setMode] = useState<Deadline['mode']>(value?.mode ?? 'deadline');
  const [relative, setRelative] = useState(false);
  const [duration, setDuration] = useState('');
  const [date, setDate] = useState(value ? localDateTime(value.dueAt) : '');
  const [finish, setFinish] = useState(value?.finishTag ?? '');
  const [done, setDone] = useState(value?.completedAt != null);
  const [error, setError] = useState(false);
  return (
    <form className="deadline-form" onChange={() => setError(false)} onSubmit={(e) => {
      e.preventDefault();
      const interval = durationMs(duration);
      const now = Date.now();
      const dueAt = relative ? now + (interval ?? NaN)
        : value && date === localDateTime(value.dueAt) ? value.dueAt : new Date(date).getTime();
      if (!Number.isFinite(dueAt) || dueAt > 253402300799999 || dueAt < -62135596800000 ||
          (!relative && localDateTime(dueAt) !== date)) {
        setError(true);
        return;
      }
      const completedAt = finish
        ? (finish === value?.finishTag ? value.completedAt : null)
        : done ? value?.completedAt ?? now : null;
      save({ dueAt, mode, finishTag: finish || null, completedAt });
    }}>
      {count > 1 && <small>{t('Applies to ' + count + ' notes.', 'Áp dụng cho ' + count + ' ghi chú.')}</small>}
      <div className="deadline-choice">
        <button type="button" aria-pressed={!relative} onClick={() => { setRelative(false); setError(false); }}>
          <CalendarClock size={16} /> {t('Date and time', 'Ngày giờ')}
        </button>
        <button type="button" aria-pressed={relative} onClick={() => {
          setRelative(true);
          setMode('countdown');
          setError(false);
        }}>
          <Timer size={16} /> {t('Duration', 'Thời lượng')}
        </button>
      </div>
      {relative ? (
        <label>
          {t('Duration from now', 'Thời lượng tính từ bây giờ')}
          <Input className="dialog-input" aria-invalid={error} aria-describedby={error ? "deadline-error" : undefined} required placeholder="30m, 2h, 3d, 1w"
            value={duration} onChange={(e) => setDuration(e.target.value)} />
        </label>
      ) : (
        <><div className="deadline-choice">
            {[t('Today', 'Hôm nay'), t('Tomorrow', 'Ngày mai'), t('In 7 days','Sau 7 ngày')].map((label, i) =>
              <button key={label} type="button" onClick={() => {
                const end = new Date();
                end.setDate(end.getDate() + (i === 2 ? 7 : i));
                end.setHours(23, 59, 0, 0);
                setDate(localDateTime(end.getTime()));
                setError(false);
              }}>{label}</button>)}
          </div>
          <label>
            {t('Due date and time', 'Ngày giờ đến hạn')}
          <input type="datetime-local" min="0001-01-01T00:00" max="9999-12-31T23:59"
            aria-invalid={error} aria-describedby={error ? "deadline-error" : undefined} required value={date} onChange={(e) => setDate(e.target.value)} />
        </label></>
      )}
      {error && <small id="deadline-error" role="alert">{relative
        ? t('Enter a positive duration such as 30m, 2h, 3d or 1w.', 'Nhập thời lượng dương như 30m, 2h, 3d hoặc 1w.')
        : t('Choose a valid local date and time.', 'Chọn ngày giờ địa phương hợp lệ.')}</small>}
      <label>
        {t('Display', 'Hiển thị')}
        <select value={mode} onChange={(e) => setMode(e.target.value as Deadline['mode'])}>
          <option value="deadline">{t('Deadline', 'Ngày giờ đến hạn')}</option>
          <option value="countdown">{t('Countdown', 'Đếm ngược')}</option>
        </select>
      </label>
      {!!states.length && (
        <label>
          {t('Complete when', 'Hoàn thành khi')}
          <select value={finish} onChange={(e) => setFinish(e.target.value)}>
            <option value="">{t('Manual', 'Đánh dấu thủ công')}</option>
            {states.map((tag) => <option key={tag.id} value={tag.id}>{tag.group} · {tag.name}</option>)}
          </select>
        </label>
      )}
      {!finish && (
        <label className="tag-check">
          <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />
          {t('Completed', 'Đã hoàn thành')}
        </label>
      )}
      <div className="dialog-actions">
        <Button type="button" onClick={cancel}>{t('Cancel', 'Hủy')}</Button>
        <Button variant="primary" type="submit">{t('Save', 'Lưu')}</Button>
      </div>
    </form>
  );
}

export function TimePanel({value,states,count,cancel,save,tag,noteId,timer,attached,change}:{
  value?:Deadline; states:Tag[]; count:number; cancel:()=>void; save:(d:Deadline)=>void;
  tag:Tag; noteId:string; timer?:Clock; attached:boolean;
  change:(action:string,options?:Record<string,unknown>)=>void;
}) {
  const [mode,setMode]=useState(timer?'timer': value || !attached?'deadline':'unlimited');
  const [now,setNow]=useState(Date.now);
  const [name,setName]=useState('');
  const [log,setLog]=useState<Session[]>([]);
  const [failure,setFailure]=useState('');
  const [edit,setEdit]=useState<{id:string;name:string}>();
  const running=timer?.ended===null;
  useEffect(()=>{
    if(!running) return;
    const id=window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(id);
  },[running]);
  useEffect(()=>{
    if(!attached || count!==1 || mode!=='timer') return;
    let active=true;
    void request<Session[]>({op:'history',id:noteId,tag:tag.id})
      .then(items=>{if(active)setLog(items)}).catch(e=>{if(active)setFailure(String(e))});
    return ()=>{active=false};
  },[noteId,tag.id,mode,count,attached]);
  return <div className="time-panel">
    <div className="deadline-choice">
      {[
        ['unlimited',t('No deadline','Vô thời hạn')],['timer',t('Count up','Đếm xuôi')],['deadline',t('Deadline','Thời hạn')]
      ].map(([id,label])=><button type="button" key={id} aria-pressed={id===mode} disabled={(running && id!=='timer') || (id==='timer' && count!==1)}
        onClick={()=>setMode(id)}>{label}</button>)}
    </div>
    {mode==='deadline' && <DeadlineForm {...{value,states,count,cancel,save}}/>}
    {mode==='unlimited' && <>
      <small>{t('No due date or overdue alerts.','Không đặt hạn hay báo quá hạn.')}</small>
      <div className="dialog-actions"><Button onClick={cancel}>{t('Cancel','Hủy')}</Button>
        <Button variant="primary" onClick={()=>change('unlimited')}>{t('Save','Lưu')}</Button></div>
    </>}
    {mode==='timer' && <>
      <strong className="timer-readout">{timer?elapsed((timer.ended??now)-timer.started):'00:00:00'}</strong>
      {timer && <small>{t('Started','Bắt đầu')} · {new Date(timer.started).toLocaleString()}</small>}
      {value && <small>{t('Starting replaces this deadline.','Bắt đầu đếm sẽ thay hạn hiện tại.')}</small>}
      {running ? <form onSubmit={e=>{e.preventDefault();change('mark',{started:timer.started,name})}}>
        <Input className="dialog-input" aria-label={t('Milestone name','Tên mốc')} placeholder={t('Milestone name (optional)','Tên mốc (tùy chọn)')} value={name}
          maxLength={500} onChange={e=>setName(e.target.value)}/>
        <div className="dialog-actions">
          <Button type="submit" variant="primary">{t('Add milestone','Ghi mốc')}</Button>
          <Button type="button" onClick={()=>change('stop',{started:timer.started})}>{t('Stop','Dừng')}</Button>
        </div>
      </form> : <Button variant="primary" onClick={()=>change('start')}>{t('Start','Bắt đầu')}</Button>}
      {failure && <small role="alert">{failure}</small>}
      {log.map((session,i)=><details key={session.started} open={i===0}>
        <summary>{new Date(session.started).toLocaleString()} · {elapsed((session.ended??now)-session.started)}</summary>
        {session.markers.map(m=><div key={m.id} className="milestone">
          <time title={new Date(m.at).toLocaleString()}>{elapsed(m.at-session.started)}</time>
          {edit?.id===m.id ? <>
            <Input className="dialog-input" aria-label={t('Milestone name','Tên mốc')} value={edit.name} maxLength={500} onChange={e=>setEdit({...edit,name:e.target.value})}/>
            <button onClick={()=>change('rename',{started:session.started,marker:m.id,name:edit.name})}>{t('Save','Lưu')}</button>
          </> : <>
            <span>{m.name||t('Milestone','Mốc')}</span>
            <button onClick={()=>setEdit(m)}>{t('Rename','Đổi tên')}</button>
            <button onClick={()=>change('remove',{started:session.started,marker:m.id})}>{t('Delete','Xóa')}</button>
          </>}
        </div>)}
      </details>)}
    </>}
  </div>;
}

export function TagChip({ tag, kind, timer, rounds, deadline, onCard, archived, next, advance, click, context }: {
  tag: Tag;
  kind?: TagKind;
  deadline?: Deadline;
  timer?:Clock;
  rounds?:number;
  onCard: boolean;
  archived: boolean;
  next?: Tag;
  advance: () => void;
  click: MouseEventHandler<HTMLButtonElement>;
  context: MouseEventHandler<HTMLButtonElement>;
}) {
  const [now, setNow] = useState(Date.now);
  const due = deadline?.dueAt;
  const completed = deadline?.completedAt != null;
  useEffect(() => {
    if(timer?.ended===null) {
      setNow(Date.now());
      const interval=window.setInterval(()=>setNow(Date.now()),1000);
      return ()=>clearInterval(interval);
    }
    if (due == null || completed) return;
    let timeout: number;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const remaining = Math.abs(due - time);
      timeout = window.setTimeout(tick, remaining <= 60_000 ? 1000 : Math.min(60_000, remaining - 60_000));
    };
    tick();
    return () => window.clearTimeout(timeout);
  }, [due, completed,timer?.started,timer?.ended]);
  const Icon = timer ? Timer : kind==='temporal' && !deadline ? Unlimited : completed ? Check : deadline?.mode === 'countdown' ? Timer : tagIcons[kind ?? 'static'];
  const color = completed ? tone(3) : due != null && due <= now ? tone(0)
    : due != null && due <= now + 86_400_000 ? tone(1) : tagSwatch(tag).tone;
  const style = { '--tag-color': color } as CSSProperties;
  const label = timer ? (timer.ended===null?'':t('Stopped · ','Đã dừng · '))+elapsed((timer.ended??now)-timer.started) : deadline ? deadlineLabel(deadline, now) : '';
  const chip = (
    <button className={onCard ? 'card-tag' : undefined}
      data-hint-tag={tag.id} style={style} disabled={onCard && archived}
      aria-haspopup={archived ? undefined : kind === 'temporal' ? 'dialog' : 'menu'}
      onClick={click} onContextMenu={context}>
      <Icon size={onCard ? 12 : 14} aria-hidden="true" />
      <span>{tag.id==='builtin:time' && label ? label : tag.name+(label?' · '+label:'')}{rounds!=null?' ↻ '+rounds:''}</span>
    </button>
  );
  if (!next || archived) return chip;
  const hint = t('Next state', 'Trạng thái tiếp theo') + ' · ' + next.name;
  return (
    <span className="state-chip" style={style}>
      {chip}
      <button className="state-next" aria-label={hint} data-hint-text={hint} onClick={advance}>
        <ChevronRight size={onCard ? 12 : 14} aria-hidden="true" />
      </button>
    </span>
  );
}

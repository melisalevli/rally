import {useEffect,useState} from 'react'
import {useApp} from '../ctx'
import {CUR,TODAY,TODAY_S,applies,dim,perProgress,todayHabits,wday,ym,size,tickKey} from '../data'
import {instances,periodOf,progress} from '../period'
import type {Per} from '../period'
import type {Room} from '../data'
import {TODAY_ISO,api,iso} from '../api'
import {useStore} from '../store'
import {Avatars,GEAR,NaBox,Orb,TickBox,col,useInit,useNames} from '../components/bits'
import {Select} from '../components/Select'
import {Seg} from '../components/Seg'
const YD=new Date(TODAY.y,TODAY.m,TODAY.d-1),YEST=iso(YD.getFullYear(),YD.getMonth(),YD.getDate()),YWD=(YD.getDay()+6)%7 // yesterday: the only past day that can still be changed
interface V{id:string;origin_id:string;title:string;days:number;once?:number;per?:Per|null;target?:number|null;assigned_to:string[]|null;valid_from:string;archived_at:string|null} // a habit version (edits are versioned)
type Day='today'|'yest'
/** the history is fetched from 6 days before the month starts, so a week that began in the previous month is complete */
const FROM0=(y:number,m:number)=>{const d=new Date(y,m,-5);return iso(d.getFullYear(),d.getMonth(),d.getDate())}
function History({room,day,setDay}:{room:Room;day:Day;setDay:(d:Day)=>void}){
  const {t,lang,days:wd}=useApp(),{ticks,toggle,tickDay,hist}=useStore(),names=useNames(room),all=names.map((_,p)=>p).filter(p=>!(room.mode==='managed'&&room.isAdmin[p])) // managed: the admin has no tasks, so no heatmap / table of their own
  const [view,setView]=useState<'map'|'table'>('map'),[who,setWho]=useState(-1),[mk,setMk]=useState(CUR),[sel,setSel]=useState(TODAY.d)
  const [data,setData]=useState<{vers:V[];set:Set<string>}>({vers:[],set:new Set()}),[Y,Mo]=ym(mk)
  useEffect(()=>{let live=true // one request per month: ticks of everyone + the habit versions of that month
    api<{checkins:{habit_id:string;user_id:string;date:string}[];habits:V[]}>('GET',`/rooms/${room.id}/checkins?from=${FROM0(Y,Mo)}&to=${iso(Y,Mo,dim(mk))}`)
      .then(d=>{if(live)setData({vers:d.habits,set:new Set(d.checkins.map(c=>`${c.habit_id}:${c.user_id}:${c.date}`))})}).catch(()=>{})
    return()=>{live=false}},[room.id,mk])
  useEffect(()=>{const d=day==='yest'?YD:new Date(TODAY.y,TODAY.m,TODAY.d);setMk(d.getFullYear()*12+d.getMonth());setSel(d.getDate())},[day]) // Yesterday / Today also moves the heatmap to that date
  const ps=who<0?all:[who],sm=room.start[0]*12+room.start[1],last=mk===CUR?TODAY.d:dim(mk),start=sm*32+room.start[2]
  const ml=(k:number,style:'long'|'short')=>new Intl.DateTimeFormat(lang,{month:style}).format(new Date(ym(k)[0],ym(k)[1],1))
  const act=(d:number)=>data.vers.filter(v=>v.once||v.per||(v.valid_from<=iso(Y,Mo,d)&&(!v.archived_at||iso(Y,Mo,d)<v.archived_at)&&((v.days>>wday(mk,d))&1)===1))
  const rawDone=(v:V,p:number,date:string)=>date===TODAY_ISO?!!ticks[`${room.id}:${v.id}:${p}`]:p===0?hist.done.has(`${v.id}:${date}`):data.set.has(`${v.id}:${room.memberIds[p]}:${date}`)
  /** "X a week / Y a month": the week / month shows one mark: done on the day the goal was reached, missed on its last day (nothing before that) */
  const pitem=(v:V,p:number,date:string)=>{if(!v.per||!v.target)return null
    const f0=FROM0(Y,Mo),w=room.win[p],lo=[v.valid_from,w?.from??'',f0].sort().pop()!,hi=[v.archived_at,w?.to].filter((x):x is string=>!!x).sort()[0]??null,tk:string[]=[]
    for(let i=0;i<dim(mk)+6;i++){const dt=new Date(Y,Mo,-5+i),s=iso(dt.getFullYear(),dt.getMonth(),dt.getDate());if(s<=TODAY_ISO&&rawDone(v,p,s))tk.push(s)}
    return instances(tk,v.per,v.target,periodOf(lo,v.per)[0]<f0&&lo===f0?f0:lo,hi,TODAY_ISO).find(i=>i.date===date)??null}
  const done=(v:V,p:number,d:number)=>{const date=iso(Y,Mo,d);return v.per?!!pitem(v,p,date)?.ok:rawDone(v,p,date)}
  const live=(d:number)=>d<=last&&mk*32+d>=start
  const app=(v:V,p:number,date:string)=>applies(room,{assign:v.assigned_to},p,date) // does this habit count for this member that day? (managed: assignees only, never the admin)
  const has=(v:V,p:number,d:number)=>app(v,p,iso(Y,Mo,d))&&(v.per?!!pitem(v,p,iso(Y,Mo,d)):!v.once||done(v,p,d)) // a once habit does not exist for the statistics until it is ticked
  const den=(d:number,q:number[])=>q.reduce((s,p)=>s+act(d).filter(v=>has(v,p,d)).length,0)
  const count=(d:number,q:number[])=>q.reduce((s,p)=>s+act(d).filter(v=>has(v,p,d)&&done(v,p,d)).length,0)
  const rate=(d:number,q:number[])=>!live(d)||!den(d,q)?null:count(d,q)/den(d,q)
  const lv=(r:number)=>r===0?0:r<.5?1:r<1?2:3
  const ld=Array.from({length:last},(_,i)=>i+1).filter(d=>live(d)&&den(d,ps)>0),sd=ld.includes(sel)?sel:ld[ld.length-1]??1
  const pick=(y:number,m:number)=>{const k=Math.min(Math.max(y*12+m,sm),CUR);setMk(k);setSel(k===CUR?TODAY.d:dim(k))}
  const picker=CUR>sm&&<span className="msp">
    <Select aria={t('month')} label={ml(mk,'long')} value={Mo} items={Array.from({length:12},(_,m)=>[m,ml(Y*12+m,'long'),Y*12+m<sm||Y*12+m>CUR] as [number,string,boolean])} onChange={m=>pick(Y,m)}/>
    <Select aria={t('year')} label={String(Y)} value={Y} items={Array.from({length:TODAY.y-room.start[0]+1},(_,i)=>[TODAY.y-i,String(TODAY.y-i)] as [number,string])} onChange={y=>pick(y,Mo)}/></span>
  const flip=(v:V,d:number)=>{const date=iso(Y,Mo,d);if(date===TODAY_ISO)toggle(`${room.id}:${v.id}:0`);else tickDay(v.id,date)}
  const cell=(v:V,p:number,d:number)=>{const c=done(v,p,d)?<span className="ok" style={col(room,p)}>✓</span>:<span className="no">✕</span>,date=iso(Y,Mo,d)
    return p===0&&!v.per&&app(v,0,date)&&(date===TODAY_ISO||date===YEST)?<button type="button" className="tg" aria-label={`${v.title}, ${dn(d)}`} aria-pressed={done(v,p,d)} onClick={()=>flip(v,d)}>{c}</button>:c}
  const joined=hist.rooms.find(r=>r.id===room.id)?.joined,canYest=!joined||joined<=YEST // not before I joined
  const dn=(d:number)=>`${wd[wday(mk,d)]} ${d} ${ml(mk,'short')}`
  const origins=[...new Set(data.vers.filter(v=>!(v.once||v.per)||ps.some(p=>[...Array(dim(mk))].some((_,i)=>has(v,p,i+1)))).map(v=>v.origin_id))],title=(o:string)=>data.vers.filter(v=>v.origin_id===o).sort((a,b)=>a.valid_from.localeCompare(b.valid_from)).pop()!.title
  return <section className="card"><div className="rt hh"><h2>{ml(mk,'long')} {t('hist')}</h2>{picker}</div>
    <div className="ctl"><Seg items={[['map',t('hm')],['table',t('tb')]]} value={view} onPick={setView}/>
      <Seg items={[[-1,t('all')],...all.map(p=>[p,names[p]] as [number,string])]} value={who} onPick={setWho}/></div>
    {view==='map'?<><div className="hm">{wd.map(x=><span key={x} className="dh">{x[0]}</span>)}{Array.from({length:wday(mk,1)},(_,i)=><span key={'b'+i}/>)}
      {Array.from({length:dim(mk)},(_,i)=>{const d=i+1,r=rate(d,ps)
        return r===null?<span key={d} className="cell fut">{d}</span>:<button key={d} type="button" className={`cell l${lv(r)}${d===sd?' sel':''}`} onClick={()=>setSel(d)} aria-label={`${dn(d)}, ${Math.round(r*100)}%`}>{d}</button>})}</div>
      <div className="leg"><span><i className="cell l0"/>{t('none')}</span><span><i className="cell l1"/>{t('some')}</span><span><i className="cell l3"/>{t('done')}</span></div>
      {ld.length>0&&<div className="det"><b>{dn(sd)}</b>{ps.map(p=><span key={p}>{names[p]} {den(sd,[p])?`${count(sd,[p])}/${den(sd,[p])}`:'–'}</span>)}</div>}</>
    :!origins.length||!ld.length?<p className="hint emp">{t('nodata')}</p>
    :<><div className="tw"><table><thead><tr><th>{t('date')}</th>{origins.map(o=><th key={o} className="hg" colSpan={ps.length}>{title(o)}</th>)}</tr></thead>
      <tbody>{[...ld].reverse().map(d=><tr key={d}><td>{dn(d)}</td>{origins.map(o=>{const v=act(d).find(x=>x.origin_id===o);return ps.map((p,j)=><td key={o+p} className={j===0?'gs':''}>
        {!v||!has(v,p,d)?<span className="no">–</span>:cell(v,p,d)}</td>)})}</tr>)}</tbody></table></div>
      <div className="leg">{ps.map(p=><span key={p}><i className="sw" style={col(room,p)}/>{names[p]}</span>)}</div><p className="note">{t('locked')}</p></>}
    {view==='map'&&<div className={'dnav'+(day==='yest'?' r':'')}>{day==='yest'?<button type="button" className="pill" onClick={()=>setDay('today')}>{t('td')} ›</button>
      :canYest&&<button type="button" className="pill" onClick={()=>setDay('yest')}>‹ {t('yest')}</button>}</div>}</section>
}
export function RoomPage({id}:{id:string}){
  const {rooms,ticks,toggle,tickDay,hist,me}=useStore(),room=rooms.find(r=>r.id===id),{t}=useApp(),names=useNames(room),ini=useInit(room)
  const [day,setDay]=useState<Day>('today'),[yd,setYd]=useState<{vers:V[];set:Set<string>}|null>(null)
  useEffect(()=>{setDay('today')},[id])
  useEffect(()=>{if(day!=='yest')return;let live=true;setYd(null) // the others' ticks of yesterday (mine come from the store)
    api<{checkins:{habit_id:string;user_id:string}[];habits:V[]}>('GET',`/rooms/${id}/checkins?from=${YEST}&to=${YEST}`)
      .then(d=>{if(live)setYd({vers:d.habits,set:new Set(d.checkins.map(c=>`${c.habit_id}:${c.user_id}`))})}).catch(()=>{})
    return()=>{live=false}},[day,id])
  if(!room)return <p className="mut">{t('nf')}</p>
  const watching=room.mode==='managed'&&room.myRole==='admin' // managed: the admin only watches
  // a once habit is open for a member until the day they ticked it; yesterday it is still there if they ticked it yesterday or have not ticked it yet
  const onceOpen=(hid:string,p:number)=>{const c=room.habits.find(h=>h.id===hid)?.done?.[room.memberIds[p]];return !c||c===YEST}
  // the left card shows today's habits, or the habits of yesterday as they were then
  const rows=day==='yest'
    ?(yd?.vers??[]).filter(v=>v.valid_from<=YEST&&(!v.archived_at||YEST<v.archived_at)&&(v.once||v.per||((v.days>>YWD)&1)===1)).map(v=>({id:v.id,name:v.title,once:!!v.once,per:!!v.per,pg:v.per?`${progress(room.habits.find(h=>h.id===v.id)?.pticks?.[me?.id??'']??[],v.per,v.target??1,YEST).n}/${v.target}`:undefined,on:(p:number)=>p===0?hist.done.has(`${v.id}:${YEST}`):!!yd?.set.has(`${v.id}:${room.memberIds[p]}`),na:(p:number)=>!applies(room,{assign:v.assigned_to,per:v.per??undefined,target:v.target??undefined,pticks:room.habits.find(h=>h.id===v.id)?.pticks},p,YEST)||(!!v.once&&!onceOpen(v.id,p)),click:()=>tickDay(v.id,YEST)}))
      .filter(r=>!(r.once||r.per)||Array.from({length:size(room)},(_,p)=>p).some(p=>!r.na(p)))
    :todayHabits(room).map(h=>({id:h.id,name:h.name,pg:h.per?`${perProgress(h,me?.id??'',TODAY_S).n}/${h.target}`:undefined,on:(p:number)=>!!ticks[tickKey(room,h,p)],na:(p:number)=>!applies(room,h,p,TODAY_S),click:()=>toggle(tickKey(room,h,0))}))
  return <div className="half"><section className="card"><div className="rt"><Orb i={room.icon} colors={room.iconColors}/><a className="ib" href={`#room/${id}/settings`} aria-label={t('roomset')} title={t('roomset')}><GEAR/></a></div>
    <div className="rt rtop"><h2>{t(day==='yest'?'ydh':'tdh')}</h2><Avatars room={room}/></div><p className="hint mode">{t(room.mode)}</p>{watching&&<p className="hint">{t('adm_only')}</p>}
    <div className="hbs fd" key={day}>{rows.map(r=><div key={r.id} className="hb"><span className="hn">{r.name}{r.pg&&<small className="pg">{r.pg}</small>}</span>
      <div className="pair" role="group" aria-label={r.name}>{Array.from({length:size(room)},(_,p)=><div key={p} className="pu">
        {r.na(p)?<NaBox label={`${r.name}, ${names[p]}: ${t('na')}`}/>:<TickBox style={col(room,p)} own={p===0} on={r.on(p)} letter={ini[p]} label={`${r.name}, ${names[p]}${p?` (${t('ro')})`:''}`} onClick={p===0?r.click:undefined}/>}</div>)}</div></div>)}</div></section>
    <History room={room} day={day} setDay={setDay}/></div>
}

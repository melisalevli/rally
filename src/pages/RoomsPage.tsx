import {useEffect,useState} from 'react'
import {useApp} from '../ctx'
import {mineHabits,perProgress,todayTotal} from '../data'
import {mineDone,todayDone,useStore} from '../store'
import {Avatars,Orb,TickBox,X,tickCol} from '../components/bits'
import {TODAY_S,tickKey} from '../data'
import type {Room} from '../data'
/** the order of the room cards on Today, remembered on this device (the grip is only shown on phones) */
const ORD='rally.roomOrder'
const loadOrder=():string[]=>{try{const a=JSON.parse(localStorage.getItem(ORD)||'[]');return Array.isArray(a)?a.filter((x:unknown):x is string=>typeof x==='string'):[]}catch{return []}}
const saveOrder=(a:string[])=>{try{localStorage.setItem(ORD,JSON.stringify(a))}catch{/* private mode: the order is just not remembered */}}
const GRIP=<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>
/** true on phones / narrow screens (same breakpoint as the Today layout in styles.css) */
const useMobile=()=>{const q='(max-width:820px)',[m,setM]=useState(()=>matchMedia(q).matches)
  useEffect(()=>{const mq=matchMedia(q),f=()=>setM(mq.matches);mq.addEventListener('change',f);return()=>mq.removeEventListener('change',f)},[])
  return m}
export function RoomsPage(){
  const {t}=useApp(),{ticks,rooms}=useStore()
  return <><JoinRow/><div className="grid">{rooms.map(r=>{const n=todayTotal(r),d=todayDone(ticks,r)
    return <a key={r.id} className="card room" href={`#room/${r.id}`}><div className="rt"><Orb i={r.icon} colors={r.iconColors}/><span className="tag">{t(r.mode)}</span></div>
      <h2>{r.name}</h2><div className="who"><Avatars room={r}/></div>
      <div className="cnt"><span>{t('td')}</span><b>{d}/{n}</b></div><div className="bar"><i style={{width:(n?d/n*100:0)+'%'}}/></div></a>})}
    <a className="card new" href="#new"><span className="mini"/><h2>{t('start')}</h2><p>{t('startd')}</p><span className="pill">{t('newroom')}</span></a></div></>
}
export function TodayPage(){
  const {t,lang}=useApp(),{ticks,toggle,rooms,me}=useStore(),mob=useMobile()
  const done=rooms.reduce((a,r)=>a+mineDone(ticks,r),0),total=rooms.reduce((a,r)=>a+mineHabits(r).length,0)
  // two groups: rooms where I tick boxes (To do) and managed rooms where I am the admin and only watch (Manage)
  const [order,setOrder]=useState(loadOrder),[drag,setDrag]=useState('')
  useEffect(()=>{saveOrder(order)},[order])
  const rank=(id:string)=>{const i=order.indexOf(id);return i<0?1e9:i},sorted=(l:Room[])=>[...l].sort((a,b)=>rank(a.id)-rank(b.id))
  const isAdmin=(r:Room)=>r.mode==='managed'&&r.myRole==='admin',todo=sorted(rooms.filter(r=>!isAdmin(r))),manage=sorted(rooms.filter(isAdmin))
  /** put room `id` at position `idx` among the rooms of its group (cards are only moved within their group) */
  const move=(gids:string[],id:string,idx:number)=>setOrder(o=>{const rk=(x:string)=>{const i=o.indexOf(x);return i<0?1e9:i}
    const cur=[...gids].sort((a,b)=>rk(a)-rk(b)).filter(x=>x!==id);cur.splice(Math.max(0,Math.min(idx,cur.length)),0,id);return [...cur,...o.filter(x=>!gids.includes(x))]})
  const grab=(e:React.PointerEvent<HTMLButtonElement>,gids:string[],id:string)=>{
    e.preventDefault();setDrag(id);document.body.classList.add('dragging');let y=e.clientY
    const place=()=>{const others=Array.from(document.querySelectorAll<HTMLElement>('[data-rid]')).filter(el=>el.dataset.rid!==id&&gids.includes(el.dataset.rid!))
      move(gids,id,others.filter(el=>{const b=el.getBoundingClientRect();return b.top+b.height/2<y}).length)}
    const mv=(ev:PointerEvent)=>{y=ev.clientY;place()}
    const tick=setInterval(()=>{if(y<90)scrollBy(0,-10);else if(y>innerHeight-90)scrollBy(0,10);else return;place()},16) // scroll while holding a card near an edge
    const end=()=>{clearInterval(tick);removeEventListener('pointermove',mv);removeEventListener('pointerup',end);removeEventListener('pointercancel',end);document.body.classList.remove('dragging');setDrag('')}
    addEventListener('pointermove',mv);addEventListener('pointerup',end);addEventListener('pointercancel',end)}
  const keys=(e:React.KeyboardEvent,gids:string[],id:string)=>{const i=sorted(rooms.filter(r=>gids.includes(r.id))).findIndex(r=>r.id===id)
    if(e.key==='ArrowUp'){e.preventDefault();move(gids,id,i-1)}else if(e.key==='ArrowDown'){e.preventDefault();move(gids,id,i+1)}}
  const head=(r:Room,g:Room[])=>{const gids=g.map(x=>x.id)
    const grip=<button type="button" className="dgh" aria-label={t('drag')} title={t('drag')} onPointerDown={e=>grab(e,gids,r.id)} onKeyDown={e=>keys(e,gids,r.id)}>{GRIP}</button>
    // phone: icon and name on one line, no mode tag
    return mob?<div className="rt"><span className="rn"><Orb i={r.icon} colors={r.iconColors}/><h2>{r.name}</h2></span><span className="rtr">{grip}</span></div>
      :<><div className="rt"><Orb i={r.icon} colors={r.iconColors}/><span className="rtr"><span className="tag">{t(r.mode)}</span>{grip}</span></div><h2>{r.name}</h2></>}
  const todoCard=(r:Room)=>{const H=mineHabits(r)
    return <section key={r.id} data-rid={r.id} className={'card rb'+(drag===r.id?' dragging':'')}>{head(r,todo)}
      <div className="hbs">{H.length?H.map(h=><div key={h.id} className="trow"><TickBox own style={tickCol(r,0)} on={!!ticks[tickKey(r,h,0)]} label={h.name} onClick={()=>toggle(tickKey(r,h,0))}/><span className="hn">{h.name}{h.per&&<small className="pg">{perProgress(h,me?.id??'',TODAY_S).n}/{h.target}</small>}</span></div>):<p className="hint">{t('rest')}</p>}</div>
      {H.length>0&&<>{!mob&&<div className="cnt"><span>{t('mine')}</span><b>{mineDone(ticks,r)}/{H.length}</b></div>}<div className="bar"><i style={{width:mineDone(ticks,r)/H.length*100+'%'}}/></div></>}
      <a className="lnk" href={`#room/${r.id}`}>{t('open')} →</a></section>}
  // the admin has no progress of their own: they see how far their members are today
  const manageCard=(r:Room)=>{const n=todayTotal(r),d=todayDone(ticks,r)
    return <section key={r.id} data-rid={r.id} className={'card rb'+(drag===r.id?' dragging':'')}>{head(r,manage)}
      {n>0?<><div className="cnt"><span>{t('mtoday')}</span><b>{d}/{n}</b></div><div className="bar"><i style={{width:d/n*100+'%'}}/></div></>:<p className="hint">{t('rest')}</p>}
      <div className="lks"><a className="lnk" href={`#room/${r.id}`}>{t('open')} →</a><a className="lnk" href={`#room/${r.id}/settings`}>{t('settings')} →</a></div></section>}
  // like Sign up / Log in: the berry area splits the page vertically; rooms are listed one under another on the right
  return <div className="auth td"><section className="auth-l top"><div className="orb" aria-hidden="true"/>
    <div className="sk"><h1>{t('today_t')}</h1><p className="tdd">{new Date().toLocaleDateString(lang,{day:'numeric',month:'long',year:'numeric'})}</p>{total>0&&<p className="tdn"><b>{done}/{total}</b><span>{t('td_done')}</span></p>}<p className="sub">{t('today_s')}</p></div></section>
    <section className={'auth-r tdr'+(rooms.length?'':' empty')}>{!rooms.length?<p className="tde">{t('no_today')}</p>:<div className="tdl">{todo.length>0&&manage.length>0&&<div className="lb tdh">{t('todo')}</div>}{todo.map(todoCard)}
      {manage.length>0&&<div className="lb tdh">{t('manage')}</div>}{manage.map(manageCard)}</div>}</section></div>
}
function JoinRow(){
  const {t}=useApp(),{joinRoom}=useStore(),[code,setCode]=useState(''),[msg,setMsg]=useState(''),[sent,setSent]=useState(false)
  const go=async()=>{setMsg('');if(!code.trim())return;try{const s=await joinRoom({code});setSent(s!=='active');setCode('')}catch(x){const k='err_'+(x as {code?:string}).code;setMsg(t(k)!==k?t(k):t('err_error'))}}
  useEffect(()=>{if(!sent)return;const k=(e:KeyboardEvent)=>e.key==='Escape'&&setSent(false);addEventListener('keydown',k);return()=>removeEventListener('keydown',k)},[sent])
  return <><div className="jr"><div className="invite"><div className="tools"><input className="in" placeholder={t('jcode')} aria-label={t('jcode')} value={code} maxLength={9} onChange={e=>setCode(e.target.value.toUpperCase())} onKeyDown={e=>e.key==='Enter'&&go()}/>
    <button type="button" className="pill pr" onClick={go}>{t('jbtn')}</button></div>{msg&&<p className="err jm">{msg}</p>}</div></div>
    {sent&&<><div className="ov" onClick={()=>setSent(false)}/><div className="card md" role="dialog" aria-modal="true" aria-labelledby="mdt"><button type="button" className="ib xc" aria-label={t('close')} onClick={()=>setSent(false)}><X/></button>
      <div className="mh"><span className="mini" aria-hidden="true"/><h2 id="mdt">{t('jt')}</h2></div><p className="mt">{t('jreq')}</p></div></>}</>
}

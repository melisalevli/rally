import {useEffect,useState} from 'react'
import {useApp} from '../ctx'
import {mineHabits,todayTotal} from '../data'
import {mineDone,todayDone,useStore} from '../store'
import {Avatars,Orb,TickBox,X} from '../components/bits'
import {tickKey} from '../data'
import type {Room} from '../data'
export function RoomsPage(){
  const {t}=useApp(),{ticks,rooms}=useStore()
  return <><JoinRow/><div className="grid">{rooms.map(r=>{const n=todayTotal(r),d=todayDone(ticks,r)
    return <a key={r.id} className="card room" href={`#room/${r.id}`}><div className="rt"><Orb i={r.icon} colors={r.iconColors}/><span className="tag">{t(r.mode)}</span></div>
      <h2>{r.name}</h2><div className="who"><Avatars room={r}/></div>
      <div className="cnt"><span>{t('td')}</span><b>{d}/{n}</b></div><div className="bar"><i style={{width:(n?d/n*100:0)+'%'}}/></div></a>})}
    <a className="card new" href="#new"><span className="mini"/><h2>{t('start')}</h2><p>{t('startd')}</p><span className="pill">{t('newroom')}</span></a></div></>
}
export function TodayPage(){
  const {t,lang}=useApp(),{ticks,toggle,rooms}=useStore()
  const done=rooms.reduce((a,r)=>a+mineDone(ticks,r),0),total=rooms.reduce((a,r)=>a+mineHabits(r).length,0)
  // two groups: rooms where I tick boxes (To do) and managed rooms where I am the admin and only watch (Manage)
  const isAdmin=(r:Room)=>r.mode==='managed'&&r.myRole==='admin',todo=rooms.filter(r=>!isAdmin(r)),manage=rooms.filter(isAdmin)
  const head=(r:Room)=><><div className="rt"><Orb i={r.icon} colors={r.iconColors}/><span className="tag">{t(r.mode)}</span></div><h2>{r.name}</h2></>
  const todoCard=(r:Room)=>{const H=mineHabits(r)
    return <section key={r.id} className="card rb">{head(r)}
      <div className="hbs">{H.length?H.map(h=><div key={h.id} className="trow"><TickBox own on={!!ticks[tickKey(r,h,0)]} label={h.name} onClick={()=>toggle(tickKey(r,h,0))}/><span className="hn">{h.name}</span></div>):<p className="hint">{t('rest')}</p>}</div>
      {H.length>0&&<><div className="cnt"><span>{t('mine')}</span><b>{mineDone(ticks,r)}/{H.length}</b></div><div className="bar"><i style={{width:mineDone(ticks,r)/H.length*100+'%'}}/></div></>}
      <a className="lnk" href={`#room/${r.id}`}>{t('open')} →</a></section>}
  // the admin has no progress of their own: they see how far their members are today
  const manageCard=(r:Room)=>{const n=todayTotal(r),d=todayDone(ticks,r)
    return <section key={r.id} className="card rb">{head(r)}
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

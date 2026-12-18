import {useEffect,useRef,useState} from 'react'
import type {CSSProperties} from 'react'
import {createPortal} from 'react-dom'
import {useApp,useDismiss} from '../ctx'
import {useStore} from '../store'
import type {Notif} from '../store'
import {X} from './bits'
import {Modal} from './UserList'
import {UserSearch} from './UserSearch'
const BURGER=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
const HOME=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/></svg>
const NAV=['rooms','today','profile']
/** true on phones: there the side menu and its pop-ups are drawn straight into <body>, above the whole page */
const useMob=()=>{const q='(max-width:820px)',[m,s]=useState(()=>matchMedia(q).matches);useEffect(()=>{const l=matchMedia(q),f=()=>s(l.matches);l.addEventListener('change',f);return()=>l.removeEventListener('change',f)},[]);return m}
const BELLI=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>
const Seg=<T extends string>({items,value,onPick}:{items:[T,string][];value:T;onPick:(v:T)=>void})=>(
  <div className="seg" role="group">{items.map(([v,l])=><button key={v} type="button" aria-pressed={value===v} onClick={()=>onPick(v)}>{l}</button>)}</div>)
/** Logo, pills (Rooms / Today / Profile), bell, settings. `bare` = Sign up / Log in: logo and settings only. */
export function Header({page,bare,back}:{page:string;bare?:boolean;back?:string}){
  const mob=useMob(),{t,lang,theme,setLang,setTheme}=useApp(),{logout,notifs,readNotifs,answerNotif}=useStore()
  const [open,setOpen]=useState(false),[nOpen,setNOpen]=useState(false),[sel,setSel]=useState<Notif|null>(null),[menu,setMenu]=useState(false),[srch,setSrch]=useState(false),ref=useRef<HTMLDivElement>(null),nref=useRef<HTMLDivElement>(null)
  useDismiss(ref,()=>setOpen(false));useDismiss(nref,()=>{if(!mob)setNOpen(false)})
  useEffect(()=>{setOpen(false);setNOpen(false);setMenu(false)},[page])
  useEffect(()=>{if(!sel)return;const k=(e:KeyboardEvent)=>{if(e.key==='Escape')setSel(null)};addEventListener('keydown',k);return()=>removeEventListener('keydown',k)},[sel])
  const msg=(n:Notif)=>t(n.type==='follow_request'?'n_follow':n.type==='followed'?'n_followed':n.type==='room_invite'?'n_inv':'n_join').replace('{n}',n.payload.display_name).replace('{r}',n.payload.room_name??'')
  const answer=async(d:'approve'|'reject')=>{if(!sel)return;const n=sel;setSel(null);await answerNotif(n,d)}
  const bellBtn=<button className="pill bellb" type="button" aria-label={t('bell')} aria-expanded={nOpen} aria-controls="npop" onClick={()=>{if(!nOpen)readNotifs();setNOpen(!nOpen);setOpen(false)}}>{BELLI}<span className="mlb">{t('bell')}</span>{notifs.some(n=>!n.read_at)&&<span className="dot"/>}</button>
  const bellPop=nOpen&&<div className="pop" id="npop" style={{left:0,right:'auto'}}><button type="button" className="ib xc" aria-label={t('close')} onClick={()=>setNOpen(false)}><X/></button><div><div className="lb">{t('bell')}</div>
        <div className="nl">{notifs.length?notifs.map(n=><button key={n.id} type="button" className="nrow" onClick={()=>{if(n.type==='followed'){setNOpen(false);location.hash='u/'+n.payload.username}else setSel(n)}}><span className="av" style={{'--c':n.payload.avatar_color} as CSSProperties} aria-hidden="true">{(n.payload.display_name||n.payload.username||'?')[0].toUpperCase()}</span><span>{msg(n)}</span></button>):<p className="hint">{t('nnone')}</p>}</div></div></div>
  const bellEl=<div className="setw" ref={nref}>{bellBtn}{!mob&&bellPop}</div>
  const menuEl=<div className={'menu'+(menu?' on':'')+(bare?' bare':'')} onClick={e=>{if((e.target as HTMLElement).closest('a'))setMenu(false)}}>
    {mob&&!bare&&<button type="button" className="ib xc mx" aria-label={t('close')} onClick={()=>setMenu(false)}><X/></button>}
    {!bare&&!mob&&bellEl}
    {!bare&&NAV.map(x=><a key={x} className="pill" href={'#'+x} aria-current={x===page?'page':undefined}>{t(x)}</a>)}
    {!bare&&<button type="button" className="pill srb" onClick={()=>{setMenu(false);setSrch(true)}}>{t('srch')}</button>}
    <div className="setw" ref={ref}>
      <button className="pill" type="button" aria-expanded={open} onClick={()=>{setOpen(o=>!o);setNOpen(false)}}>{t('settings')}</button>
      {open&&<div className="pop"><button type="button" className="ib xc" aria-label={t('close')} onClick={()=>setOpen(false)}><X/></button><div><div className="lb">{t('theme')}</div><Seg items={[['light',t('light')],['dark',t('dark')]]} value={theme} onPick={setTheme}/></div>
        <div><div className="lb">{t('lang')}</div><Seg items={[['en','EN'],['tr','TR']]} value={lang} onPick={setLang}/></div>
        {!bare&&<button type="button" className="pill" style={{justifyContent:'center'}} onClick={logout}>{t('logout')}</button>}</div>}
    </div></div>
  return <nav className={'nav'+(mob&&back!==undefined&&!bare?' nbk':'')} aria-label="Main">
    {mob&&back!==undefined&&!bare&&<a className="pill bk bkh" href={'#'+back} aria-label={t('today')}>{HOME}</a>}
    <span className="logo">Rally</span>
    {!bare&&(mob?<span className="nr"><div className="setw nb" ref={nref}>{bellBtn}</div><button type="button" className="pill burger" aria-label={t('menu')} aria-expanded={menu} onClick={()=>setMenu(m=>!m)}>{menu?<X/>:BURGER}{!mob&&!menu&&notifs.some(n=>!n.read_at)&&<span className="dot"/>}</button></span>:<button type="button" className="pill burger" aria-label={t('menu')} aria-expanded={menu} onClick={()=>setMenu(m=>!m)}>{menu?<X/>:BURGER}{!mob&&!menu&&notifs.some(n=>!n.read_at)&&<span className="dot"/>}</button>)}
    {mob&&!bare&&nOpen&&bellPop&&createPortal(<><div className="mbd" onClick={()=>setNOpen(false)}/>{bellPop}</>,document.body)}
    {mob&&!bare?menu&&createPortal(<><div className="mbd" onClick={()=>setMenu(false)}/>{menuEl}</>,document.body):menuEl}
    {srch&&<Modal title={t('srch')} onClose={()=>setSrch(false)}><UserSearch focus/></Modal>}
    {sel&&createPortal(<><div className="ov" onClick={()=>setSel(null)}/>
      <div className="card md" role="dialog" aria-modal="true" aria-labelledby="mdt"><button type="button" className="ib xc" aria-label={t('close')} onClick={()=>setSel(null)}><X/></button>
        <h2 id="mdt" className="mh">{msg(sel)}</h2>
        <div style={{display:'grid',gap:2}}><p style={{margin:0}}>{t(sel.type==='room_invite'?'invby':'reqby')}: <b>@{sel.payload.username}</b></p>{sel.payload.room_name&&<p style={{margin:0}}>{t('invto')}: <b>{sel.payload.room_name}</b></p>}</div>
        <div className="btns"><button type="button" className="pill pr" onClick={()=>answer('approve')}>{t('accb')}</button><button type="button" className="pill" onClick={()=>answer('reject')}>{t('dc')}</button></div></div></>,document.body)}
  </nav>
}

import {useEffect,useState} from 'react'
import {useApp} from '../ctx'
import {api} from '../api'
import type {UserLite} from '../api'
import {useStore} from '../store'
import {UserRow} from './UserList'
type Hit=UserLite&{is_public:number;st:'none'|'pending'|'accepted'}
/** Username search with Follow / Request buttons. On a phone it opens from the menu as a pop-up. */
export function UserSearch({focus}:{focus?:boolean}){
  const {t}=useApp(),{refreshSocial}=useStore(),[q,setQ]=useState(''),[res,setRes]=useState<Hit[]|null>(null)
  useEffect(()=>{ // wait ~300 ms after typing, only from 2 characters on, prefix match, no leading @ needed
    const s=q.replace(/^@/,'').trim();if(s.length<2){setRes(null);return}
    let live=true;const h=setTimeout(()=>{api<(UserLite&{is_public:number;requested:boolean;following:boolean})[]>('GET','/users/search?q='+encodeURIComponent(s))
      .then(r=>{if(live)setRes(r.map(x=>({...x,st:x.following?'accepted':x.requested?'pending':'none'})))}).catch(()=>{if(live)setRes([])})},300)
    return()=>{live=false;clearTimeout(h)}},[q])
  const put=(u:Hit,st:Hit['st'])=>setRes(a=>a&&a.map(x=>x.username===u.username?{...x,st}:x))
  const tog=async(u:Hit)=>{try{
    if(u.st==='none'){const r=await api<{status:'pending'|'accepted'}>('POST',`/users/${u.username}/follow`);put(u,r.status)}
    else{await api('POST',`/users/${u.username}/unfollow`);put(u,'none')}
    refreshSocial()}catch{/* keep the button as it was */}}
  const btn=(u:Hit)=>u.st==='accepted'?<button type="button" className="pill pr sm" onClick={()=>tog(u)}>✓ {t('p_fg')}</button>
    :u.st==='pending'?<button type="button" className="pill sm" disabled>{t('p_rd')}</button>
    :<button type="button" className="pill sm" onClick={()=>tog(u)}>{t(u.is_public?'p_fw':'p_rq')}</button>
  return <div className="srw"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
    <input className="sri" type="search" placeholder={t('srch')} aria-label={t('srch')} value={q} onChange={e=>setQ(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} autoFocus={focus}/>
    {res&&<div className="fres">{res.length?res.map(u=><UserRow key={u.username} u={u} right={btn(u)}/>):<p className="hint">{t('p_no')}</p>}</div>}</div>
}

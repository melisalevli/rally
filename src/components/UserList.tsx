import {useCallback,useEffect,useState} from 'react'
import type {CSSProperties,ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {useApp} from '../ctx'
import {api} from '../api'
import type {UserLite} from '../api'
import {useStore} from '../store'
import {X} from './bits'
export const LOCK=<svg className="lk" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>
/** small round avatar in the person's own colour */
export const Av=({u}:{u:UserLite}) => <span className="av" style={{'--c':u.avatar_color} as CSSProperties} aria-hidden="true">{(u.display_name||u.username)[0].toUpperCase()}</span>
/** one person: avatar + @username (opens their profile), optional buttons on the right */
export const UserRow=({u,right}:{u:UserLite;right?:ReactNode}) => <div className="row"><a className="who ulk" href={'#u/'+u.username}><Av u={u}/><span>@{u.username}</span></a>{right}</div>
export function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  const {t}=useApp()
  useEffect(()=>{const k=(e:KeyboardEvent)=>e.key==='Escape'&&onClose();addEventListener('keydown',k);return()=>removeEventListener('keydown',k)},[onClose])
  return createPortal(<><div className="ov" onClick={onClose}/><div className="card md mw" role="dialog" aria-modal="true" aria-labelledby="mdt"><button type="button" className="ib xc" aria-label={t('close')} onClick={onClose}><X/></button><h2 id="mdt" className="mh">{title}</h2>{children}</div></>,document.body)
}
/** Followers / Following list. On my own followers list, pending follow requests come first (Approve / Reject). Blocked people are never listed (the server leaves them out). */
export function FollowModal({kind,username,own,pub,onClose}:{kind:'followers'|'following';username:string;own:boolean;pub:boolean;onClose:()=>void}){
  const {t}=useApp(),{social,refreshSocial}=useStore(),[list,setList]=useState<UserLite[]|null>(null)
  const load=useCallback(()=>{api<UserLite[]>('GET',`/users/${encodeURIComponent(username)}/follows/${kind}`).then(setList).catch(()=>setList([]))},[username,kind])
  useEffect(()=>{setList(null);load()},[load])
  const answer=async(id:string,d:'approve'|'reject')=>{await api('POST',`/follow-requests/${id}/${d}`).catch(()=>{});await refreshSocial();load()}
  const showReq=own&&kind==='followers'&&(!pub||social.requests.length>0)
  return <Modal title={t(kind==='followers'?'fol':'fng')} onClose={onClose}>
    {showReq&&<><div className="lb">{t('reqs')}{social.requests.length?` (${social.requests.length})`:''}</div>
      {social.requests.length?<div className="sl">{social.requests.map(r=><UserRow key={r.id} u={r} right={<span className="acts"><button type="button" className="pill sm pr" onClick={()=>answer(r.id,'approve')}>{t('appr')}</button><button type="button" className="pill sm" onClick={()=>answer(r.id,'reject')}>{t('rej')}</button></span>}/>)}</div>:<p className="hint">{t('noreq')}</p>}
      <div className="lb">{t('fol')}</div></>}
    {list===null?null:list.length?<div className="sl bls">{list.map(u=><UserRow key={u.username} u={u}/>)}</div>:<p className="hint">{t('nofol')}</p>}
  </Modal>
}

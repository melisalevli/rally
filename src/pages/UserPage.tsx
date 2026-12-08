import {useEffect,useRef,useState} from 'react'
import type {CSSProperties} from 'react'
import {useApp} from '../ctx'
import {api} from '../api'
import type {UserView} from '../api'
import {useStore} from '../store'
import type {Hist,HHab} from '../stats'
import {Select} from '../components/Select'
import {FollowModal,LOCK,Modal} from '../components/UserList'
import {ProfileBody} from './ProfilePage'
type Raw={rooms:{room_id:string;name:string;joined_at:string;left_at:string|null;win_from:string;win_to:string|null;count_on_profile:number}[];habits:HHab[];done:[string,string][]}
const toHist=(r:Raw):Hist=>({rooms:r.rooms.map(x=>({id:x.room_id,name:x.name,count:!!x.count_on_profile,joined:x.joined_at,left:x.left_at,from:x.win_from,to:x.win_to})),habits:r.habits,done:new Set(r.done.map(d=>d[0]+':'+d[1]))})
/** #u/<username>: someone else's profile. Follow / Request / Requested / Unfollow, a More menu, follower lists (public, or when I am an accepted follower), and their statistics. */
export function UserPage({username}:{username:string}){
  const {t}=useApp(),{rooms,refreshSocial}=useStore()
  const [v,setV]=useState<UserView|null>(null),[miss,setMiss]=useState(false),[hist,setHist]=useState<Hist|null>(null),[mdl,setMdl]=useState<'followers'|'following'|null>(null),[inv,setInv]=useState(false),[can,setCan]=useState<string[]|null>(null),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),tm=useRef(0)
  useEffect(()=>{let live=true;setV(null);setMiss(false);setHist(null);setMdl(null);setInv(false)
    api<UserView>('GET','/users/'+encodeURIComponent(username)).then(u=>{if(!live)return;if(u.self){location.hash='profile';return}setV(u)}).catch(()=>{if(live)setMiss(true)})
    return()=>{live=false}},[username])
  const seen=!!v?.can_see
  useEffect(()=>{if(!seen||hist)return;let live=true // statistics of the rooms they count on their profile
    api<Raw>('GET',`/users/${encodeURIComponent(username)}/history`).then(r=>{if(live)setHist(toHist(r))}).catch(()=>{})
    return()=>{live=false}},[seen,username])
  if(miss)return <p className="mut">{t('unf')}</p>
  if(!v)return null
  const flash=(m:string)=>{setMsg(m);clearTimeout(tm.current);tm.current=window.setTimeout(()=>setMsg(''),2400)}
  const fail=(x:unknown)=>{const k='err_'+(x as {code?:string}).code;flash(t(k)!==k?t(k):t('err_error'))}
  const friend=v.rel==='accepted'&&v.follows_me
  const follow=async()=>{if(busy)return;setBusy(true)
    try{if(v.rel==='none'){const r=await api<{status:'pending'|'accepted'}>('POST',`/users/${v.username}/follow`)
        setV({...v,rel:r.status,followers:v.followers+(r.status==='accepted'?1:0),can_see:v.can_see||r.status==='accepted'})}
      else{await api('POST',`/users/${v.username}/unfollow`);setV({...v,rel:'none',followers:v.followers-(v.rel==='accepted'?1:0),can_see:!!v.is_public})}
      refreshSocial()}catch(x){fail(x)}finally{setBusy(false)}}
  const block=async()=>{try{await api('POST',`/users/${v.username}/block`);refreshSocial();location.hash='profile'}catch(x){fail(x)}}
  const menu=async(a:string)=>{if(a==='inv'){setCan(null);setInv(true);api<string[]>('GET',`/users/${v.username}/invitable`).then(setCan).catch(()=>setCan([]))} // only rooms they are not in yet
    else if(a==='blk')await block()
    else if(a==='rmf'){try{await api('POST',`/users/${v.username}/remove-follower`);setV({...v,following:v.following-1,follows_me:false});refreshSocial()}catch(x){fail(x)}}}
  const invite=async(room:string,name:string)=>{setInv(false);try{await api('POST',`/users/${v.username}/invite`,{room_id:room});flash(`${t('invsent')} · ${name}`)}catch(x){fail(x)}}
  const items:[string,string][]=friend?[['inv',t('invr')],['rmf',t('rmf')],['blk',t('blkb')]]:[['rmf',t('rmf')],['blk',t('blkb')]]
  const count=(k:'followers'|'following')=>{const lab=t(k==='followers'?'fol':'fng')
    return v.can_see?<button type="button" className="fc" aria-haspopup="dialog" onClick={()=>setMdl(k)}><b>{v[k]}</b><span>{lab}</span></button>
      :<span className="fc nc" title={t('p_lt')}><b>{v[k]}</b><span>{lab}</span>{LOCK}</span>}
  return <div>
    <header className="pfh pro"><span className="av xl" style={{'--c':v.avatar_color} as CSSProperties} aria-hidden="true">{(v.display_name||v.username)[0].toUpperCase()}</span>
      <div className="pfi"><div className="pnr"><h2>{v.display_name}</h2><div className="pfa oth2"><div className="fbr">
        <button type="button" className="pill pr" data-fu disabled={busy} onClick={follow}>{v.rel==='accepted'?t('p_unf'):v.rel==='pending'?t('p_rd'):t(v.is_public?'p_fw':'p_rq')}</button>
        {v.follows_me?<Select aria={t('more')} label={t('more')} value="" items={items} onChange={menu}/>:<button type="button" className="pill" onClick={block}>{t('blkb')}</button>}</div></div></div>
        <div className="pun"><span className="mut">@{v.username}</span><div className="fcs">{count('followers')}{count('following')}</div></div>
        {v.bio&&<p className="bio">{v.bio}</p>}</div></header>
    {!v.can_see?<section className="card" style={{textAlign:'center'}}><svg viewBox="0 0 24 24" aria-hidden="true" style={{width:34,height:34,fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round'}}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><h2>{t('p_lt')}</h2><p className="mut">{t('p_lock')}</p></section>
      :hist&&<ProfileBody own={false} H={hist} counted={{}} live={{}} t0={v.created_at} rooms={[]}/>}
    {mdl&&<FollowModal kind={mdl} username={v.username} own={false} pub={!!v.is_public} onClose={()=>setMdl(null)}/>}
    {inv&&<Modal title={t('invr')} onClose={()=>setInv(false)}><p className="mt">{t('pick')}</p>
      {can===null?null:(()=>{const rs=rooms.filter(r=>can.includes(r.id));return rs.length?<div className="nl">{rs.map(r=><button key={r.id} type="button" className="nrow" onClick={()=>invite(r.id,r.name)}><span>{r.name}</span></button>)}</div>:<p className="hint">{t(rooms.length?'nor2':'nor')}</p>})()}</Modal>}
    {msg&&<div className="toast" role="status">{msg}</div>}</div>
}

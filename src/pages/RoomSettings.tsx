import {Fragment,useEffect,useRef,useState} from 'react'
import type {MouseEvent,ReactNode} from 'react'
import {useApp} from '../ctx'
import {useStore} from '../store'
import {api,daysToMask} from '../api'
import {perOk} from '../data'
import type {Habit} from '../data'
import {Orb,Tgl,X,col,useInit,useNames} from '../components/bits'
import {HabitRow} from '../components/HabitRow'
import {Confirm,TrashBtn} from '../components/Trash'
import type {Person} from '../components/PeopleSelect'
import {blank} from './NewRoom'
const ARCH=<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="4.5" rx="1"/><path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5"/><path d="M10 12.5h4"/></svg>
const Lock=({on,flash,children}:{on:boolean;flash:()=>void;children:ReactNode})=>
  <div onClickCapture={(e:MouseEvent)=>{if(on){e.stopPropagation();e.preventDefault();flash()}}}>{children}</div>
const payload=(h:Habit)=>({title:h.name.trim(),category:h.cat<0?null:h.cat,days:h.once||h.per?127:daysToMask(h.days),once:!!h.once,per:h.per??null,target:h.per?+h.n!:null,assigned_to:h.assign&&h.assign.length?h.assign:null})
const unassigned=(h:Habit)=>!!h.assign&&h.assign.length===0 // an "Assign task" row where nobody is picked yet: not saved until someone is
/** A habit row keeps its own draft while typing and saves when you leave the box or change a dropdown. */
function Row({h,onCommit,after,people,onDelete,delMsg}:{h:Habit;onCommit:(h:Habit)=>void;after:ReactNode;people?:Person[];onDelete?:()=>unknown;delMsg?:string}){
  const [d,setD]=useState(h),[ask,setAsk]=useState(false)
  // the delete question opens under the row, so the buttons next to the dropdowns never move
  return <div className="row"><div className="stack"><HabitRow h={d} onChange={setD} onCommit={onCommit} people={people} actions={<>{after}{onDelete&&<TrashBtn onClick={()=>setAsk(true)}/>}</>}/>
    {ask&&onDelete&&<Confirm msg={delMsg} onYes={async()=>{await onDelete();setAsk(false)}} onNo={()=>setAsk(false)}/>}</div></div>
}
/** an archived habit: Unarchive / delete, with the delete question under the row */
function ArchRow({h,onUnarch,onDelete}:{h:Habit;onUnarch:()=>unknown;onDelete:()=>unknown}){
  const {t}=useApp(),[ask,setAsk]=useState(false)
  return <div className="row"><span className="hn ahn">{h.name}{h.once&&<span className="tag">{t('once')}</span>}</span>
    <span className="acts"><button type="button" className="pill" onClick={onUnarch}>{t('unarch')}</button><TrashBtn onClick={()=>setAsk(true)}/></span>
    {ask&&<Confirm msg={t('delh')} onYes={async()=>{await onDelete();setAsk(false)}} onNo={()=>setAsk(false)}/>}</div>
}
/** Same layout as the prototype: two independent columns (left: General, My settings, Danger zone; right: Members, Invite code, Habits).
 *  On a phone they stack in this order: General, Members, Invite code, Habits, My settings, Danger zone. */
export function RoomSettings({id}:{id:string}){
  const {t}=useApp(),{rooms,profile,setProfile,editRoom,addHabit,editHabit,decide,leaveRoom,deleteRoom,renewInvite,removeMember,transferAdmin,unarchiveHabit,deleteHabit}=useStore(),r=rooms.find(x=>x.id===id),names=useNames(r),ini=useInit(r)
  const [name,setName]=useState(r?.name??''),[icon,setIcon]=useState(r?.icon??0),[c1,setC1]=useState(r?.iconColors?.[0]??profile.color),[c2,setC2]=useState(r?.iconColors?.[1]??'#78A98A')
  const [drafts,setDrafts]=useState<Habit[]>([]),[dz,setDz]=useState(''),[toast,setToast]=useState(''),[xf,setXf]=useState(''),tm=useRef(0),saving=useRef(new Set<string>()) // drafts being saved: the row stays on screen until the server has it, and is never saved twice
  const [inv,setInv]=useState<{code:string;token:string}|null>(null),[copied,setCopied]=useState('')
  const [saved,setSaved]=useState(false);useEffect(()=>setSaved(false),[name,icon,c1,c2]) // the button says Saved until the next change
  useEffect(()=>{api<{code:string;token:string}>('GET',`/rooms/${id}/invite`).then(setInv).catch(()=>{})},[id])
  if(!r)return <p className="mut">{t('nf')}</p>
  const locked=r.mode==='managed'&&r.myRole!=='admin',canXfer=r.mode==='managed'&&r.myRole==='admin'&&!r.adminTransferred&&r.memberIds.length>1,flash=(msg=t('onlyadm'))=>{setToast(msg);clearTimeout(tm.current);tm.current=window.setTimeout(()=>setToast(''),2200)}
  const errMsg=(e:unknown)=>{const k='err_'+(e as {code?:string}).code;return t(k)!==k?t(k):t('err_error')}
  // managed rooms with several non-admin members: each habit can be for everyone (default) or only for some of them
  const people:Person[]=r.memberIds.map((id,p)=>({id,name:names[p]})).filter((_,p)=>!r.isAdmin[p]),assignable=r.mode==='managed'&&people.length>1
  const copy=(k:string,v:string)=>{navigator.clipboard?.writeText(v);setCopied(k);setTimeout(()=>setCopied(''),1500)}
  const commitOld=(orig:Habit)=>(h:Habit)=>{if(h.name.trim()&&!unassigned(h)&&perOk(h)&&JSON.stringify(payload(h))!==JSON.stringify(payload(orig)))editHabit(orig.id,payload(h))}
  const commitNew=async(h:Habit)=>{if(!h.name.trim()||unassigned(h)||!perOk(h)||saving.current.has(h.id))return;saving.current.add(h.id)
    try{await addHabit(r.id,payload(h));setDrafts(d=>d.filter(x=>x.id!==h.id))}catch(e){flash(errMsg(e))}finally{saving.current.delete(h.id)}}
  const danger=(k:string,l:string,fn:()=>Promise<void>)=>dz===k?<div className="row"><span>{t('sure')}</span><span className="acts"><button type="button" className="pill dg" onClick={async()=>{try{await fn();location.hash='rooms'}catch(e){setDz('');flash(errMsg(e))}}}>{t('yes')}</button><button type="button" className="pill" onClick={()=>setDz('')}>{t('no')}</button></span></div>
    :<button type="button" className="pill dg" onClick={()=>setDz(k)}>{l}</button>
  return <div className="form wide"><div><h2 className="ft">{t('roomset')}</h2><p className="hint">{r.name} · {t(r.mode)}</p></div>
    <div className="rsg"><div className="rcol">
      <section className="card stack o1"><h2>{t('gen')}</h2><Lock on={locked} flash={flash}><div className="stack">
        <div><label className="lb" htmlFor="gn">{t('rn')}</label><div style={{position:'relative'}}>
          <input id="gn" className="in fi" style={{paddingRight:110}} value={name} readOnly={locked} onChange={e=>setName(e.target.value)}/>
          <span className="tag" style={{position:'absolute',right:12,top:'50%',transform:'translateY(-50%)'}}>{t(r.mode)}</span></div></div>
        <div className="rsrow"><div><div className="lb">{t('ri')}</div><div className="opts">{[0,1,2].map(i=><button key={i} type="button" className="opt" aria-pressed={icon===i} onClick={()=>setIcon(i)}><Orb i={i} colors={[c1,c2]}/></button>)}</div></div>
          <div className="rsr2"><div><div className="lb">{t('icol')}</div><div className="icp"><input type="color" value={c1} aria-label={`${t('icol')} 1`} onChange={e=>setC1(e.target.value)}/><input type="color" value={c2} aria-label={`${t('icol')} 2`} onChange={e=>setC2(e.target.value)}/></div></div>
            <button type="button" className="pill pr" disabled={saved} onClick={async()=>{try{await editRoom(r.id,{name:name.trim()||r.name,icon,icon_colors:[c1,c2]});setSaved(true)}catch(e){flash(errMsg(e))}}}>{saved?'✓ '+t('saved'):t('save')}</button></div></div></div></Lock></section>
      <section className="card stack o5"><h2>{t('mys')}</h2><div className="row nb2"><span>{t('cnt')}</span>
        <Tgl on={profile.counted[r.id]!==false} label={t('cnt')} onChange={v=>setProfile({counted:{...profile.counted,[r.id]:v}})}/></div></section>
      <section className="card stack o6"><h2>{t('dz')}</h2><div className="dzw">{danger('leave',t('leave'),()=>leaveRoom(r.id))}{!locked&&danger('del',t('del'),()=>deleteRoom(r.id))}</div></section></div>
    <div className="rcol">
      <section className="card stack o2"><h2>{t('mem')}</h2>{names.map((n,p)=><Fragment key={p}><div className="row"><span className="who"><span className="av" style={col(r,p)}>{ini[p]}</span>{n}</span><span className="acts"><span className="tag">{t(r.isAdmin[p]?'adm':'memb')}</span>
          {p>0&&canXfer&&!r.isAdmin[p]&&<button type="button" className="tag" onClick={()=>setXf(xf===r.memberIds[p]?'':r.memberIds[p])}>{t('xfer')}</button>}
          {p>0&&!locked&&!r.isAdmin[p]&&<button type="button" className="tag dg" onClick={()=>removeMember(r.id,r.memberIds[p])}>{t('rem')}</button>}</span></div>
        {xf===r.memberIds[p]&&<div className="row"><span>{t('sure')}</span><span className="acts"><button type="button" className="pill sm pr" onClick={async()=>{setXf('');try{await transferAdmin(r.id,r.memberIds[p])}catch(e){flash(errMsg(e))}}}>{t('yes')}</button><button type="button" className="pill sm" onClick={()=>setXf('')}>{t('no')}</button></span></div>}</Fragment>)}
        {canXfer&&<p className="hint">{t('xfer_h')}</p>}
        {r.pending.length>0&&<><div className="lb">{t('req')}</div>{r.pending.map(p=><div key={p.id} className="row"><span>{p.name}</span><span className="acts">
          <button type="button" className="pill sm pr" onClick={()=>decide(r.id,p.id,'approve')}>{t('appr')}</button><button type="button" className="pill sm" onClick={()=>decide(r.id,p.id,'reject')}>{t('rej')}</button></span></div>)}</>}</section>
      <section className="card o3" style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:16,flexWrap:'wrap'}}><div style={{display:'flex',flexDirection:'column',alignItems:'flex-start',gap:12}}><h2>{t('inv')}</h2>{inv&&<button type="button" className="pill" onClick={()=>copy('l',`${location.origin}/#join/${inv.token}`)}>{copied==='l'?t('copied'):t('invl')}</button>}</div>
        {inv&&<div style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:12}}><div className="code">{inv.code}</div>
          <div className="acts"><button type="button" className="pill" onClick={()=>copy('c',inv.code)}>{copied==='c'?t('copied'):t('copy')}</button><button type="button" className="pill" onClick={async()=>{if(locked){flash();return}setInv(await renewInvite(r.id))}}>{t('renew')}</button></div></div>}</section>
      <section className="card stack o4"><h2>{t('hab')}</h2><Lock on={locked} flash={flash}><div className="hgrid">
        {r.habits.map(h=><Row key={h.origin??h.id} h={h} people={assignable?people:undefined} onCommit={commitOld(h)} delMsg={t('delh')} onDelete={()=>deleteHabit(h.id).catch(e=>flash(errMsg(e)))} after={<button type="button" className="ib" aria-label={t('arch')} title={t('arch')} onClick={()=>editHabit(h.id,{archived:true})}>{ARCH}</button>}/>)}
        {drafts.map(h=><Row key={h.id} h={h} people={assignable?people:undefined} onCommit={commitNew} after={<button type="button" className="ib" aria-label={t('rm')} onClick={()=>setDrafts(d=>d.filter(x=>x.id!==h.id))}><X/></button>}/>)}
        <div className="add"><button type="button" className="pill" onClick={()=>setDrafts(d=>[...d,blank()])}>+ {t('addh')}</button>{assignable&&!locked&&<button type="button" className="pill" onClick={()=>setDrafts(d=>[...d,{...blank(),assign:[]}])}>+ {t('asg')}</button>}</div></div></Lock></section>
      <section className="card stack o4 o4b"><h2>{t('arch_h')}</h2><Lock on={locked} flash={flash}>{r.archivedHabits.length?<div className="hgrid">
        {r.archivedHabits.map(h=><ArchRow key={h.origin??h.id} h={h} onUnarch={()=>unarchiveHabit(h.id).catch(e=>flash(errMsg(e)))} onDelete={()=>deleteHabit(h.id).catch(e=>flash(errMsg(e)))}/>)}</div>
        :<p className="hint">{t('arch_none')}</p>}</Lock></section></div></div>
    {toast&&<div className="toast" role="status">{toast}</div>}</div>
}

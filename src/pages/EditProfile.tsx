import {useEffect,useState} from 'react'
import {useApp} from '../ctx'
import {useStore} from '../store'
import {api} from '../api'
import type {UserLite} from '../api'
import {Modal,UserRow} from '../components/UserList'
import {Seg} from '../components/Seg'
import {Tgl} from '../components/bits'
import {summary} from '../stats'
import {checkinsCsv,download,profileCsv} from '../exportCsv'
/** Same layout as the prototype: Account, Friends, Blocked users on the left; Privacy, Archived rooms, Data and security on the right. Changes apply immediately. */
export function EditProfile(){
  const {t,lang,cats}=useApp(),{perr,saved,flushProfile,profile:p,setProfile,rooms,hist,ticks,me,deleteArchived,changePassword,deleteAccount}=useStore(),[sure,setSure]=useState(''),[pw,setPw]=useState<{c:string;n:string;r:string}|null>(null),[pwMsg,setPwMsg]=useState(''),[pwBad,setPwBad]=useState(false),[delSure,setDelSure]=useState(false),[friends,setFriends]=useState<UserLite[]>([]),[blocked,setBlocked]=useState<UserLite[]|null>(null)
  useEffect(()=>{api<UserLite[]>('GET','/friends').then(setFriends).catch(()=>{})},[])
  const showBlocked=()=>api<UserLite[]>('GET','/blocks').then(setBlocked).catch(()=>setBlocked([]))
  const unblock=async(u:UserLite)=>{await api('POST',`/users/${u.username}/unblock`).catch(()=>{});setBlocked(a=>a&&a.filter(x=>x.username!==u.username))}
  const arch=hist.rooms.filter(r=>r.left).sort((a,b)=>(b.left||'').localeCompare(a.left||''))
  const fmt=(s:string)=>{const d=new Date(s+'T00:00:00');return d.toLocaleDateString(lang,{day:'numeric',month:'short',...(d.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})})}
  const rate=(id:string)=>{const S=summary(hist,Object.fromEntries(hist.rooms.map(r=>[r.id,r.id===id])),ticks);return S.total?Math.round(S.done/S.total*100):0}
  const exportAll=()=>{download('checkins.csv',checkinsCsv(hist,ticks,cats));if(me)setTimeout(()=>download('profile.csv',profileCsv(me)),400)}
  const savePw=async()=>{if(!pw)return;if(pw.n!==pw.r){setPwBad(true);setPwMsg(t('pw_mis'));return}
    try{await changePassword(pw.c,pw.n);setPwBad(false);setPwMsg(t('pw_ok'));setPw(null)}catch(x){const k='err_'+(x as {code?:string}).code;setPwBad(true);setPwMsg(t(k)!==k?t(k):t('err_error'))}}
  const pwf=(id:string,label:string,k:'c'|'n'|'r',ac:string)=>pw&&<div key={id}><label className="lb" htmlFor={id}>{label}</label><input id={id} type="password" autoComplete={ac} className="in fi" value={pw[k]} onChange={ev=>setPw({...pw,[k]:ev.target.value})}/></div>
  return <div className="form wide pse"><h2 className="ft">{t('edit')}</h2><div className="psg">
    <div className="pcol">
      <section className="card stack"><h2>{t('acct')}</h2>
        <div className="avr"><span className="av xl" aria-hidden="true">{(p.name||'?')[0]}</span>
          <div style={{textAlign:'right'}}><label className="lb" htmlFor="pc">{t('ucol')}</label><input id="pc" type="color" value={p.color} aria-label={t('ucol')} style={{width:72,height:44,border:0,background:'none',padding:0}} onChange={e=>setProfile({color:e.target.value})}/></div></div>
        <div><label className="lb" htmlFor="pn">{t('dn')}</label><input id="pn" className="in fi" maxLength={40} value={p.name} onChange={e=>setProfile({name:e.target.value})}/></div>
        <div><label className="lb" htmlFor="pu">{t('un')}</label><input id="pu" className="in fi" maxLength={20} autoComplete="off" autoCapitalize="off" spellCheck={false} value={p.username} onChange={e=>setProfile({username:e.target.value.replace(/[^a-zA-Z0-9._]/g,'')})}/>{perr?<p className="err" role="alert" style={{marginTop:6}}>{t('err_'+perr)}</p>:<p className="hint">{t('unh')}</p>}</div>
        <div><label className="lb" htmlFor="pb">{t('bio')}</label><textarea id="pb" className="in fi" maxLength={150} value={p.bio} onChange={e=>setProfile({bio:e.target.value})}/></div>
        <div className="acts"><button type="button" className="pill pr" onClick={flushProfile}>{t('save')}</button>{saved&&!perr&&<span className="hint" role="status">✓ {t('saved')}</span>}</div></section>
      <section className="card stack"><h2>{t('frnd')}</h2>{friends.length?<div className="sl">{friends.map(u=><UserRow key={u.username} u={u}/>)}</div>:<p className="hint">{t('frnd0')}</p>}</section>
      <section className="card"><div className="rt" style={{marginBottom:0}}><h2>{t('blk')}</h2><button type="button" className="pill" onClick={showBlocked}>{t('see')}</button></div></section></div>
    <div className="pcol">
      <section className="card stack"><h2>{t('priv')}</h2>
        <div className="row"><span>{t('vis')}</span><Seg items={[['private',t('prv')],['public',t('pub')]]} value={p.visibility} onPick={v=>setProfile({visibility:v})}/></div>
        {p.visibility==='private'&&<p className="hint">{t('pvtd')}</p>}
        <div><div className="lb">{t('rcp')}</div><div className="sl" style={{maxHeight:129}}>{rooms.map(r=><div key={r.id} className="row"><span>{r.name}</span>
          <Tgl on={p.counted[r.id]!==false} label={r.name} onChange={v=>setProfile({counted:{...p.counted,[r.id]:v}})}/></div>)}</div></div></section>
      <section className="card stack"><h2>{t('arcr')}</h2><p className="hint">{t('arcd')}</p>
        {arch.length?<div className="sl arl">{arch.map(r=><div key={r.id} className="row arr"><div className="stack"><b>{r.name}</b><span className="hint">{fmt(r.joined)} – {fmt(r.left!)} · {rate(r.id)}% {t('p_dn')}</span></div>
          {sure===r.id?<span className="acts"><span className="hint">{t('sure')}</span><button type="button" className="pill dg" onClick={async()=>{await deleteArchived(r.id);setSure('')}}>{t('yes')}</button><button type="button" className="pill" onClick={()=>setSure('')}>{t('no')}</button></span>
            :<span className="acts"><button type="button" className="pill" onClick={()=>download(`${r.name.replace(/[^\w-]+/g,'_')}-checkins.csv`,checkinsCsv(hist,ticks,cats,[r.id]))}>{t('exp')}</button><button type="button" className="pill dg" onClick={()=>setSure(r.id)}>{t('delx')}</button></span>}</div>)}</div>
          :<p className="hint">{t('arcn')}</p>}{arch.length>0&&<p className="hint">{t('arcw')}</p>}</section>
      <section className="card stack"><h2>{t('dat')}</h2>
        {pw&&<div className="stack">{pwf('pw1',t('pw_cur'),'c','current-password')}{pwf('pw2',t('pw_new'),'n','new-password')}{pwf('pw3',t('pw_new2'),'r','new-password')}
          <div className="acts"><button type="button" className="pill pr" onClick={savePw}>{t('save')}</button><button type="button" className="pill" onClick={()=>{setPw(null);setPwMsg('')}}>{t('no')}</button></div></div>}
        {pwMsg&&<p className={pwBad?'err':'hint'}>{pwMsg}</p>}
        {delSure?<div className="row"><span>{t('sure')}</span><span className="acts"><button type="button" className="pill dg" onClick={deleteAccount}>{t('yes')}</button><button type="button" className="pill" onClick={()=>setDelSure(false)}>{t('no')}</button></span></div>
          :<div className="acts" style={{flexWrap:'wrap'}}><button type="button" className="pill" onClick={()=>{setPw({c:'',n:'',r:''});setPwMsg('')}}>{t('chpw')}</button><button type="button" className="pill" onClick={exportAll}>{t('expd')}</button><button type="button" className="pill dg" onClick={()=>setDelSure(true)}>{t('dela')}</button></div>}</section></div></div>
    {blocked&&<Modal title={t('blk')} onClose={()=>setBlocked(null)}>{blocked.length?<div className="sl bls">{blocked.map(u=><UserRow key={u.username} u={u} right={<button type="button" className="pill sm" onClick={()=>unblock(u)}>{t('unb')}</button>}/>)}</div>:<p className="hint" style={{textAlign:'center'}}>{t('noblk')}</p>}</Modal>}</div>
}

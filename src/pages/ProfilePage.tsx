import {useEffect,useState} from 'react'
import type {ReactNode} from 'react'
import {useApp} from '../ctx'
import {CUR,TODAY,dim,wday,ym} from '../data'
import {api} from '../api'
import type {UserLite} from '../api'
import {dayItems,myDay,summary} from '../stats'
import type {Hist} from '../stats'
import {useStore} from '../store'
import {Orb} from '../components/bits'
import {Carousel} from '../components/Carousel'
import {FollowModal,UserRow} from '../components/UserList'
import type {Room} from '../data'
import {Select} from '../components/Select'
import {Seg} from '../components/Seg'
const pct=(r:number)=>Math.round(r*100)
const Ico=({children}:{children:ReactNode})=><svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>
const FLAME=<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z"/>
const TGT=<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></>
const CAL=<><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></>
const TICK=<><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>
type Live=Record<string,boolean>
/** Journey, Completion and the four stat cards. `own` = my profile (all views, rooms carousel, perfect days, highlights); someone else = heatmap only, stats in the right column. */
export function ProfileBody({own,H,counted,live,t0,rooms}:{own:boolean;H:Hist;counted:Record<string,boolean>;live:Live;t0:number;rooms:Room[]}){
  const {t,lang,days:wd,cats}=useApp()
  const rs=rooms.filter(r=>counted[r.id]!==false),S=summary(H,counted,live)
  const [view,setView]=useState<'map'|'table'>('map'),[mk,setMk]=useState(CUR),[sel,setSel]=useState(TODAY.d)
  const last=mk===CUR?TODAY.d:dim(mk),day=(d:number)=>myDay(H,counted,live,mk,d)
  const ml=(k:number,style:'long'|'short')=>new Intl.DateTimeFormat(lang,{month:style}).format(new Date(ym(k)[0],ym(k)[1],1))
  const ld=Array.from({length:last},(_,i)=>i+1).filter(d=>day(d).total>0),sd=ld.includes(sel)?sel:ld[ld.length-1]??1
  const since=Math.floor((Date.now()-t0)/864e5)+1 // "with us": days since signing up (the first day counts as 1)
  const perfM=ld.filter(d=>day(d).done===day(d).total).length
  const dn=(d:number)=>`${wd[wday(mk,d)]} ${d} ${ml(mk,'short')}`
  const lv=(r:number)=>r===0?0:r<.5?1:r<1?2:3
  const [Y,Mo]=ym(mk),pick=(y:number,m:number)=>{const k=Math.min(Math.max(y*12+m,S.f),CUR);setMk(k);setSel(k===CUR?TODAY.d:dim(k))}
  const picker=CUR>S.f&&<span className="msp">
    <Select aria={t('month')} label={ml(mk,'long')} value={Mo} items={Array.from({length:12},(_,m)=>[m,ml(Y*12+m,'long'),Y*12+m<S.f||Y*12+m>CUR] as [number,string,boolean])} onChange={m=>pick(Y,m)}/>
    <Select aria={t('year')} label={String(Y)} value={Y} items={Array.from({length:TODAY.y-ym(S.f)[0]+1},(_,i)=>[TODAY.y-i,String(TODAY.y-i)] as [number,string])} onChange={y=>pick(y,Mo)}/></span>
  const cnt=H.rooms.filter(r=>counted[r.id]!==false).map(r=>r.id)
  const cols=[...new Set(H.habits.filter(h=>cnt.includes(h.room_id)).map(h=>h.origin_id))].map(o=>{const vs=H.habits.filter(h=>h.origin_id===o).sort((a,b)=>a.valid_from.localeCompare(b.valid_from)),v=vs[vs.length-1];return {o,title:v.title,room:H.rooms.find(r=>r.id===v.room_id)?.name??''}})
  const mths=Array.from({length:4},(_,i)=>CUR-i).filter(k=>k>=S.f)
  const stat=(icon:ReactNode,n:string,l:string,tip:string,sub?:string)=><div key={l} className="stat" tabIndex={0} title={tip} aria-label={`${l}: ${n}. ${tip}`}><Ico>{icon}</Ico><div className="n">{n}</div><div className="l">{l}</div>{sub&&<div className="hint">{sub}</div>}</div>
  const items=rs.map(r=>({id:r.id,orb:<Orb i={r.icon} colors={r.iconColors}/>,name:r.name,sub:t(r.mode)}))
  const cs=Object.entries(S.cats).sort((a,b)=>b[1][0]/b[1][1]-a[1][0]/a[1][1])
  const jcard=<section className="card"><div className="rt hh"><h2>{t(own?'jour':'jour_o')}</h2>{picker}</div>
    {own&&<div className="ctl"><Seg items={[['map',t('hm')],['table',t('tb')]]} value={view} onPick={setView}/></div>}
    {view==='map'||!own?<><div className="hm">{wd.map(x=><span key={x} className="dh">{x[0]}</span>)}{Array.from({length:wday(mk,1)},(_,i)=><span key={'b'+i}/>)}
      {Array.from({length:dim(mk)},(_,i)=>{const d=i+1,x=d<=last?day(d):{done:0,total:0}
        return !x.total?<span key={d} className="cell fut">{d}</span>:<button key={d} type="button" className={`cell l${lv(x.done/x.total)}${d===sd?' sel':''}`} onClick={()=>setSel(d)} aria-label={`${dn(d)}, ${pct(x.done/x.total)}%`}>{d}</button>})}</div>
      <div className="leg"><span><i className="cell l0"/>{t('none')}</span><span><i className="cell l1"/>{t('some')}</span><span><i className="cell l3"/>{t('done')}</span></div>
      {ld.length>0&&<div className="det"><b>{dn(sd)}</b>{own&&H.rooms.filter(r=>counted[r.id]!==false).map(r=>{const it=dayItems(H,counted,live,mk,sd).filter(x=>x.h.room_id===r.id);return it.length?<span key={r.id}>{r.name} {it.filter(x=>x.ok).length}/{it.length}</span>:null})}</div>}</>
    :!cols.length||!ld.length?<p className="hint emp">{t('nodata')}</p>
    :<div className="tw"><table><thead><tr><th>{t('date')}</th>{cols.map(c=><th key={c.o} title={c.room}>{c.title}</th>)}</tr></thead>
      <tbody>{[...ld].reverse().map(d=>{const it=dayItems(H,counted,live,mk,d);return <tr key={d}><td>{dn(d)}</td>{cols.map(c=>{const x=it.find(y=>y.h.origin_id===c.o)
        return <td key={c.o}>{!x?<span className="no">–</span>:x.ok?<span className="ok">✓</span>:<span className="no">✕</span>}</td>})}</tr>})}</tbody></table></div>}</section>
  // someone else's profile: like the prototype, the card sits in a wrapper (#hc) so the page grid can place and stretch it; the calendar must not be a direct grid item
  const journey=own?jcard:<div id="hc" className="nodet">{jcard}</div>
  const completion=<section className="card cv"><h2>{t('compl')}</h2><div className="cvr"><div className="cvl">
    <svg className="ring" viewBox="0 0 100 100" role="img" aria-label={`${pct(S.rate)}%`}><circle cx="50" cy="50" r="42" className="rb"/><circle cx="50" cy="50" r="42" className="rf" style={{strokeDasharray:`${pct(S.rate)*2.639} 264`}}/><text x="50" y="57" textAnchor="middle">{pct(S.rate)}%</text></svg>
    <div className="cm"><div><b className="n2">{S.done}</b><span>{t('p_dn')}</span></div><div><b className="n2">{S.total-S.done}</b><span>{t('p_ms')}</span></div></div></div>
    <div className="cvm"><div className="lb">{t('mbm')}</div>{mths.map(k=>{const [a,b]=S.months[k]||[0,0],v=b?Math.round(a/b*100):0;return <div key={k} className="mrow"><span>{ml(k,'long')}</span><div className="bar"><i style={{width:v+'%'}}/></div><b>{v}%</b></div>})}</div></div></section>
  const stats=<div className="stats">{stat(FLAME,`${S.cur}`,t('streak'),t('tip_streak'),`${t('longest')}: ${S.longest} ${t('dayw2')}`)}{stat(CAL,`${since}`,t('wus'),t('tip_wus'))}{stat(TGT,pct(S.rate)+'%',t('cr'),t('tip_cr'))}{stat(TICK,`${S.done}`,t('hc'),t('tip_hc'))}</div>
  if(!own)return <div className="split oth pf2"><div className="pcol"><div className="pl one"><div className="pcol">{journey}{completion}</div></div></div><div className="pcol st">{stats}</div></div>
  return <><div className="split pf2"><div className="pcol"><div className="pl one"><div className="pcol">{journey}{completion}</div></div></div>
    <div className="pcol">
      {rs.length?<Carousel items={items} label={t('p_rooms')} prev={t('p_prev')} next={t('p_next')} open={t('open')}/>
        :<section className="card car"><div className="lb" style={{textAlign:'center'}}>{t('p_rooms')}</div><p className="hint">{t('p_nr')}</p></section>}
      <div className="card g"><h2>{t('perf')}</h2><div className="big">{perfM}</div><p className="cap">{t('perfm')} · {ml(mk,'long')}</p></div>
      <section className={'card'+(cs.length?'':' cem')}><h2>{t('hh')}</h2>{cs.length?cs.map(([c,[a,b]])=><div key={c} className="hl"><div><span>{cats[+c]}</span><b>{pct(a/b)}%</b></div><div className="bar"><i style={{width:pct(a/b)+'%'}}/></div></div>):<p className="hint emp">{t('nodata')}</p>}</section></div></div>
    {stats}</>
}
type Hit=UserLite&{is_public:number;st:'none'|'pending'|'accepted'}
/** Own profile: header (followers / following open a list, username search with Follow / Request), then the body. */
export function ProfilePage(){
  const {t}=useApp(),{rooms,ticks,profile:p,hist,me,social,refreshSocial}=useStore()
  const [q,setQ]=useState(''),[res,setRes]=useState<Hit[]|null>(null),[mdl,setMdl]=useState<'followers'|'following'|null>(null)
  useEffect(()=>{ // search: wait ~300 ms after typing, only from 2 characters on, prefix match, no leading @ needed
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
  return <div>
    <header className="pfh pro"><span className="av xl" aria-hidden="true">{p.name[0]}</span>
      <div className="pfi"><div className="pnr"><h2>{p.name}</h2><div className="pfa">
        <div className="srw"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
          <input className="sri" type="search" placeholder={t('srch')} aria-label={t('srch')} value={q} onChange={e=>setQ(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false}/>
          {res&&<div className="fres">{res.length?res.map(u=><UserRow key={u.username} u={u} right={btn(u)}/>):<p className="hint">{t('p_no')}</p>}</div>}</div>
        <a className="pill pr" href="#profile/edit">{t('edit')}</a></div></div>
        <div className="pun"><span className="mut">@{p.username}</span><div className="fcs">
          <button type="button" className="fc" aria-haspopup="dialog" onClick={()=>setMdl('followers')}><b>{social.followers}</b><span>{t('fol')}</span></button>
          <button type="button" className="fc" aria-haspopup="dialog" onClick={()=>setMdl('following')}><b>{social.following}</b><span>{t('fng')}</span></button></div></div>
        {p.bio&&<p className="bio">{p.bio}</p>}</div></header>
    <ProfileBody own H={hist} counted={p.counted} live={ticks} t0={me?.created_at??Date.now()} rooms={rooms}/>
    {mdl&&<FollowModal kind={mdl} username={p.username} own pub={p.visibility==='public'} onClose={()=>setMdl(null)}/>}</div>
}

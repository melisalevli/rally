import {useState} from 'react'
import {home,useApp} from '../ctx'
import {TODAY,perOk} from '../data'
import type {Habit,Mode} from '../data'
import {useStore} from '../store'
import {daysToMask} from '../api'
import {Orb,X} from '../components/bits'
import {HabitRow} from '../components/HabitRow'
let n=0
export const blank=():Habit=>({id:'n'+n++,name:'',short:'',cat:-1,days:[]}) // nothing selected by default (an empty choice counts as every day)
export function NewRoom(){
  const {t}=useApp(),{addRoom}=useStore(),[s,setS]=useState(0),[name,setName]=useState(''),[orb,setOrb]=useState(0),[mode,setMode]=useState<Mode>('mutual'),[admin,setAdmin]=useState(0),[hs,setHs]=useState<Habit[]>([blank()])
  // "My friend" as admin: the creator holds the admin role until the friend joins (admin stays 0 for now)
  const create=async(list=hs)=>{if(!name.trim()){setS(0);return}if(list.some(h=>h.name.trim()&&!perOk(h)))return // "X a week" needs its number
    await addRoom({name:name.trim(),icon:orb,mode,habits:list.filter(h=>h.name.trim()).map(h=>({title:h.name.trim(),category:h.cat<0?null:h.cat,days:h.once||h.per?127:daysToMask(h.days),once:!!h.once,per:h.per??null,target:h.per?+h.n!:null}))});location.hash=home()}
  const step=[
    <>{<div><label className="lb" htmlFor="rn">{t('rn')} *</label><input id="rn" className="in fi" required aria-required="true" maxLength={40} placeholder={t('rnp')} value={name} onChange={e=>setName(e.target.value)}/></div>}
      <div><div className="lb">{t('ri')}</div><div className="opts">{[0,1,2].map(i=><button key={i} type="button" className="opt" aria-pressed={orb===i} onClick={()=>setOrb(i)}><Orb i={i}/></button>)}</div></div>
      <p className="hint">{t('tzd')}</p></>,
    <><div className="mcs">{(['mutual','managed'] as Mode[]).map(m=><button key={m} type="button" className="mc" aria-pressed={mode===m} onClick={()=>setMode(m)}><h2>{t(m)}</h2><p>{t(m==='mutual'?'mut_d':'man_d')}</p></button>)}</div>
      {mode==='managed'&&<div><div className="lb">{t('adq')}</div><div className="seg" role="group">{[[0,t('me')],[1,t('fr')]].map(([v,l])=><button key={v} type="button" aria-pressed={admin===v} onClick={()=>setAdmin(+v)}>{l}</button>)}</div>{admin===1&&<p className="hint">{t('adh')}</p>}</div>}
      <p className="hint">{t('lock')}</p></>,
    <>{hs.map((h,i)=><div key={h.id} className="hrow"><HabitRow h={h} onChange={x=>setHs(a=>a.map((y,j)=>j===i?x:y))}/>
      <button type="button" className="ib" aria-label={t('rm')} onClick={()=>setHs(a=>a.filter((_,j)=>j!==i))}><X/></button></div>)}
      <div><button type="button" className="pill" onClick={()=>setHs(a=>[...a,blank()])}>+ {t('addh')}</button></div></>]
  return <div className="form"><h2 className="ft">{t('start')}</h2>
    <div className="steps">{[0,1,2].map(i=><span key={i} className={i<=s?'on':''}/>)}</div><p className="hint">{t('step')} {s+1}/3 · {t('stp'+s)}</p>
    <section className="card stack">{step[s]}</section>
    <div className="tools sp">{s?<button type="button" className="pill" onClick={()=>setS(s-1)}>{t('back')}</button>:<span/>}
      <span className="acts">{s<2?<button type="button" className="pill pr" disabled={s===0&&!name.trim()} onClick={()=>setS(s+1)}>{t('next')}</button>
        :<><button type="button" className="pill" onClick={()=>create([])}>{t('skip')}</button><button type="button" className="pill pr" disabled={hs.some(h=>h.name.trim()&&!perOk(h))} onClick={()=>create()}>{t('create')}</button></>}</span></div></div>
}

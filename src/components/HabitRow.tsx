import {useRef,useState} from 'react'
import type {ReactNode} from 'react'
import {useApp,useDismiss} from '../ctx'
import {CAT_ORDER} from '../i18n'
import {perOk} from '../data'
import type {Habit} from '../data'
import {DaysSelect} from './DaysSelect'
import {PeopleSelect} from './PeopleSelect'
import type {Person} from './PeopleSelect'
function CatSelect({value,onChange}:{value:number;onChange:(v:number)=>void}){
  const {t,cats}=useApp(),[open,setOpen]=useState(false),ref=useRef<HTMLSpanElement>(null)
  useDismiss(ref,()=>setOpen(false))
  return <span className="ddw hxw" ref={ref}>
    <button type="button" className="hxs" aria-haspopup="listbox" aria-expanded={open} onClick={()=>setOpen(o=>!o)}>{value<0?t('cat_l'):cats[value]}</button>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    {open&&<ul className="ddl" role="listbox">{CAT_ORDER.map(i=><li key={i}><button type="button" role="option" className="ddi" aria-selected={i===value} onClick={()=>onChange(i)}>{cats[i]}</button></li>)}</ul>}</span>
}
/** One habit: the name in its own box; under it one row with (managed rooms with several members) Who, Days and Category dropdowns, all the same fixed size, then the action buttons (`actions`, e.g. archive / delete / remove).
 *  onCommit fires when the name loses focus or a dropdown changes (used to save to the API). */
export function HabitRow({h,onChange,onCommit,people,actions}:{h:Habit;onChange:(h:Habit)=>void;onCommit?:(h:Habit)=>void;people?:Person[];actions?:ReactNode}){
  const {t}=useApp(),set=(x:Habit)=>{onChange(x);onCommit?.(x)}
  return <div className="hbr"><div className="hx"><input className="hxi" value={h.name} placeholder={t('hfp')} aria-label={t('hfp')} onChange={e=>onChange({...h,name:e.target.value,short:e.target.value})} onBlur={()=>onCommit?.(h)}/></div>
    <div className="hxg">{people&&<PeopleSelect people={people} value={h.assign??null} onChange={assign=>set({...h,assign})}/>}<DaysSelect h={h} onBlurN={()=>onCommit?.(h)} onChange={(p,commit)=>{const x={...h,...p,...(p.days?{days:p.days.length===7?null:p.days}:{})};commit?set(x):onChange(x)}}/>
      <CatSelect value={h.cat} onChange={cat=>set({...h,cat})}/>{actions&&<span className="hxa">{actions}</span>}</div>
    {h.per&&!perOk(h)&&<p className="err hxe" role="alert">{t('need_n').replace('{max}',h.per==='week'?'7':'31')}</p>}</div>
}

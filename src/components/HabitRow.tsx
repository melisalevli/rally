import {useRef,useState} from 'react'
import {useApp,useDismiss} from '../ctx'
import {WK} from '../data'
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
    {open&&<ul className="ddl" role="listbox">{cats.map((c,i)=><li key={i}><button type="button" role="option" className="ddi" aria-selected={i===value} onClick={()=>{onChange(i);setOpen(false)}}>{c}</button></li>)}</ul>}</span>
}
/** One habit: name, then (managed rooms with several members) Who, Days and Category dropdowns inside the same box. onCommit fires when the name loses focus or a dropdown changes (used to save to the API). */
export function HabitRow({h,onChange,onCommit,people}:{h:Habit;onChange:(h:Habit)=>void;onCommit?:(h:Habit)=>void;people?:Person[]}){
  const {t}=useApp(),set=(x:Habit)=>{onChange(x);onCommit?.(x)}
  return <div className="hx"><input className="hxi" value={h.name} placeholder={t('hfp')} aria-label={t('hfp')} onChange={e=>onChange({...h,name:e.target.value,short:e.target.value})} onBlur={()=>onCommit?.(h)}/>
    <div className="hxg">{people&&<PeopleSelect people={people} value={h.assign??null} onChange={assign=>set({...h,assign})}/>}<DaysSelect value={h.once?[]:h.days??WK} once={h.once} onChange={(d,once)=>set({...h,days:d.length===7?null:d,once})}/>
      <CatSelect value={h.cat} onChange={cat=>set({...h,cat})}/></div></div>
}

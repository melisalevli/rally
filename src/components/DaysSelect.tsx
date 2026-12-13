import {useEffect,useRef,useState} from 'react'
import {useApp} from '../ctx'
const ALL=[0,1,2,3,4,5,6]
/** Multi-select weekday dropdown. value = selected weekdays (0 Mon .. 6 Sun); [] = nothing chosen (counts as every day). */
export function DaysSelect({value,once,onChange}:{value:number[];once?:boolean;onChange:(v:number[],once:boolean)=>void}){
  const {t,days}=useApp(),[open,setOpen]=useState(false),ref=useRef<HTMLSpanElement>(null),n=value.length
  useEffect(()=>{const f=(e:MouseEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false)},k=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)}
    addEventListener('click',f);addEventListener('keydown',k);return()=>{removeEventListener('click',f);removeEventListener('keydown',k)}},[])
  const s=value.join(),label=once?t('once'):!n?t('dys'):n===7?t('evd'):s==='0,1,2,3,4'?t('wkd'):s==='5,6'?t('wke'):n<=3?value.map(k=>days[k]).join(', '):n+' '+t('dayw')
  const toggle=(k:number)=>onChange(value.includes(k)?value.filter(x=>x!==k):[...value,k].sort((a,b)=>a-b),false)
  const opt=(key:string,text:string,on:boolean,fn:()=>void)=>
    <li key={key}><button type="button" role="option" className="ddi" aria-selected={on} onClick={fn}>{text}</button></li>
  return <span className="ddw hxw dyw" ref={ref}>
    <button type="button" className="hxs" aria-haspopup="listbox" aria-expanded={open} aria-label={`${t('dys')}: ${label}`} onClick={()=>setOpen(o=>!o)}>{label}</button>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    {open&&<ul className="ddl dy" role="listbox" aria-multiselectable="true">
      {opt('all',t('evd'),n===7,()=>onChange(n===7?[]:ALL,false))}{days.map((d,k)=>opt(String(k),d,value.includes(k),()=>toggle(k)))}{opt('once',t('once'),!!once,()=>onChange([],!once))}</ul>}
  </span>
}

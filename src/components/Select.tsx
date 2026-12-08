import {useRef,useState} from 'react'
import {useDismiss} from '../ctx'
/** Single-select dropdown in the site's style (month, year). items = [value, label, disabled?] */
export function Select<T extends string|number>({aria,label,value,items,onChange}:{aria:string;label:string;value:T;items:[T,string,boolean?][];onChange:(v:T)=>void}){
  const [open,setOpen]=useState(false),ref=useRef<HTMLSpanElement>(null)
  useDismiss(ref,()=>setOpen(false))
  return <span className="ddw msw" ref={ref}>
    <button type="button" className="msel" aria-label={`${aria}: ${label}`} aria-haspopup="listbox" aria-expanded={open} onClick={()=>setOpen(o=>!o)}>{label}</button>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    {open&&<ul className="ddl" role="listbox">{items.map(([v,l,off])=><li key={String(v)}><button type="button" role="option" className="ddi" aria-selected={v===value} disabled={off} onClick={()=>{onChange(v);setOpen(false)}}>{l}</button></li>)}</ul>}</span>
}

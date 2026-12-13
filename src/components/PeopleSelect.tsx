import {useEffect,useRef,useState} from 'react'
import {useApp} from '../ctx'
export interface Person{id:string;name:string}
/** Multi-select dropdown for "who is this task for" (managed rooms). value = user ids, null = everyone (the default); [] = nobody picked yet (a new "Assign task" row).
 *  Picking a person while it says Everyone narrows it to that person; picking everybody again goes back to Everyone, so people who join later get the task too. */
export function PeopleSelect({people,value,onChange}:{people:Person[];value:string[]|null;onChange:(v:string[]|null)=>void}){
  const {t}=useApp(),[open,setOpen]=useState(false),ref=useRef<HTMLSpanElement>(null),n=value?.length??0
  useEffect(()=>{const f=(e:MouseEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false)},k=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)}
    addEventListener('click',f);addEventListener('keydown',k);return()=>{removeEventListener('click',f);removeEventListener('keydown',k)}},[])
  const names=(value??[]).map(id=>people.find(p=>p.id===id)?.name).filter(Boolean) as string[]
  const label=value===null?t('all'):!n?t('who'):n<=2?names.join(', '):n+' '+t('ppl')
  const set=(ids:string[])=>onChange(ids.length===people.length?null:ids)
  const toggle=(id:string)=>{const cur=value??[];set(cur.includes(id)?cur.filter(x=>x!==id):[...cur,id])}
  const opt=(key:string,text:string,on:boolean,fn:()=>void)=>
    <li key={key}><button type="button" role="option" className="ddi" aria-selected={on} onClick={fn}>{text}</button></li>
  return <span className="ddw hxw dyw" ref={ref}>
    <button type="button" className="hxs" aria-haspopup="listbox" aria-expanded={open} aria-label={`${t('who')}: ${label}`} onClick={()=>setOpen(o=>!o)}>{label}</button>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    {open&&<ul className="ddl dy" role="listbox" aria-multiselectable="true">
      {opt('all',t('all'),value===null,()=>onChange(null))}{people.map(p=>opt(p.id,p.name,value===null||value.includes(p.id),()=>toggle(p.id)))}</ul>}
  </span>
}

import {useEffect,useRef,useState} from 'react'
import {useApp} from '../ctx'
import {perOk} from '../data'
import type {Habit} from '../data'
import type {Per} from '../period'
const ALL=[0,1,2,3,4,5,6]
const DIGITS=/^\d{1,2}$/
type Patch=Partial<Pick<Habit,'days'|'once'|'per'|'n'>>
/** The schedule dropdown. "X a week" / "Y a month" is only a pending choice (local state) until a number is typed: nothing is sent to the parent before that, and closing the list drops it. Everything in it is ONE choice: every day / some weekdays (several can be ticked together), "once", "X a week" or "Y a month".
 *  The last two come with a number box that only takes digits; choosing one of them clears all the others, and choosing anything else clears them. */
export function DaysSelect({h,onChange,onBlurN}:{h:Habit;onChange:(p:Patch,commit:boolean)=>void;onBlurN?:()=>void}){
  const {t,days}=useApp(),[open,setOpen]=useState(false),[pend,setPend]=useState<Per|null>(null),[pn,setPn]=useState(''),ref=useRef<HTMLSpanElement>(null),inp=useRef<Partial<Record<Per,HTMLInputElement|null>>>({}),value=h.once||h.per?[]:h.days??ALL,n=value.length,once=!!h.once
  useEffect(()=>{const f=(e:MouseEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false)},k=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)}
    addEventListener('click',f);addEventListener('keydown',k);return()=>{removeEventListener('click',f);removeEventListener('keydown',k)}},[])
  useEffect(()=>{if(!open)setPend(null)},[open]) // closing the list without a number drops the pending "X a week" / "Y a month"
  const perText=(p:Per,num:string)=>t(p==='week'?'perw':'perm').replace('{n}',num||' ')
  const s=value.join(),label=h.per?perText(h.per,h.n??''):once?t('once'):!n?t('dys'):n===7?t('evd'):s==='0,1,2,3,4'?t('wkd'):s==='5,6'?t('wke'):n<=3?value.map(k=>days[k]).join(', '):n+' '+t('dayw')
  const clear:Patch={per:undefined,n:'',once:false}
  const toggle=(k:number)=>onChange({...clear,days:value.includes(k)?value.filter(x=>x!==k):[...value,k].sort((a,b)=>a-b)},true)
  const opt=(key:string,text:string,on:boolean,fn:()=>void)=>
    <li key={key}><button type="button" role="option" className="ddi" aria-selected={on&&!pend} onClick={()=>{setPend(null);fn()}}>{text}</button></li>
  /** "X a week" / "Y a month": label, number box, label. The number box only takes digits; the choice is only sent once a digit is typed. */
  const perOpt=(p:Per)=>{const on=h.per===p,here=pend===p,sel=pend?here:on,val=here?pn:on&&!pend?h.n??'':'',[a,b]=t(p==='week'?'perw':'perm').split('{n}')
    const pick=()=>{setPend(p);setPn(on?h.n??'':'');inp.current[p]?.focus()}
    return <li key={p} className="pl" role="option" aria-selected={sel}>
      {a.trim()&&<button type="button" className="ddi pt" aria-selected={sel} onClick={pick}>{a.trim()}</button>}
      <input ref={el=>{inp.current[p]=el}} className={'pn'+(sel&&val&&!perOk({per:p,n:val})?' bad':'')} inputMode="numeric" pattern="[0-9]*" maxLength={2} autoComplete="off" placeholder=" " aria-label={t(p==='week'?'perw':'perm').replace('{n}','')+' ('+(p==='week'?'1–7':'1–31')+')'} value={val}
        onFocus={()=>{if(pend!==p){setPend(p);setPn(on?h.n??'':'')}}}
        onChange={e=>{const d=e.target.value.replace(/\D/g,'').slice(0,2);setPn(d);if(d)onChange({days:[],once:false,per:p,n:d},false)}} onBlur={()=>onBlurN?.()}/>
      {b.trim()&&<button type="button" className="ddi pt" aria-selected={sel} onClick={pick}>{b.trim()}</button>}</li>}
  return <span className="ddw hxw dyw" ref={ref}>
    <button type="button" className="hxs" aria-haspopup="listbox" aria-expanded={open} aria-label={`${t('dys')}: ${label}`} onClick={()=>setOpen(o=>!o)}>{label}</button>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    {open&&<ul className="ddl dy" role="listbox" aria-multiselectable="true">
      {opt('all',t('evd'),!h.per&&!once&&n===7,()=>onChange({...clear,days:n===7&&!h.per&&!once?[]:ALL},true))}{days.map((d,k)=>opt(String(k),d,value.includes(k),()=>toggle(k)))}
      {opt('once',t('once'),once,()=>onChange({days:[],per:undefined,n:'',once:!once},true))}{perOpt('week')}{perOpt('month')}</ul>}
  </span>
}

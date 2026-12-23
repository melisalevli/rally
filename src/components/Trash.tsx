import {useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {useApp} from '../ctx'
import {X} from './bits'
const TRASH=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
/** The round trash button on its own (the caller shows <Confirm/> where it wants it). */
export function TrashBtn({onClick}:{onClick:()=>void}){
  const {t}=useApp()
  return <button type="button" className="pill dg tr" aria-label={t('delx')} title={t('delx')} onClick={onClick}>{TRASH}</button>
}
/** "Are you sure?" as a pop-up (same look as the other dialogs): the question, then Yes / Cancel side by side. Esc, the X and a click outside close it. */
export function Confirm({msg,onYes,onNo}:{msg?:string;onYes:()=>unknown;onNo:()=>void}){
  const {t}=useApp(),[busy,setBusy]=useState(false),text=msg??t('sure'),q=text.indexOf('?'),head=q>0?text.slice(0,q+1):text,tail=q>0?text.slice(q+1).trim():'' // the question, then "This cannot be undone." on its own line
  useEffect(()=>{const k=(e:KeyboardEvent)=>{if(e.key==='Escape')onNo()};addEventListener('keydown',k);return()=>removeEventListener('keydown',k)},[onNo])
  return createPortal(<><div className="ov" onClick={onNo}/>
    <div className="card md" role="alertdialog" aria-modal="true" aria-labelledby="cft"><button type="button" className="ib xc" aria-label={t('close')} onClick={onNo}><X/></button>
      <h2 id="cft" className="mh" style={{textAlign:'center',justifyContent:'center'}}>{head}</h2>
      {tail&&<p className="mt" style={{textAlign:'center',fontWeight:400,margin:0}}>{tail}</p>}
      <div className="btns"><button type="button" className="pill dg" disabled={busy} onClick={async()=>{setBusy(true);try{await onYes()}finally{setBusy(false)}}}>{t('yes')}</button><button type="button" className="pill" onClick={onNo}>{t('no')}</button></div></div></>,document.body)
}
/** A trash button that asks inline (kept for places that have room for it). A click asks "Are you sure?" first; Yes runs onDelete. */
export function Trash({onDelete,msg}:{onDelete:()=>unknown;msg?:string}){
  const [ask,setAsk]=useState(false)
  return <><TrashBtn onClick={()=>setAsk(true)}/>{ask&&<Confirm msg={msg} onYes={async()=>{await onDelete();setAsk(false)}} onNo={()=>setAsk(false)}/>}</>
}

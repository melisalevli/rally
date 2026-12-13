import {useState} from 'react'
import {useApp} from '../ctx'
const TRASH=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
/** A trash button. A click asks "Are you sure?" first; Yes runs onDelete. */
export function Trash({onDelete,msg}:{onDelete:()=>unknown;msg?:string}){
  const {t}=useApp(),[ask,setAsk]=useState(false)
  return ask?<span className="acts"><span className="hint">{msg??t('sure')}</span><button type="button" className="pill dg" onClick={async()=>{await onDelete();setAsk(false)}}>{t('yes')}</button><button type="button" className="pill" onClick={()=>setAsk(false)}>{t('no')}</button></span>
    :<button type="button" className="pill dg tr" aria-label={t('delx')} title={t('delx')} onClick={()=>setAsk(true)}>{TRASH}</button>
}

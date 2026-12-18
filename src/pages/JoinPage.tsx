import {useEffect,useRef,useState} from 'react'
import {home,useApp} from '../ctx'
import {useStore} from '../store'
/** #join/<token>: opened from an invite link. Joins straight away (no approval needed for link joins). */
export function JoinPage({token}:{token:string}){
  const {t}=useApp(),{joinRoom}=useStore(),[err,setErr]=useState(''),once=useRef(false)
  useEffect(()=>{if(once.current)return;once.current=true
    joinRoom({token}).then(()=>{location.hash=home()}).catch(x=>{const k='err_'+(x as {code?:string}).code;setErr(t(k)!==k?t(k):t('err_error'))})},[])
  return <div className="form"><h2 className="ft">{t('join')}</h2>{err?<p className="err" role="alert">{err}</p>:<p className="mut">{t('joining')}</p>}</div>
}

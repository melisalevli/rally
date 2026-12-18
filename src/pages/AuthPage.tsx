import {useState} from 'react'
import type {FormEvent} from 'react'
import {home,useApp} from '../ctx'
import {useStore} from '../store'
/** Sign up / Log in: berry panel on the left, form on the right (stacked on phones). The header stays as on every page. */
export function AuthPage({mode}:{mode:'su'|'li'}){
  const {t}=useApp(),{login,signup}=useStore(),su=mode==='su',[u,setU]=useState(''),[e,setE]=useState(''),[p,setP]=useState(''),[err,setErr]=useState(''),[busy,setBusy]=useState(false)
  const submit=async(ev:FormEvent)=>{ev.preventDefault();setErr('');setBusy(true)
    try{await(su?signup(u,e,p):login(u,p));location.hash=home()}
    catch(x){const c=(x as {code?:string}).code;setErr(t('err_'+c)!=='err_'+c?t('err_'+c):t('err_error'))}
    finally{setBusy(false)}}
  return <div className="auth">
    <section className="auth-l"><div className="orb" aria-hidden="true"/><h1>{t(mode+'_h')}</h1><p className="sub">{t(mode+'_d')}</p></section>
    <section className="auth-r"><form className="form" onSubmit={submit}>
      <h2 className="ft">{t(mode+'_t')}</h2>
      <div><label className="lb" htmlFor="au-u">{t('un')}</label>
        <input id="au-u" className="in fi" placeholder={su?t('unh'):undefined} value={u} maxLength={20} autoComplete="username" autoCapitalize="off" spellCheck={false} onChange={x=>setU(x.target.value.replace(/[^a-zA-Z0-9._]/g,''))}/></div>
      {su&&<div><label className="lb" htmlFor="au-e">{t('em')}</label><input id="au-e" className="in fi" type="email" autoComplete="email" value={e} onChange={x=>setE(x.target.value)}/></div>}
      <div><label className="lb" htmlFor="au-p">{t('pw')}</label><input id="au-p" className="in fi" type="password" autoComplete={su?'new-password':'current-password'} value={p} onChange={x=>setP(x.target.value)}/>{su?<p className="hint">{t('pwh')}</p>:<p className="mut alt fpr"><a href="#forgot">{t('fp_link')}</a>{err&&<span className="err" role="alert">{err}</span>}</p>}</div>
      {su&&err&&<p className="err" role="alert">{err}</p>}
      <div className="acts"><button type="submit" className="pill pr" disabled={busy}>{t(mode+'_t')}</button></div>
      <p className="mut alt">{su?<>{t('ha')} <a href="#login">{t('li_t')}</a></>:<>{t('nu')} <a href="#signup">{t('su_t')}</a></>}</p>
    </form></section></div>
}

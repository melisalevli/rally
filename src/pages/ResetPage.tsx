import {useState} from 'react'
import type {FormEvent} from 'react'
import {useApp} from '../ctx'
import {api} from '../api'
/** #forgot asks for the email; #reset/<token> (the link in the mail) sets the new password. Same layout as Log in. */
export function ResetPage({token}:{token?:string}){
  const {t,lang}=useApp(),[e,setE]=useState(''),[p,setP]=useState(''),[p2,setP2]=useState(''),[err,setErr]=useState(''),[done,setDone]=useState(false),[busy,setBusy]=useState(false),k=token?'rp':'fp'
  const submit=async(ev:FormEvent)=>{ev.preventDefault();setErr('')
    if(token&&p!==p2){setErr(t('pw_mis'));return}
    setBusy(true)
    try{await(token?api('POST','/password/reset',{token,password:p}):api('POST','/password/forgot',{email:e,lang}));setDone(true)}
    catch(x){const c=(x as {code?:string}).code;setErr(t('err_'+c)!=='err_'+c?t('err_'+c):t('err_error'))}
    finally{setBusy(false)}}
  // a full load after a reset: every session was ended, so the app must forget who was signed in
  const back=()=>{if(token&&done){location.hash='login';location.reload()}}
  return <div className="auth">
    <section className="auth-l"><div className="orb" aria-hidden="true"/><h1>{t(k+'_h')}</h1><p className="sub">{t(k+'_d')}</p></section>
    <section className="auth-r"><form className="form" onSubmit={submit}>
      <h2 className="ft">{t(k+'_t')}</h2>
      {done?<p role="status">{t(k+'_ok')}</p>:<>
        {token?<>
          <div><label className="lb" htmlFor="rp-p">{t('pw_new')}</label><input id="rp-p" className="in fi" type="password" autoComplete="new-password" value={p} onChange={x=>setP(x.target.value)}/><p className="hint">{t('pwh')}</p></div>
          <div><label className="lb" htmlFor="rp-p2">{t('pw_new2')}</label><input id="rp-p2" className="in fi" type="password" autoComplete="new-password" value={p2} onChange={x=>setP2(x.target.value)}/></div>
        </>:<div><label className="lb" htmlFor="fp-e">{t('em')}</label><input id="fp-e" className="in fi" type="email" autoComplete="email" required value={e} onChange={x=>setE(x.target.value)}/></div>}
        {err&&<p className="err" role="alert">{err}</p>}
        <div className="acts"><button type="submit" className="pill pr" disabled={busy}>{t(k+'_b')}</button></div>
      </>}
      <p className="mut alt"><a href="#login" onClick={back}>{t('li_t')}</a>{token&&!done&&<> · <a href="#forgot">{t('fp_again')}</a></>}</p>
    </form></section></div>
}

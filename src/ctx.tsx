import {createContext,useContext,useEffect,useState} from 'react'
import type {ReactNode} from 'react'
import {dict,DAYS,CATS} from './i18n'
import type {Lang} from './i18n'
export type Theme='light'|'dark'
type C={lang:Lang;theme:Theme;setLang:(l:Lang)=>void;setTheme:(t:Theme)=>void}
const Ctx=createContext<C>(null!)
export const AppProvider=({children}:{children:ReactNode})=>{
  const [lang,setLang]=useState<Lang>('en'),[theme,setTheme]=useState<Theme>('light')
  useEffect(()=>{document.documentElement.dataset.theme=theme;document.documentElement.lang=lang},[theme,lang])
  return <Ctx.Provider value={{lang,theme,setLang,setTheme}}>{children}</Ctx.Provider>
}
export const useApp=()=>{const c=useContext(Ctx);return {...c,t:(k:string)=>dict[c.lang][k]??k,days:DAYS[c.lang],cats:CATS[c.lang]}}
export const useHash=()=>{
  const get=()=>location.hash.slice(1)||'rooms',[h,s]=useState(get)
  useEffect(()=>{const f=()=>{s(get());scrollTo(0,0)};addEventListener('hashchange',f);return()=>removeEventListener('hashchange',f)},[])
  return h
}
export const useDismiss=(ref:React.RefObject<HTMLElement>,close:()=>void)=>useEffect(()=>{const f=(e:MouseEvent)=>{if(!ref.current?.contains(e.target as Node))close()},k=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};addEventListener('click',f);addEventListener('keydown',k);return()=>{removeEventListener('click',f);removeEventListener('keydown',k)}},[])

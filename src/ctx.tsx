import {createContext,useContext,useEffect,useState} from 'react'
import type {ReactNode} from 'react'
import {dict,DAYS,CATS} from './i18n'
import type {Lang} from './i18n'
export type Theme='light'|'dark'
/** language and theme are remembered on this device (localStorage); a blocked or full storage just means no memory */
const load=(k:string)=>{try{return localStorage.getItem('rally.'+k)}catch{return null}}
const save=(k:string,v:string)=>{try{localStorage.setItem('rally.'+k,v)}catch{/* private mode */}}
/** the start page: Today on phones, Rooms on larger screens */
export const home=()=>matchMedia('(max-width:820px)').matches?'today':'rooms'
type C={lang:Lang;theme:Theme;setLang:(l:Lang)=>void;setTheme:(t:Theme)=>void}
const Ctx=createContext<C>(null!)
export const AppProvider=({children}:{children:ReactNode})=>{
  const [lang,setLang]=useState<Lang>(()=>load('lang')==='tr'?'tr':'en'),[theme,setTheme]=useState<Theme>(()=>load('theme')==='dark'?'dark':'light')
  useEffect(()=>{document.documentElement.dataset.theme=theme;document.documentElement.lang=lang;save('theme',theme);save('lang',lang)},[theme,lang])
  return <Ctx.Provider value={{lang,theme,setLang,setTheme}}>{children}</Ctx.Provider>
}
export const useApp=()=>{const c=useContext(Ctx);return {...c,t:(k:string)=>dict[c.lang][k]??k,days:DAYS[c.lang],cats:CATS[c.lang]}}
export const useHash=()=>{
  const get=()=>location.hash.slice(1)||home(),[h,s]=useState(get)
  useEffect(()=>{const f=()=>{s(get());scrollTo(0,0)};addEventListener('hashchange',f);return()=>removeEventListener('hashchange',f)},[])
  return h
}
export const useDismiss=(ref:React.RefObject<HTMLElement>,close:()=>void)=>useEffect(()=>{const f=(e:MouseEvent)=>{if(!ref.current?.contains(e.target as Node))close()},k=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};addEventListener('click',f);addEventListener('keydown',k);return()=>{removeEventListener('click',f);removeEventListener('keydown',k)}},[])

import type {CSSProperties} from 'react'
import {useApp} from '../ctx'
import type {Room} from '../data'
import {size} from '../data'
import {useStore} from '../store'
const POS=['30% 28%','72% 30%','50% 74%']
export const Orb=({i,colors}:{i:number;colors?:string[]|null})=>{const a=colors?.[0]??'var(--me,var(--berry))',g=colors?.[1]??'var(--green)';return <span className="oi" aria-hidden="true" style={{background:`radial-gradient(circle at ${POS[i%3]},${a} 0,${a} 16%,${g} 75%)`}}/>}
export const X=()=><svg className="x" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
/** a member's own colour (index 0 = me, who uses --me) */
export const col=(r:Room,p:number):CSSProperties=>p===0?{}:({'--c':r.colors[p]} as CSSProperties)
export const useNames=(r?:Room)=>{const {t}=useApp();return r?Array.from({length:size(r)},(_,p)=>p===0?t('you'):r.members[p-1]):[]}
/** the letter shown for each member: mine is my own initial (not the "Y" of "You") */
export const useInit=(r?:Room)=>{const {profile}=useStore();return r?Array.from({length:size(r)},(_,p)=>(p===0?(profile.name||profile.username||'?'):r.members[p-1]||'?')[0].toUpperCase()):[]}
/** colour of a tick: mine follows the room's first colour (like its icon), everyone else keeps their own colour */
export const tickCol=(r:Room,p:number):CSSProperties=>p===0?(r.iconColors?.[0]?{'--c':r.iconColors[0]} as CSSProperties:{}):col(r,p)
export const Avatars=({room}:{room:Room})=>{const n=useNames(room),ini=useInit(room);return <span className="avs" role="img" aria-label={n.join(', ')}>{n.map((x,p)=><span key={p} className="av" style={col(room,p)} title={x}>{ini[p]}</span>)}</span>}
const CHK=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
export const TickBox=({on,own,label,letter,style,onClick}:{on:boolean;own:boolean;label:string;letter?:string;m?:number;style?:CSSProperties;onClick?:()=>void})=>
  <button type="button" className={`box${on?' on':''}${own?'':' ro'}`} style={style} role="checkbox" aria-checked={on} aria-label={label} disabled={!own} onClick={onClick}>{letter&&<span className="ltr">{letter}</span>}{CHK}</button>
/** no box for this member on this habit (managed rooms: not assigned, or the admin, who only watches) */
export const NaBox=({label}:{label:string})=><span className="box na" role="img" aria-label={label}>–</span>
export const GEAR=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
export const Tgl=({on,onChange,label}:{on:boolean;onChange:(v:boolean)=>void;label:string})=><button type="button" className="tgl" role="switch" aria-checked={on} aria-label={label} onClick={()=>onChange(!on)}/>

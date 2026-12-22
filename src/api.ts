import {TODAY,WK} from './data'
import type {Mode,Room} from './data'
export const iso=(y:number,m:number,d:number)=>`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`
export const TODAY_ISO=iso(TODAY.y,TODAY.m,TODAY.d) // the device's date; the server checks it is within a day of its own
export class ApiError extends Error{constructor(public code:string,public status:number){super(code)}}
export async function api<T=unknown>(method:'GET'|'POST'|'PATCH',path:string,body?:Record<string,unknown>):Promise<T>{
  const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:method==='GET'?undefined:{'Content-Type':'application/json'},body:method==='GET'?undefined:JSON.stringify({today:TODAY_ISO,...body})})
  const j=await r.json().catch(()=>null)
  if(!r.ok)throw new ApiError(j?.error||'error',r.status)
  if(j===null)throw new ApiError('bad_response',r.status) // 200 but not JSON (an HTML page, say): never treat that as a result
  return j as T
}
export interface User{id:string;username:string;display_name:string;avatar_color:string;is_public:number;email?:string;created_at?:number}
export interface ApiHabit{id:string;title:string;category:number|null;days:number;once:boolean;done:Record<string,string>;per?:'week'|'month'|null;target?:number|null;pticks?:Record<string,string[]>;assigned_to:string[]|null;origin_id?:string}
export interface ApiRoom{id:string;name:string;icon:number;mode:Mode;created_at:number;admin_transferred:number;members:{user_id:string;role:string;display_name:string;avatar_color:string;track_from:string|null;track_to:string|null}[];habits:ApiHabit[];archived_habits:ApiHabit[];icon_colors:string[]|null;pending:{user_id:string;display_name:string}[]}
export const maskToDays=(m:number)=>m>=127?null:WK.filter(k=>(m>>k)&1)
export const daysToMask=(d:number[]|null)=>d&&d.length&&d.length<7?d.reduce((a,k)=>a|(1<<k),0):127
const hab=(h:ApiHabit)=>({id:h.id,name:h.title,short:h.title,cat:h.category??-1,days:h.once?[]:maskToDays(h.days),once:h.once,done:h.done,per:h.per??undefined,n:h.target?String(h.target):'',target:h.target??undefined,pticks:h.pticks,assign:h.assigned_to,origin:h.origin_id})
export function toRoom(a:ApiRoom,me:string):Room{
  const mine=a.members.find(m=>m.user_id===me)!,others=a.members.filter(m=>m.user_id!==me),c=new Date(a.created_at)
  return {id:a.id,name:a.name,icon:a.icon,mode:a.mode,myRole:mine.role==='admin'?'admin':'member',isAdmin:[mine,...others].map(m=>m.role==='admin'),
    members:others.map(m=>m.display_name),memberIds:[me,...others.map(m=>m.user_id)],colors:[mine.avatar_color,...others.map(m=>m.avatar_color)],
    start:[c.getFullYear(),c.getMonth(),c.getDate()],habits:a.habits.map(hab),archivedHabits:(a.archived_habits??[]).map(hab),iconColors:a.icon_colors,createdAt:a.created_at,pending:a.pending.map(p=>({id:p.user_id,name:p.display_name})),
    win:[mine,...others].map(m=>({from:m.track_from,to:m.track_to})),adminTransferred:!!a.admin_transferred}
}
export interface UserLite{username:string;display_name:string;avatar_color:string}
/** another person's profile as the server shows it to me (rel = my follow state, can_see = public or I am an accepted follower) */
export interface UserView extends UserLite{id:string;is_public:number;created_at:number;followers:number;following:number;rel:'none'|'pending'|'accepted';follows_me:boolean;can_see:boolean;self:boolean}
export interface Social{followers:number;following:number;requests:(UserLite&{id:string})[]}

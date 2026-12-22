import {progress} from './period'
import type {Per} from './period'
export type Mode='mutual'|'managed'
export interface Habit{id:string;name:string;short:string;cat:number;days:number[]|null;archived?:boolean;assign?:string[]|null;once?:boolean;done?:Record<string,string>;per?:Per;n?:string;target?:number;pticks?:Record<string,string[]>;origin?:string} // origin = id of the habit's first version (stays the same when an edit creates a new version); per/target (n = the number as typed): "X a week" / "Y a month", pticks = user id -> their ticks of the last 62 days.
// once: no weekdays, stays on the list until ticked (done = user id -> the day they ticked it). days: 0 Mon..6 Sun, null/[] = every day. assign (managed rooms): user ids who get a tick box; null/undefined = every non-admin member
/** A member's tracking override: habits count for them on days d with from <= d < to ('YYYY-MM-DD'; null = open). A managed-room admin has nothing counting until the role is handed over. */
export interface Win{from:string|null;to:string|null}
export interface Room{id:string;name:string;icon:number;mode:Mode;myRole:'admin'|'member';isAdmin:boolean[];members:string[];memberIds:string[];colors:string[];start:[number,number,number];habits:Habit[];archivedHabits:Habit[];iconColors:string[]|null;pending:{id:string;name:string}[];createdAt:number;win:Win[];adminTransferred:boolean}
// members = everyone except me; memberIds / colors / isAdmin include me at index 0
const now=new Date()
export const TODAY={y:now.getFullYear(),m:now.getMonth(),d:now.getDate()},WK=[0,1,2,3,4,5,6] // device date
export const size=(r:Room)=>r.members.length+1
export const tickKey=(r:Room,h:Habit,p:number)=>`${r.id}:${h.id}:${p}`
export const weekday=(d:number)=>(new Date(TODAY.y,TODAY.m,d).getDay()+6)%7
export const CUR=TODAY.y*12+TODAY.m,ym=(k:number)=>[Math.floor(k/12),k%12] as const,dim=(k:number)=>new Date(ym(k)[0],ym(k)[1]+1,0).getDate(),wday=(k:number,d:number)=>(new Date(ym(k)[0],ym(k)[1],d).getDay()+6)%7 // k = year*12+month
export const hdays=(h:Habit)=>h.days&&h.days.length?h.days:WK
export const scheduled=(h:Habit,d:number,k=CUR)=>!!h.once||!!h.per||hdays(h).includes(wday(k,d))
/** the number in the "X a week" box must be a whole number from 1 to 7 (week) or 1 to 31 (month) */
export const perOk=(h:{per?:Per;n?:string})=>!h.per||(/^\d{1,2}$/.test(h.n??'')&&+h.n!>=1&&+h.n!<=(h.per==='week'?7:31))
/** how many ticks member `uid` has in the week / month of `date`, and the day the goal was reached (null = not yet) */
export const perProgress=(h:Habit,uid:string,date:string)=>progress(h.pticks?.[uid]??[],h.per!,h.target??1,date)
export const todayHabits=(r:Room)=>r.habits.filter(h=>!h.archived&&scheduled(h,TODAY.d)&&(!(h.once||h.per)||Array.from({length:size(r)},(_,p)=>p).some(p=>applies(r,h,p,TODAY_S)))) // a once habit (or a finished week / month goal) leaves the list when nobody has it open any more
const p2=(n:number)=>String(n).padStart(2,'0')
export const TODAY_S=`${TODAY.y}-${p2(TODAY.m+1)}-${p2(TODAY.d)}`
/** does habit h count for member p (0 = me) on `date`? Managed rooms: not for the admin, and only for the people a task is assigned to. */
export const applies=(r:Room,h:{assign?:string[]|null;once?:boolean;done?:Record<string,string>;per?:Per;target?:number;pticks?:Record<string,string[]>},p:number,date:string)=>{
  const w=r.win[p],c=h.once?h.done?.[r.memberIds[p]]:h.per?progress(h.pticks?.[r.memberIds[p]]??[],h.per,h.target??1,date).cd:undefined
  if(c&&c<date)return false // a once habit is gone the day after it was ticked; a week / month goal once it is reached, until the next week / month
  if(w&&((w.from&&date<w.from)||(w.to&&date>=w.to)))return false
  return r.mode!=='managed'||!h.assign||h.assign.includes(r.memberIds[p])}
/** today's habits that count for me (the admin of a managed room has none; an assigned task shows only for its assignees) */
export const mineHabits=(r:Room)=>todayHabits(r).filter(h=>applies(r,h,0,TODAY_S))
/** the number of boxes that exist today: one per member and habit that counts for them */
export const todayTotal=(r:Room)=>Array.from({length:size(r)},(_,p)=>todayHabits(r).filter(h=>applies(r,h,p,TODAY_S)).length).reduce((a,b)=>a+b,0)
// Profile history is not connected to the API yet: past days count as not done (only today's real ticks show up).
export const mockDone=(_r:Room,_hi:number,_p:number,_d:number,_k=CUR)=>0
export interface Profile{name:string;username:string;color:string;visibility:'public'|'private';counted:Record<string,boolean>} // counted[id]===false = room not on my profile

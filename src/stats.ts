import {CUR,TODAY,dim,wday} from './data'
import {TODAY_ISO,iso} from './api'
/** Profile statistics from the server's history (/api/me/history): my own memberships (active and archived), the habit versions of those rooms, and my ticks. */
export interface HRoom{id:string;name:string;count:boolean;joined:string;left:string|null;from:string;to:string|null} // joined/left = my membership (left = archived); from/to = the days my habits in it count (the admin of a managed room has an empty window)
export interface HHab{id:string;room_id:string;origin_id:string;title:string;category:number|null;days:number;once?:number;valid_from:string;archived_at:string|null}
export interface Hist{rooms:HRoom[];habits:HHab[];done:Set<string>} // done = `${habit_id}:${date}`
export interface Item{h:HHab;ok:boolean}
type Counted=Record<string,boolean>
type Live=Record<string,boolean> // today's live ticks, keyed `${room}:${habit}:0`
export const ymd=(k:number,d:number)=>iso(Math.floor(k/12),k%12,d)
const monthOf=(s:string)=>+s.slice(0,4)*12+ +s.slice(5,7)-1
const on=(r:HRoom,c:Counted)=>c[r.id]!==false
export const firstMonth=(H:Hist,c:Counted)=>{const m=H.rooms.filter(r=>on(r,c)).map(r=>monthOf(r.from));return m.length?Math.min(...m):CUR}
/** every habit of my counted rooms that was scheduled and active on that day (from the day I joined until the day I left; for the admin of a managed room only the days it counts), with my tick */
export function dayItems(H:Hist,c:Counted,live:Live,k:number,d:number):Item[]{
  const date=ymd(k,d),o:Item[]=[]
  if(date>TODAY_ISO)return o
  const wd=wday(k,d)
  for(const r of H.rooms){
    if(!on(r,c)||date<r.from||(r.to&&date>=r.to))continue
    for(const h of H.habits){
      if(h.room_id!==r.id)continue
      const lk=`${r.id}:${h.id}:0`,ok=date===TODAY_ISO&&lk in live?live[lk]:H.done.has(`${h.id}:${date}`)
      if(h.once){if(ok)o.push({h,ok});continue} // a once habit does not exist for the statistics until it is ticked, then it counts as done on that day
      if(date<h.valid_from||(h.archived_at&&date>=h.archived_at)||!((h.days>>wd)&1))continue
      o.push({h,ok})}}
  return o}
export const myDay=(H:Hist,c:Counted,live:Live,k:number,d:number)=>{const i=dayItems(H,c,live,k,d);return {done:i.filter(x=>x.ok).length,total:i.length}}
/** all-time numbers. Rest days are skipped; today never breaks the streak (only once the day is over). */
export function summary(H:Hist,c:Counted,live:Live){
  const f=firstMonth(H,c),months:Record<number,[number,number]>={},cats:Record<number,[number,number]>={}
  let done=0,total=0,perfect=0,run=0,longest=0
  for(let k=f;k<=CUR;k++)for(let d=1;d<=dim(k);d++){
    const it=dayItems(H,c,live,k,d);if(!it.length)continue
    const dn=it.filter(x=>x.ok).length;done+=dn;total+=it.length
    months[k]=months[k]||[0,0];months[k][0]+=dn;months[k][1]+=it.length
    it.forEach(x=>{const g=x.h.category??6;cats[g]=cats[g]||[0,0];cats[g][1]++;if(x.ok)cats[g][0]++})
    if(dn===it.length){perfect++;run++;longest=Math.max(longest,run)}else if(!(k===CUR&&d===TODAY.d))run=0}
  return {f,done,total,perfect,longest,cur:run,rate:total?done/total:0,months,cats}
}

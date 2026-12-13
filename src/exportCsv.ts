import {CUR,dim} from './data'
import {dayItems,firstMonth,ymd} from './stats'
import type {Hist} from './stats'
import type {User} from './api'
const q=(s:string)=>/[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s
const csv=(rows:string[][])=>rows.map(r=>r.map(q).join(',')).join('\n')+'\n'
/** checkins.csv: one row per day, one column per habit (yes / no, empty = the habit did not count that day), only MY ticks. roomIds = only those rooms (an archived room's own export), otherwise every room I am in or have archived. */
export function checkinsCsv(H:Hist,live:Record<string,boolean>,_cats:string[],roomIds?:string[]){
  const c=Object.fromEntries(H.rooms.map(r=>[r.id,!roomIds||roomIds.includes(r.id)])),cols=new Map<string,{title:string;room:string}>(),days:[string,Map<string,boolean>][]=[]
  for(let k=firstMonth(H,c);k<=CUR;k++)for(let d=1;d<=dim(k);d++){
    const it=dayItems(H,c,live,k,d);if(!it.length)continue
    const row=new Map<string,boolean>()
    for(const x of it){cols.set(x.h.origin_id,{title:x.h.title,room:H.rooms.find(y=>y.id===x.h.room_id)?.name??''});row.set(x.h.origin_id,x.ok)} // the newest title wins
    days.push([ymd(k,d),row])}
  const ids=[...cols.keys()],count=(t:string)=>ids.filter(i=>cols.get(i)!.title===t).length
  const head=['date',...ids.map(i=>{const {title,room}=cols.get(i)!;return count(title)>1?`${title} (${room})`:title})] // same title in two rooms: add the room
  return csv([head,...days.map(([date,row])=>[date,...ids.map(i=>row.has(i)?(row.get(i)?'yes':'no'):'')])])
}
export const profileCsv=(u:User)=>csv([['username','display_name','email','visibility','avatar_color','created'],
  [u.username,u.display_name,u.email??'',u.is_public?'public':'private',u.avatar_color,u.created_at?new Date(u.created_at).toISOString().slice(0,10):'']])
export function download(name:string,text:string){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}));a.download=name
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}

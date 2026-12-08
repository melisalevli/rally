import {CUR,dim} from './data'
import {dayItems,firstMonth,ymd} from './stats'
import type {Hist} from './stats'
import type {User} from './api'
// a leading ' stops spreadsheets from running user text as a formula
const q=(v:string)=>{const s=/^[=+\-@\t\r]/.test(v)?"'"+v:v;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}
const csv=(rows:string[][])=>rows.map(r=>r.map(q).join(',')).join('\n')+'\n'
/** checkins.csv: one row per habit per day, only MY ticks. roomIds = only those rooms (an archived room's own export), otherwise every room I am in or have archived. */
export function checkinsCsv(H:Hist,live:Record<string,boolean>,cats:string[],roomIds?:string[]){
  const c=Object.fromEntries(H.rooms.map(r=>[r.id,!roomIds||roomIds.includes(r.id)])),rows=[['room','room_status','date','habit','category','done']]
  for(let k=firstMonth(H,c);k<=CUR;k++)for(let d=1;d<=dim(k);d++)for(const x of dayItems(H,c,live,k,d)){
    const r=H.rooms.find(y=>y.id===x.h.room_id)!
    rows.push([r.name,r.left?'archived':'active',ymd(k,d),x.h.title,cats[x.h.category??6],x.ok?'yes':'no'])}
  return csv(rows)
}
export const profileCsv=(u:User)=>csv([['username','display_name','bio','email','visibility','avatar_color','created'],
  [u.username,u.display_name,u.bio,u.email??'',u.is_public?'public':'private',u.avatar_color,u.created_at?new Date(u.created_at).toISOString().slice(0,10):'']])
export function download(name:string,text:string){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}));a.download=name
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}

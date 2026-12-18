import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react'
import type {ReactNode} from 'react'
import {TODAY_S,applies,mineHabits,size,tickKey,todayHabits} from './data'
import type {Profile,Room} from './data'
import {TODAY_ISO,api,toRoom} from './api'
import type {ApiRoom,Social,User} from './api'
import type {HHab,Hist} from './stats'
type Ticks=Record<string,boolean>
export interface Notif{id:string;type:string;payload:{room_id?:string;room_name?:string;user_id:string;username:string;display_name:string;avatar_color?:string};read_at:number|null;created_at:number}
type NewHabit={title:string;category:number|null;days:number}
interface S{ready:boolean;perr:string;saved:boolean;flushProfile:()=>Promise<void>;social:Social;refreshSocial:()=>Promise<void>;me:User|null;hist:Hist;notifs:Notif[];readNotifs:()=>void;tickDay:(habit:string,date:string)=>Promise<boolean>;answerNotif:(n:Notif,d:'approve'|'reject')=>Promise<void>;profile:Profile;setProfile:(p:Partial<Profile>)=>void;rooms:Room[];ticks:Ticks;toggle:(k:string)=>void
  login:(u:string,p:string)=>Promise<void>;signup:(u:string,e:string,p:string)=>Promise<void>;logout:()=>Promise<void>
  addRoom:(b:{name:string;icon:number;mode:string;habits:NewHabit[]})=>Promise<void>;editRoom:(id:string,p:Record<string,unknown>)=>Promise<void>;joinRoom:(b:{code?:string;token?:string})=>Promise<string>;decide:(room:string,user:string,d:'approve'|'reject')=>Promise<void>;leaveRoom:(id:string)=>Promise<void>;deleteArchived:(id:string)=>Promise<void>;renewInvite:(id:string)=>Promise<{code:string;token:string}>;removeMember:(id:string,user:string)=>Promise<void>;transferAdmin:(id:string,user:string)=>Promise<void>;changePassword:(current:string,next:string)=>Promise<void>;deleteAccount:()=>Promise<void>;deleteRoom:(id:string)=>Promise<void>
  addHabit:(room:string,h:NewHabit)=>Promise<void>;editHabit:(id:string,p:Record<string,unknown>)=>Promise<void>;unarchiveHabit:(id:string)=>Promise<void>;deleteHabit:(id:string)=>Promise<void>}
const Ctx=createContext<S>(null!)
export const StoreProvider=({children}:{children:ReactNode})=>{
  const [ready,setReady]=useState(false),[me,setMe]=useState<User|null>(null),[rooms,setRooms]=useState<Room[]>([]),[ticks,setTicks]=useState<Ticks>({}),[counted,setCounted]=useState<Record<string,boolean>>({}),[hist,setHist]=useState<Hist>({rooms:[],habits:[],done:new Set()}),[notifs,setNotifs]=useState<Notif[]>([]),[social,setSocial]=useState<Social>({followers:0,following:0,requests:[]}),timer=useRef(0),[perr,setPerr]=useState(''),okName=useRef('') // okName: the username the server has
  const refreshSocial=useCallback(async()=>{try{setSocial(await api<Social>('GET','/me/social'))}catch{/* offline: keep the old numbers */}},[])
  const load=useCallback(async(uid:string)=>{
    const rs=(await api<ApiRoom[]>('GET','/rooms')).map(r=>toRoom(r,uid)).sort((a,b)=>a.createdAt-b.createdAt),t:Ticks={} // oldest room first
    await Promise.all(rs.map(async r=>{const d=await api<{checkins:{habit_id:string;user_id:string}[]}>('GET',`/rooms/${r.id}/checkins?from=${TODAY_ISO}&to=${TODAY_ISO}`)
      d.checkins.forEach(c=>{const p=r.memberIds.indexOf(c.user_id);if(p>=0)t[`${r.id}:${c.habit_id}:${p}`]=true})}))
    const hr=await api<{rooms:{room_id:string;name:string;joined_at:string;left_at:string|null;win_from:string;win_to:string|null;count_on_profile:number}[];habits:HHab[];done:[string,string][]}>('GET','/me/history')
    setHist({rooms:hr.rooms.map(r=>({id:r.room_id,name:r.name,count:!!r.count_on_profile,joined:r.joined_at,left:r.left_at,from:r.win_from,to:r.win_to})),habits:hr.habits,done:new Set(hr.done.map(d=>d[0]+':'+d[1]))})
    setCounted(Object.fromEntries(hr.rooms.map(r=>[r.room_id,!!r.count_on_profile])))
    setRooms(rs);setTicks(t);await refreshSocial()},[refreshSocial])
  useEffect(()=>{api<User>('GET','/me').then(async u=>{setMe(u);await load(u.id)}).catch(()=>{}).finally(()=>setReady(true))},[load])
  useEffect(()=>{okName.current=me?.username??''},[me?.id])
  const enter=async()=>{const u=await api<User>('GET','/me');setMe(u);await load(u.id)}
  const refresh=async()=>{if(me)await load(me.id)}
  const loadNotifs=useCallback(async()=>{try{setNotifs(await api<Notif[]>('GET','/notifications'));refreshSocial()}catch{/* offline: keep the old list */}},[refreshSocial])
  useEffect(()=>{if(!me){setNotifs([]);return}loadNotifs();const i=setInterval(loadNotifs,20000);addEventListener('focus',loadNotifs);return()=>{clearInterval(i);removeEventListener('focus',loadNotifs)}},[me?.id,loadNotifs])
  /** tick or untick MY box on a past day (only today or yesterday are accepted by the server); false = failed and reverted */
  /** a "once" habit: remember the day I ticked it (or forget it) so it leaves the list the next day without a reload */
  const markOnce=(hid:string,date:string,on:boolean)=>{if(me)setRooms(rs=>rs.map(r=>({...r,habits:r.habits.map(h=>{
    if(h.id!==hid)return h
    if(h.once)return {...h,done:on?{...h.done,[me.id]:date}:Object.fromEntries(Object.entries(h.done??{}).filter(([u])=>u!==me.id))}
    if(h.per){const cur=h.pticks?.[me.id]??[];return {...h,pticks:{...h.pticks,[me.id]:on?[...new Set([...cur,date])].sort():cur.filter(x=>x!==date)}}} // my ticks of the week / month goal
    return h})})))}
  const tickDay=async(hid:string,date:string)=>{const k=hid+':'+date,flip=()=>setHist(h=>{const d=new Set(h.done);if(!d.delete(k))d.add(k);return {...h,done:d}})
    const was=hist.done.has(k);flip();try{await api('POST',`/habits/${hid}/checkin`,{date});markOnce(hid,date,!was);return true}catch{flip();return false}}
  const readNotifs=()=>{if(!notifs.some(n=>!n.read_at))return;setNotifs(a=>a.map(n=>({...n,read_at:n.read_at||Date.now()})));api('POST','/notifications/read').catch(()=>{})}
  /** join request (a member answers), follow request (the account owner answers) or room invite (the invited user answers) */
  const answerNotif=async(n:Notif,d:'approve'|'reject')=>{const p=n.payload
    const url=n.type==='follow_request'?`/follow-requests/${p.user_id}/${d}`:n.type==='room_invite'?`/rooms/${p.room_id}/invite-response`:`/rooms/${p.room_id}/members/${p.user_id}/${d}`
    await api('POST',url,n.type==='room_invite'?{decision:d}:undefined).catch(()=>{});await Promise.all([loadNotifs(),refresh()])}
  const profile:Profile={name:me?.display_name??'',username:me?.username??'',color:me?.avatar_color??'#B52B70',visibility:me?.is_public===0?'private':'public',counted}
  const [saved,setSaved]=useState(false),run=useRef<(()=>Promise<void>)|null>(null)
  const setProfile=(p:Partial<Profile>)=>{
    if(p.counted){for(const [id,v] of Object.entries(p.counted))if(counted[id]!==v)api('PATCH',`/rooms/${id}/me`,{count_on_profile:v}).catch(()=>{});setCounted(p.counted)}
    if(!me)return
    const m:User={...me,...(p.name!==undefined?{display_name:p.name}:{}),...(p.username!==undefined?{username:p.username}:{}),...(p.color?{avatar_color:p.color}:{}),...(p.visibility?{is_public:p.visibility==='public'?1:0}:{})}
    if(p.username!==undefined)setPerr('')
    setMe(m);setSaved(false);clearTimeout(timer.current) // saved shortly after the last change
    run.current=async()=>{
      const send=(name?:string)=>api('PATCH','/me',{display_name:m.display_name,...(name?{username:name}:{}),avatar_color:m.avatar_color,is_public:m.is_public})
      try{await send(/^[a-zA-Z0-9._]{1,20}$/.test(m.username)?m.username:undefined);if(m.username)okName.current=m.username;setSaved(true)}
      catch(x){if((x as {code?:string}).code!=='username_taken')return // offline etc.: nothing to show
        setPerr('username_taken');setMe(c=>c&&c.username===m.username?{...c,username:okName.current}:c) // taken: back to the name that works, the rest still saves
        await send().catch(()=>{})}}
    timer.current=window.setTimeout(()=>{const f=run.current;run.current=null;f?.()},600)}
  /** Save button: send the pending change now */
  const flushProfile=async()=>{clearTimeout(timer.current);const f=run.current;run.current=null;if(f)await f();else setSaved(true)}
  const toggle=(k:string)=>{const [,hid,p]=k.split(':');if(p!=='0')return // only my own boxes
    const on=!ticks[k];setTicks(t=>({...t,[k]:!t[k]}));api('POST',`/habits/${hid}/checkin`,{date:TODAY_ISO}).then(()=>markOnce(hid,TODAY_ISO,on)).catch(()=>setTicks(t=>({...t,[k]:!t[k]})))}
  return <Ctx.Provider value={{ready,perr,saved,flushProfile,social,refreshSocial,me,hist,notifs,readNotifs,tickDay,answerNotif,profile,setProfile,rooms,ticks,toggle,
    login:async(username,password)=>{await api('POST','/login',{username,password});await enter()},
    signup:async(username,email,password)=>{await api('POST','/signup',{username,email,password});await enter()},
    logout:async()=>{await api('POST','/logout').catch(()=>{});setMe(null);setRooms([]);setTicks({});setSocial({followers:0,following:0,requests:[]});location.hash='login'},
    addRoom:async b=>{await api('POST','/rooms',b);await refresh()},
    editRoom:async(id,p)=>{await api('PATCH','/rooms/'+id,p);await refresh()},
    joinRoom:async b=>{const r=await api<{status:string}>('POST','/join',b);await refresh();return r.status},
    decide:async(room,user,d)=>{await api('POST',`/rooms/${room}/members/${user}/${d}`);await refresh()},
    changePassword:async(current,next)=>{await api('POST','/me/password',{current,next})},
    deleteAccount:async()=>{await api('POST','/me/delete');setMe(null);setRooms([]);setTicks({});location.hash='login'},
    renewInvite:id=>api<{code:string;token:string}>('POST',`/rooms/${id}/invite/renew`),
    removeMember:async(id,u)=>{await api('POST',`/rooms/${id}/remove/${u}`);await refresh()},
    transferAdmin:async(id,u)=>{await api('POST',`/rooms/${id}/transfer-admin`,{user:u});await refresh()},
    deleteArchived:async id=>{await api('POST',`/rooms/${id}/archive/delete`);await refresh()},
    leaveRoom:async id=>{await api('POST',`/rooms/${id}/leave`);await refresh()},
    deleteRoom:async id=>{await api('POST',`/rooms/${id}/delete`);await refresh()},
    addHabit:async(room,h)=>{await api('POST',`/rooms/${room}/habits`,h);await refresh()},
    editHabit:async(id,p)=>{await api('PATCH','/habits/'+id,p);await refresh()},
    unarchiveHabit:async id=>{await api('POST',`/habits/${id}/unarchive`);await refresh()},
    deleteHabit:async id=>{await api('POST',`/habits/${id}/delete`);await refresh()}}}>{children}</Ctx.Provider>
}
export const useStore=()=>useContext(Ctx)
/** ticks made today by everyone ÷ the boxes that exist today (see todayTotal: one per member and habit that counts for them) */
export const todayDone=(t:Ticks,r:Room)=>Array.from({length:size(r)},(_,p)=>todayHabits(r).filter(h=>applies(r,h,p,TODAY_S)&&t[tickKey(r,h,p)]).length).reduce((a,b)=>a+b,0)
export const mineDone=(t:Ticks,r:Room)=>mineHabits(r).filter(h=>t[tickKey(r,h,0)]).length

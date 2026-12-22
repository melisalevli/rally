import {Hono} from 'hono'
import type {Context,Next} from 'hono'
import {deleteCookie,getCookie,setCookie} from 'hono/cookie'
import {csrf} from 'hono/csrf'
import {hashPassword,inviteCode,randomToken,sha256,verifyPassword} from './auth'
import {sendReset} from './mail'
import type {MailEnv} from './mail'

type Env={Bindings:{DB:D1Database;ASSETS:Fetcher}&MailEnv;Variables:{uid:string}}
type C=Context<Env>
const app=new Hono<Env>()

// security headers on every response (API and static files)
app.use('*',async(c,next)=>{await next();c.header('X-Content-Type-Options','nosniff');c.header('X-Frame-Options','DENY');c.header('Referrer-Policy','no-referrer')})
app.use('/api/*',csrf()) // refuse cross-site form posts

const DATE=/^\d{4}-\d{2}-\d{2}$/,DAY=864e5
const addDays=(d:string,n:number)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10)
const wday=(d:string)=>(new Date(d+'T00:00:00Z').getUTCDay()+6)%7 // 0 Mon .. 6 Sun
const bad=(c:C,error:string,status:400|401|403|404|409|429=400)=>c.json({error},status)
/** The client sends its own local date (time zone comes from the device). Accept it only if it is within a day of UTC today. */
const clientToday=(s:unknown)=>typeof s==='string'&&DATE.test(s)&&Math.abs(Date.parse(s)-Date.parse(new Date().toISOString().slice(0,10)))<=DAY?s:null
const body=(c:C)=>c.req.json().catch(()=>({})) as Promise<Record<string,any>>

const normCode=(s:unknown)=>{const r=String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return r.slice(0,4)+'-'+r.slice(4)} // accepts abcd1234 or ABCD-1234

async function startSession(c:C,uid:string){
  const id=randomToken(),ttl=30*DAY
  await c.env.DB.prepare('INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)').bind(await sha256(id),uid,Date.now()+ttl).run()
  await c.env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(Date.now()).run()
  setCookie(c,'sid',id,{httpOnly:true,secure:c.req.url.startsWith('https'),sameSite:'Lax',path:'/',maxAge:ttl/1000})
}

const need=async(c:C,next:Next)=>{
  const sid=getCookie(c,'sid'),row=sid?await c.env.DB.prepare('SELECT user_id FROM sessions WHERE id=? AND expires_at>?').bind(await sha256(sid),Date.now()).first<{user_id:string}>():null
  if(!row)return c.json({error:'unauthorized'},401)
  // every signed-in write shares one per-user limit
  if(c.req.method!=='GET'&&c.req.method!=='HEAD'&&!await allow(c,'wr:'+row.user_id,120,6e4))return c.json({error:'rate_limited'},429)
  c.set('uid',row.user_id);await next()
}

const member=(c:C,room:string,uid:string)=>c.env.DB.prepare("SELECT role FROM room_members WHERE room_id=? AND user_id=? AND status='active'").bind(room,uid).first<{role:string}>()
/** Habit writes: any member in mutual mode, only the admin in managed mode. */
async function canEditHabits(c:C,room:string,uid:string){
  const m=await member(c,room,uid);if(!m)return false
  const r=await c.env.DB.prepare('SELECT mode FROM rooms WHERE id=?').bind(room).first<{mode:string}>()
  return r?.mode==='mutual'||m.role==='admin'
}
/** Denied: 404 for outsiders (never reveal that a room exists), 403 for members who lack the permission. */
const no=async(c:C,room:string)=>await member(c,room,c.get('uid'))?bad(c,'forbidden',403):bad(c,'not_found',404)
/** At most `max` calls per `ms` for this key (an IP or a user). One upsert; false = over the limit. */
async function allow(c:C,key:string,max:number,ms:number){
  const now=Date.now(),db=c.env.DB
  const r=await db.prepare('INSERT INTO rate_limits(key,n,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=CASE WHEN reset_at<? THEN 1 ELSE n+1 END,reset_at=CASE WHEN reset_at<? THEN ? ELSE reset_at END RETURNING n').bind(key,now+ms,now,now,now+ms).first<{n:number}>()
  if(Math.random()<.01)await db.prepare('DELETE FROM rate_limits WHERE reset_at<?').bind(now).run() // tidy up now and then
  return (r?.n??1)<=max
}
const ip=(c:C)=>c.req.header('cf-connecting-ip')||'local'
const limited=(c:C)=>bad(c,'rate_limited',429)
const maskOk=(n:unknown)=>Number.isInteger(n)&&(n as number)>=1&&(n as number)<=127
const catOk=(n:unknown)=>n==null||(Number.isInteger(n)&&(n as number)>=0&&(n as number)<=11)
/** A member's tracking window: the days on which habits count for them, [from, to). `from` is track_from or the join day; `to` is the earlier of track_to and left_at (null = open).
-  A managed-room admin never ticks, so theirs is empty until the role changes hands (see /transfer-admin). SQL fragments for a room_members row aliased m. */
const WIN_FROM='COALESCE(m.track_from,m.joined_at)',WIN_TO='(CASE WHEN m.track_to IS NULL THEN m.left_at WHEN m.left_at IS NULL THEN m.track_to ELSE MIN(m.track_to,m.left_at) END)'
/** a habit counts for member m only if it is for everybody or names them (managed rooms) */
const ASSIGNED_TO_ME='(h.assigned_to IS NULL OR EXISTS (SELECT 1 FROM json_each(h.assigned_to) j WHERE j.value=m.user_id))'
const inWin=(date:string,w:{f:string|null;t:string|null})=>!!w.f&&date>=w.f&&(!w.t||date<w.t)
/** habits.assigned_to is a JSON array of user ids; NULL = every non-admin member */
const parseAssign=(s:string|null)=>{try{const a=s?JSON.parse(s):null;return Array.isArray(a)?a as string[]:null}catch{return null}}
const habView=(h:any)=>({...h,assigned_to:parseAssign(h.assigned_to)})
/** An archived habit is the LAST version of its origin (no newer row took over: edits leave a successor behind, unarchiving a normal habit adds one). SQL fragment for a habits row aliased h. */
const LAST_VERSION='NOT EXISTS (SELECT 1 FROM habits n WHERE n.origin_id=h.origin_id AND n.id!=h.id AND n.valid_from>=h.archived_at)'
/** "X a week" / "Y a month": per is 'week' or 'month' with a whole target (week 1..7, month 1..31); it excludes "once" and weekdays. No per means no target either. */
const perOk=(per:unknown,target:unknown,once:unknown)=>per==null?target==null:((per==='week'||per==='month')&&Number.isInteger(target)&&(target as number)>=1&&(target as number)<=(per==='week'?7:31)&&!once)
/** the calendar week (Monday..Sunday) or month a date belongs to, as [first day, last day] */
const periodOf=(d:string,per:string):[string,string]=>{if(per==='week'){const s=addDays(d,-wday(d));return [s,addDays(s,6)]}const y=+d.slice(0,4),m=+d.slice(5,7);return [d.slice(0,8)+'01',new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)]}
const onceOk=(v:unknown)=>v==null||typeof v==='boolean' // "once": the habit has no weekdays, it stays on the list until it is ticked
/** Validate an assignment from a client. undefined/null = everyone. Otherwise 1+ distinct active non-admin members of a managed room.
-  Returns what to store (JSON, or null when it names everybody, so later joiners get the task too) or false when invalid. */
async function assignOf(db:D1Database,room:string,v:unknown):Promise<string|null|false>{
  if(v==null)return null
  if(!Array.isArray(v)||!v.length||v.length>200||v.some(x=>typeof x!=='string'))return false
  const ids=[...new Set(v as string[])],r=await db.prepare('SELECT mode FROM rooms WHERE id=?').bind(room).first<{mode:string}>()
  if(r?.mode!=='managed')return false
  const rows=(await db.prepare("SELECT user_id FROM room_members WHERE room_id=? AND status='active' AND role='member'").bind(room).all<{user_id:string}>()).results.map(x=>x.user_id)
  if(ids.some(i=>!rows.includes(i)))return false
  return ids.length===rows.length?null:JSON.stringify(ids.sort())
}

// ---------- auth ----------
app.post('/api/signup',async c=>{
  if(!await allow(c,'su:'+ip(c),5,36e5))return limited(c)
  const {username,email,password}=await body(c)
  if(!/^[a-zA-Z0-9._]{1,20}$/.test(username||''))return bad(c,'invalid_username')
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email||''))return bad(c,'invalid_email')
  if(typeof password!=='string'||password.length<8)return bad(c,'weak_password')
  if(password.length>128)return bad(c,'long_password')
  const id=crypto.randomUUID(),db=c.env.DB,mail=email.toLowerCase()
  if(await db.prepare('SELECT 1 FROM users WHERE username=?').bind(username).first())return bad(c,'username_taken',409) // usernames ignore case
  if(await db.prepare('SELECT 1 FROM users WHERE email=?').bind(mail).first())return bad(c,'email_taken',409)
  try{await db.prepare('INSERT INTO users(id,username,email,password_hash,display_name,created_at) VALUES(?,?,?,?,?,?)').bind(id,username,mail,await hashPassword(password),username,Date.now()).run()}
  catch{return bad(c,'taken',409)} // someone signed up with the same name or email a moment ago
  await startSession(c,id);return c.json({id,username})
})

app.post('/api/login',async c=>{
  if(!await allow(c,'li:'+ip(c),20,9e5))return limited(c)
  const {username,password}=await body(c)
  // also limit per account, so guessing from many addresses is slowed too
  if(typeof username==='string'&&username.length<=20&&!await allow(c,'liu:'+username.toLowerCase(),10,9e5))return limited(c)
  const u=typeof username==='string'&&typeof password==='string'&&password.length<=128?await c.env.DB.prepare('SELECT id,password_hash FROM users WHERE username=?').bind(username).first<{id:string;password_hash:string}>():null
  if(!u||!await verifyPassword(password,u.password_hash))return bad(c,'invalid_credentials',401)
  await startSession(c,u.id);return c.json({id:u.id})
})

// ---------- forgotten password ----------
/** Always answers the same, so nobody can learn which emails have an account. The mail is sent after the response, so timing does not tell either. */
app.post('/api/password/forgot',async c=>{
  if(!await allow(c,'fp:'+ip(c),5,36e5))return limited(c)
  const b=await body(c),email=typeof b.email==='string'?b.email.trim().toLowerCase():''
  if(email.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return bad(c,'invalid_email')
  const env=c.env,db=env.DB
  if(!env.BREVO_API_KEY||!env.MAIL_FROM||!env.APP_URL){console.error('password reset: mail is not configured');return c.json({ok:true})}
  const job=(async()=>{
    const u=await db.prepare('SELECT id,username FROM users WHERE email=?').bind(email).first<{id:string;username:string}>()
    // at most 3 mails per account per hour, and 280 per day in total (Brevo's free plan allows 300)
    if(!u||!await allow(c,'fpu:'+u.id,3,36e5)||!await allow(c,'fp:all',280,DAY))return
    const token=randomToken()
    await db.batch([db.prepare('DELETE FROM password_resets WHERE expires_at<?').bind(Date.now()),
      db.prepare('INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await sha256(token),u.id,Date.now()+18e5)])
    await sendReset(env,email,u.username,token,b.lang)
  })().catch(e=>console.error('password reset:',e))
  try{c.executionCtx.waitUntil(job)}catch{await job} // no execution context in the Node tests
  return c.json({ok:true})
})

app.post('/api/password/reset',async c=>{
  if(!await allow(c,'rp:'+ip(c),10,36e5))return limited(c)
  const {token,password}=await body(c),db=c.env.DB
  if(typeof password!=='string'||password.length<8)return bad(c,'weak_password')
  if(password.length>128)return bad(c,'long_password')
  // deleting and reading in one statement: a link can only be used once
  const row=typeof token==='string'&&token.length===64?await db.prepare('DELETE FROM password_resets WHERE token_hash=? AND expires_at>? RETURNING user_id').bind(await sha256(token),Date.now()).first<{user_id:string}>():null
  if(!row)return bad(c,'invalid_reset')
  await db.batch([db.prepare('UPDATE users SET password_hash=? WHERE id=?').bind(await hashPassword(password),row.user_id),
    db.prepare('DELETE FROM sessions WHERE user_id=?').bind(row.user_id),db.prepare('DELETE FROM password_resets WHERE user_id=?').bind(row.user_id)])
  deleteCookie(c,'sid',{path:'/'});return c.json({ok:true})
})

app.post('/api/logout',async c=>{
  const sid=getCookie(c,'sid');if(sid)await c.env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(await sha256(sid)).run()
  deleteCookie(c,'sid',{path:'/'});return c.json({ok:true})
})

app.get('/api/me',need,async c=>c.json(await c.env.DB.prepare('SELECT id,username,display_name,avatar_color,is_public,email,created_at FROM users WHERE id=?').bind(c.get('uid')).first()))

app.patch('/api/me',need,async c=>{
  const b=await body(c),f:string[]=[],v:unknown[]=[]
  if(typeof b.display_name==='string'&&b.display_name.trim()){f.push('display_name=?');v.push(b.display_name.trim().slice(0,40))}
  if(typeof b.avatar_color==='string'&&/^#[0-9a-fA-F]{6}$/.test(b.avatar_color)){f.push('avatar_color=?');v.push(b.avatar_color)}
  if(b.is_public===0||b.is_public===1){f.push('is_public=?');v.push(b.is_public)}
  if(typeof b.username==='string'){if(!/^[a-zA-Z0-9._]{1,20}$/.test(b.username))return bad(c,'invalid_username')
    if(await c.env.DB.prepare('SELECT 1 FROM users WHERE username=? AND id!=?').bind(b.username,c.get('uid')).first())return bad(c,'username_taken',409)
    f.push('username=?');v.push(b.username)}
  if(!f.length)return c.json({ok:true})
  try{await c.env.DB.prepare(`UPDATE users SET ${f.join(',')} WHERE id=?`).bind(...v,c.get('uid')).run()}catch{return bad(c,'username_taken',409)}
  return c.json({ok:true})
})

app.patch('/api/rooms/:id',need,async c=>{ // name, icon and icon colours: mutual = any member, managed = admin
  const id=c.req.param('id')!
  const b=await body(c),f:string[]=[],v:unknown[]=[]
  if(b.name!==undefined){const n=String(b.name).trim().slice(0,40);if(!n)return bad(c,'invalid_room');f.push('name=?');v.push(n)}
  if(b.icon===0||b.icon===1||b.icon===2){f.push('icon=?');v.push(b.icon)}
  if(Array.isArray(b.icon_colors)&&b.icon_colors.length===2&&b.icon_colors.every((x:unknown)=>typeof x==='string'&&/^#[0-9a-fA-F]{6}$/.test(x))){f.push('icon_colors=?');v.push(JSON.stringify(b.icon_colors))}
  if(!f.length)return c.json({ok:true})
  if(!await canEditHabits(c,id,c.get('uid')))return no(c,id)
  await c.env.DB.prepare(`UPDATE rooms SET ${f.join(',')} WHERE id=?`).bind(...v,id).run();return c.json({ok:true})
})

// ---------- rooms ----------
async function roomViews(db:D1Database,ids:string[],viewer:string){
  if(!ids.length)return []
  const hide=await blockedWith(db,viewer) // blocked in either direction: as if they were not a member
  const q=ids.map(()=>'?').join(',')
  const [rooms,mem,hab,pen]=await Promise.all([
    db.prepare(`SELECT * FROM rooms WHERE id IN (${q})`).bind(...ids).all<any>(),
    db.prepare(`SELECT m.room_id,m.user_id,m.role,m.track_from,m.track_to,u.username,u.display_name,u.avatar_color FROM room_members m JOIN users u ON u.id=m.user_id WHERE m.room_id IN (${q}) AND m.status='active' ORDER BY m.joined_at`).bind(...ids).all<any>(),
    db.prepare(`SELECT * FROM habits h WHERE room_id IN (${q}) AND (archived_at IS NULL OR ${LAST_VERSION}) ORDER BY (SELECT MIN(o.rowid) FROM habits o WHERE o.origin_id=h.origin_id),h.rowid`).bind(...ids).all<any>(),
    db.prepare(`SELECT m.room_id,m.user_id,u.display_name FROM room_members m JOIN users u ON u.id=m.user_id WHERE m.room_id IN (${q}) AND m.status='pending'`).bind(...ids).all<any>()])
  const onceIds=hab.results.filter(h=>h.once&&!h.archived_at).map(h=>h.id) // who finished which "once" habit, and on which day (they leave the list the day after)
  const fin=onceIds.length?(await db.prepare(`SELECT habit_id,user_id,MIN(date) AS date FROM checkins WHERE habit_id IN (${onceIds.map(()=>'?').join(',')}) GROUP BY habit_id,user_id`).bind(...onceIds).all<any>()).results:[]
  const perIds=hab.results.filter(h=>h.per&&!h.archived_at).map(h=>h.id) // "X a week / Y a month": every tick of the last 62 days (enough for the period of yesterday and of today), per member
  const pt=perIds.length?(await db.prepare(`SELECT habit_id,user_id,date FROM checkins WHERE habit_id IN (${perIds.map(()=>'?').join(',')}) AND date>=? ORDER BY date`).bind(...perIds,addDays(new Date().toISOString().slice(0,10),-62)).all<any>()).results:[]
  const ptOf=(h:any)=>{const o:Record<string,string[]>={};for(const k of pt)if(k.habit_id===h.id&&!hide.has(k.user_id))(o[k.user_id]??=[]).push(k.date);return o}
  const withDone=(h:any)=>({...habView(h),once:!!h.once,done:Object.fromEntries(fin.filter(f=>f.habit_id===h.id&&!hide.has(f.user_id)).map(f=>[f.user_id,f.date])),...(h.per&&!h.archived_at?{pticks:ptOf(h)}:{})})
  return rooms.results.map(r=>({...r,icon_colors:r.icon_colors?JSON.parse(r.icon_colors):null,members:mem.results.filter(m=>m.room_id===r.id&&!hide.has(m.user_id)),habits:hab.results.filter(h=>h.room_id===r.id&&!h.archived_at).map(withDone),archived_habits:hab.results.filter(h=>h.room_id===r.id&&h.archived_at).map(withDone),pending:pen.results.filter(m=>m.room_id===r.id&&!hide.has(m.user_id))}))
}

app.get('/api/rooms',need,async c=>{
  const ids=(await c.env.DB.prepare("SELECT room_id FROM room_members WHERE user_id=? AND status='active'").bind(c.get('uid')).all<{room_id:string}>()).results.map(r=>r.room_id)
  return c.json(await roomViews(c.env.DB,ids,c.get('uid')))
})

app.get('/api/rooms/:id',need,async c=>{
  const id=c.req.param('id')!
  if(!await member(c,id,c.get('uid')))return bad(c,'not_found',404)
  return c.json((await roomViews(c.env.DB,[id],c.get('uid')))[0])
})

app.post('/api/rooms',need,async c=>{
  const b=await body(c),uid=c.get('uid'),today=clientToday(b.today)
  if(!today)return bad(c,'bad_date')
  const name=String(b.name||'').trim().slice(0,40),mode=b.mode,habits=Array.isArray(b.habits)?b.habits.slice(0,30):[]
  if(!name||(mode!=='mutual'&&mode!=='managed'))return bad(c,'invalid_room')
  for(const h of habits)if(!String(h.title||'').trim()||!catOk(h.category)||(h.days!=null&&!maskOk(h.days))||!onceOk(h.once)||!perOk(h.per,h.target,h.once))return bad(c,'invalid_habit')
  const id=crypto.randomUUID(),db=c.env.DB
  await db.batch([
    db.prepare('INSERT INTO rooms(id,name,icon,mode,created_by,created_at) VALUES(?,?,?,?,?,?)').bind(id,name,[0,1,2].includes(b.icon)?b.icon:0,mode,uid,Date.now()),
    // in managed mode the creator holds the admin role (until a friend takes it over)
    db.prepare("INSERT INTO room_members(room_id,user_id,role,joined_at,track_to,status) VALUES(?,?,?,?,?, 'active')").bind(id,uid,mode==='managed'?'admin':'member',today,mode==='managed'?today:null),
    db.prepare('INSERT INTO invites(id,room_id,code,token,created_by) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,inviteCode(),randomToken(16),uid),
    ...habits.map((h:any)=>{const hid=crypto.randomUUID();return db.prepare('INSERT INTO habits(id,room_id,origin_id,title,category,days,once,per,target,valid_from) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(hid,id,hid,String(h.title).trim().slice(0,80),h.category??null,h.once||h.per?127:h.days??127,h.once?1:0,h.per??null,h.per?h.target:null,today)})])
  return c.json((await roomViews(db,[id],uid))[0],201)
})

app.post('/api/me/password',need,async c=>{ // change password; every other session of mine is signed out
  const b=await body(c),uid=c.get('uid'),db=c.env.DB
  if(!await allow(c,'pw:'+uid,5,9e5))return limited(c)
  if(typeof b.next!=='string'||b.next.length<8)return bad(c,'weak_password')
  if(b.next.length>128)return bad(c,'long_password')
  const u=typeof b.current==='string'&&b.current.length<=128?await db.prepare('SELECT password_hash FROM users WHERE id=?').bind(uid).first<{password_hash:string}>():null
  if(!u||!await verifyPassword(b.current,u.password_hash))return bad(c,'wrong_password',403)
  await db.batch([db.prepare('UPDATE users SET password_hash=? WHERE id=?').bind(await hashPassword(b.next),uid),
    db.prepare('DELETE FROM sessions WHERE user_id=? AND id!=?').bind(uid,await sha256(getCookie(c,'sid')||'')),
    db.prepare('DELETE FROM password_resets WHERE user_id=?').bind(uid)])
  return c.json({ok:true})
})

/** Delete my account and everything of mine. Rooms nobody else belongs to are erased; in the others my ticks and membership go and the room keeps its other members. */
app.post('/api/me/delete',need,async c=>{
  const uid=c.get('uid'),db=c.env.DB,today=clientToday((await body(c)).today)||new Date().toISOString().slice(0,10)
  const mine=(await db.prepare('SELECT room_id FROM room_members WHERE user_id=?').bind(uid).all<{room_id:string}>()).results
  const st=[db.prepare('DELETE FROM checkins WHERE user_id=?').bind(uid)]
  // a managed room must not be left without an admin: the longest-standing active member takes over (this uses up the one-time transfer)
  const adminOf=(await db.prepare("SELECT m.room_id FROM room_members m JOIN rooms r ON r.id=m.room_id WHERE m.user_id=? AND m.role='admin' AND m.status='active' AND r.mode='managed'").bind(uid).all<{room_id:string}>()).results
  for(const {room_id} of adminOf){
    const next=await db.prepare("SELECT user_id FROM room_members WHERE room_id=? AND user_id!=? AND status='active' ORDER BY joined_at,rowid LIMIT 1").bind(room_id,uid).first<{user_id:string}>()
    if(next)st.push(db.prepare("UPDATE room_members SET role='admin',track_to=? WHERE room_id=? AND user_id=?").bind(today,room_id,next.user_id),db.prepare('UPDATE rooms SET admin_transferred=1 WHERE id=?').bind(room_id))}
  for(const {room_id} of mine){
    const n=await db.prepare('SELECT COUNT(*) AS n FROM room_members WHERE room_id=? AND user_id!=?').bind(room_id,uid).first<{n:number}>()
    if(!n||n.n===0)st.push(db.prepare('DELETE FROM checkins WHERE habit_id IN (SELECT id FROM habits WHERE room_id=?)').bind(room_id),db.prepare('DELETE FROM habits WHERE room_id=?').bind(room_id),
      db.prepare('DELETE FROM invites WHERE room_id=?').bind(room_id),db.prepare('DELETE FROM room_members WHERE room_id=?').bind(room_id),db.prepare('DELETE FROM rooms WHERE id=?').bind(room_id))}
  st.push(db.prepare('DELETE FROM room_members WHERE user_id=?').bind(uid),
    db.prepare('UPDATE rooms SET created_by=(SELECT m.user_id FROM room_members m WHERE m.room_id=rooms.id LIMIT 1) WHERE created_by=?').bind(uid),
    db.prepare('UPDATE invites SET created_by=(SELECT m.user_id FROM room_members m WHERE m.room_id=invites.room_id LIMIT 1) WHERE created_by=?').bind(uid),
    db.prepare('DELETE FROM sessions WHERE user_id=?').bind(uid),db.prepare('DELETE FROM password_resets WHERE user_id=?').bind(uid),db.prepare('DELETE FROM follows WHERE follower_id=? OR followee_id=?').bind(uid,uid),
    db.prepare('DELETE FROM room_invites_direct WHERE from_user=? OR to_user=?').bind(uid,uid),db.prepare('DELETE FROM blocks WHERE user_id=? OR blocked_user_id=?').bind(uid,uid),
    db.prepare('DELETE FROM notifications WHERE user_id=?').bind(uid),db.prepare('DELETE FROM users WHERE id=?').bind(uid))
  await db.batch(st);deleteCookie(c,'sid',{path:'/'});return c.json({ok:true})
})

app.get('/api/notifications',need,async c=>{
  await c.env.DB.prepare("DELETE FROM notifications WHERE user_id=? AND type='followed' AND created_at<?").bind(c.get('uid'),Date.now()-30*864e5).run() // "followed you" is only news for a month
  const rows=(await c.env.DB.prepare('SELECT id,type,payload,read_at,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50').bind(c.get('uid')).all<any>()).results
  const out=rows.map(r=>({...r,payload:JSON.parse(r.payload)}))
  // the payload is only a snapshot: show the person's and the room's names as they are now
  const ids=(k:string)=>[...new Set<string>(out.map(r=>r.payload[k]).filter(Boolean))],ph=(a:string[])=>a.map(()=>'?').join(',')
  const uids=ids('user_id'),rids=ids('room_id'),db=c.env.DB
  const [us,rs]=await Promise.all([uids.length?db.prepare(`SELECT id,username,display_name,avatar_color FROM users WHERE id IN (${ph(uids)})`).bind(...uids).all<any>():{results:[] as any[]},
    rids.length?db.prepare(`SELECT id,name FROM rooms WHERE id IN (${ph(rids)})`).bind(...rids).all<any>():{results:[] as any[]}])
  for(const r of out){
    const u=us.results.find(x=>x.id===r.payload.user_id),m=rs.results.find(x=>x.id===r.payload.room_id)
    if(u){r.payload.username=u.username;r.payload.display_name=u.display_name;r.payload.avatar_color=u.avatar_color}
    if(m)r.payload.room_name=m.name}
  return c.json(out)
})

app.post('/api/notifications/read',need,async c=>{await c.env.DB.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').bind(Date.now(),c.get('uid')).run();return c.json({ok:true})})

app.get('/api/me/history',need,async c=>{ // everything the Profile page needs, my own rows only (active and archived rooms)
  const uid=c.get('uid'),db=c.env.DB
  const [mem,habits,done]=await Promise.all([
    db.prepare(`SELECT m.room_id,m.joined_at,m.left_at,${WIN_FROM} AS win_from,${WIN_TO} AS win_to,m.count_on_profile,r.name FROM room_members m JOIN rooms r ON r.id=m.room_id WHERE m.user_id=? AND m.status IN ('active','archived') AND m.joined_at IS NOT NULL`).bind(uid).all(),
    db.prepare(`SELECT h.id,h.room_id,h.origin_id,h.title,h.category,h.days,h.once,h.per,h.target,h.valid_from,h.archived_at FROM habits h JOIN room_members m ON m.room_id=h.room_id AND m.user_id=? AND m.status IN ('active','archived') WHERE ${ASSIGNED_TO_ME}`).bind(uid).all(),
    db.prepare('SELECT habit_id,date FROM checkins WHERE user_id=?').bind(uid).all<{habit_id:string;date:string}>()])
  return c.json({rooms:mem.results,habits:habits.results,done:done.results.map(d=>[d.habit_id,d.date])})
})

app.patch('/api/rooms/:id/me',need,async c=>{ // "count this room on my profile"
  const room=c.req.param('id')!
  const b=await body(c)
  if(typeof b.count_on_profile!=='boolean')return bad(c,'bad_request')
  await c.env.DB.prepare("UPDATE room_members SET count_on_profile=? WHERE room_id=? AND user_id=? AND status IN ('active','archived')").bind(b.count_on_profile?1:0,room,c.get('uid')).run()
  return c.json({ok:true})
})

app.post('/api/rooms/:id/invite/renew',need,async c=>{ // new code and link; the old ones stop working. mutual: any member, managed: admin
  const room=c.req.param('id')!
  if(!await canEditHabits(c,room,c.get('uid')))return no(c,room)
  const code=inviteCode(),token=randomToken(16)
  await c.env.DB.prepare('UPDATE invites SET code=?,token=? WHERE room_id=?').bind(code,token,room).run()
  return c.json({code,token})
})

app.post('/api/rooms/:id/remove/:user',need,async c=>{ // same code path as leaving: the member's copy moves to their own archive
  const room=c.req.param('id')!,target=c.req.param('user')!,today=clientToday((await body(c)).today),db=c.env.DB
  if(!today)return bad(c,'bad_date')
  if(target===c.get('uid')||!await canEditHabits(c,room,c.get('uid')))return no(c,room) // mutual: any member, managed: admin
  const t=await db.prepare("SELECT role FROM room_members WHERE room_id=? AND user_id=? AND status='active'").bind(room,target).first<{role:string}>()
  if(!t)return bad(c,'not_found',404)
  if(t.role==='admin')return bad(c,'forbidden',403) // the admin cannot be removed
  await db.prepare("UPDATE room_members SET status='archived',left_at=? WHERE room_id=? AND user_id=?").bind(today,room,target).run()
  // new code and link, so the removed person cannot come back with the old ones
  await db.prepare('UPDATE invites SET code=?,token=? WHERE room_id=?').bind(inviteCode(),randomToken(16),room).run()
  return c.json({ok:true})
})

// ---------- managed rooms: one-time admin transfer ----------
/** The admin hands the role to another active member, once. From that day the old admin's habits count for them like anyone else's, and the new admin's stop counting. */
app.post('/api/rooms/:id/transfer-admin',need,async c=>{
  const room=c.req.param('id')!,b=await body(c),today=clientToday(b.today),uid=c.get('uid'),db=c.env.DB,target=String(b.user||'')
  if(!today)return bad(c,'bad_date')
  const m=await member(c,room,uid);if(!m)return bad(c,'not_found',404)
  const r=await db.prepare('SELECT mode,admin_transferred FROM rooms WHERE id=?').bind(room).first<{mode:string;admin_transferred:number}>()
  if(r?.mode!=='managed'||m.role!=='admin')return bad(c,'forbidden',403)
  if(r.admin_transferred)return bad(c,'transfer_used',409)
  const t=target===uid?null:await member(c,room,target)
  if(!t||t.role==='admin'||await isBlocked(db,uid,target))return bad(c,'not_found',404)
  await db.batch([
    db.prepare("UPDATE room_members SET role='member',track_from=?,track_to=NULL WHERE room_id=? AND user_id=?").bind(today,room,uid),
    db.prepare("UPDATE room_members SET role='admin',track_to=? WHERE room_id=? AND user_id=?").bind(today,room,target),
    db.prepare('UPDATE rooms SET admin_transferred=1 WHERE id=?').bind(room)])
  return c.json({ok:true})
})

// ---------- leave / delete (one code path: the affected members' status becomes archived, left_at set) ----------
app.post('/api/rooms/:id/leave',need,async c=>{
  const today=clientToday((await body(c)).today),room=c.req.param('id')!,uid=c.get('uid')
  if(!today)return bad(c,'bad_date')
  const m=await member(c,room,uid);if(!m)return bad(c,'not_found',404)
  if(m.role==='admin'){ // a managed room needs its admin: hand the role over first (or delete the room)
    const others=await c.env.DB.prepare("SELECT 1 FROM room_members WHERE room_id=? AND user_id!=? AND status='active' LIMIT 1").bind(room,uid).first()
    if(others)return bad(c,'admin_must_transfer',409)}
  await c.env.DB.prepare("UPDATE room_members SET status='archived',left_at=? WHERE room_id=? AND user_id=?").bind(today,room,uid).run()
  return c.json({ok:true})
})

app.post('/api/rooms/:id/delete',need,async c=>{ // mutual: any member, managed: admin only. Every active member's copy moves to their own archive.
  const today=clientToday((await body(c)).today),room=c.req.param('id')!,db=c.env.DB
  if(!today)return bad(c,'bad_date')
  const m=await member(c,room,c.get('uid'));if(!m)return bad(c,'not_found',404)
  const r=await db.prepare('SELECT mode FROM rooms WHERE id=?').bind(room).first<{mode:string}>()
  if(r?.mode==='managed'&&m.role!=='admin')return bad(c,'forbidden',403)
  await db.batch([db.prepare("UPDATE room_members SET status='archived',left_at=? WHERE room_id=? AND status='active'").bind(today,room),
    db.prepare("DELETE FROM room_members WHERE room_id=? AND status='pending'").bind(room)])
  return c.json({ok:true})
})

/** Delete an archived room from MY archive: my check-ins and my membership go; when nobody is left, the room, habits and invites are erased too. */
app.post('/api/rooms/:id/archive/delete',need,async c=>{
  const room=c.req.param('id')!,uid=c.get('uid'),db=c.env.DB
  if(!await db.prepare("SELECT 1 FROM room_members WHERE room_id=? AND user_id=? AND status='archived'").bind(room,uid).first())return bad(c,'not_found',404)
  await db.batch([db.prepare('DELETE FROM checkins WHERE user_id=? AND habit_id IN (SELECT id FROM habits WHERE room_id=?)').bind(uid,room),db.prepare('DELETE FROM room_members WHERE room_id=? AND user_id=?').bind(room,uid)])
  const rest=await db.prepare('SELECT COUNT(*) AS n FROM room_members WHERE room_id=?').bind(room).first<{n:number}>()
  if(!rest||rest.n===0)await db.batch([db.prepare('DELETE FROM checkins WHERE habit_id IN (SELECT id FROM habits WHERE room_id=?)').bind(room),db.prepare('DELETE FROM habits WHERE room_id=?').bind(room),db.prepare('DELETE FROM invites WHERE room_id=?').bind(room),db.prepare('DELETE FROM rooms WHERE id=?').bind(room)])
  return c.json({ok:true})
})

// ---------- habits (versioned) ----------
app.post('/api/rooms/:id/habits',need,async c=>{
  const b=await body(c),room=c.req.param('id')!,today=clientToday(b.today),title=String(b.title||'').trim().slice(0,80)
  if(!today||!title||!catOk(b.category)||(b.days!=null&&!maskOk(b.days))||!onceOk(b.once)||!perOk(b.per,b.target,b.once))return bad(c,'invalid_habit')
  if(!await canEditHabits(c,room,c.get('uid')))return no(c,room)
  const as=await assignOf(c.env.DB,room,b.assigned_to);if(as===false)return bad(c,'invalid_assign')
  const id=crypto.randomUUID()
  await c.env.DB.prepare('INSERT INTO habits(id,room_id,origin_id,title,category,days,once,per,target,assigned_to,valid_from) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,room,id,title,b.category??null,b.once||b.per?127:b.days??127,b.once?1:0,b.per??null,b.per?b.target:null,as,today).run()
  return c.json({id},201)
})

app.patch('/api/habits/:id',need,async c=>{
  const b=await body(c),today=clientToday(b.today),db=c.env.DB
  if(!today)return bad(c,'bad_date')
  const h=await db.prepare('SELECT * FROM habits WHERE id=? AND archived_at IS NULL').bind(c.req.param('id')!).first<any>()
  if(!h)return bad(c,'not_found',404)
  if(!await canEditHabits(c,h.room_id,c.get('uid')))return no(c,h.room_id)
  if(b.archived===true){await db.prepare('UPDATE habits SET archived_at=? WHERE id=?').bind(today,h.id).run();return c.json({ok:true})}
  if(!onceOk(b.once))return bad(c,'invalid_habit')
  const once=b.once===undefined?h.once:b.once?1:0,per=b.per===undefined?h.per:b.per,target=b.target===undefined?h.target:b.target,title=String(b.title??h.title).trim().slice(0,80),category=b.category===undefined?h.category:b.category,days=once||per?127:b.days??(h.once||h.per?127:h.days)
  if(!title||!catOk(category)||!maskOk(days)||!perOk(per,per?target:null,once))return bad(c,'invalid_habit')
  const as=b.assigned_to===undefined?h.assigned_to:await assignOf(db,h.room_id,b.assigned_to);if(as===false)return bad(c,'invalid_assign')
  const tg=per?target:null
  if(title===h.title&&category===h.category&&days===h.days&&once===h.once&&per===h.per&&tg===h.target&&as===h.assigned_to)return c.json({id:h.id})
  if(h.valid_from===today||(h.once&&once)||(h.per&&per===h.per)){ // same-day edit, or a "once" / "X a week" habit that stays what it is (no weekday history): change in place so ticks keep their habit
    await db.prepare('UPDATE habits SET title=?,category=?,days=?,once=?,per=?,target=?,assigned_to=? WHERE id=?').bind(title,category,days,once,per??null,tg,as,h.id).run();return c.json({id:h.id})}
  const id=crypto.randomUUID()
  await db.batch([db.prepare('UPDATE habits SET archived_at=? WHERE id=?').bind(today,h.id),
    db.prepare('INSERT INTO habits(id,room_id,origin_id,title,category,days,once,per,target,assigned_to,valid_from) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,h.room_id,h.origin_id,title,category,days,once,per??null,tg,as,today)])
  return c.json({id})
})
/** Take an archived habit back. A normal habit gets a fresh version from today (the days it was archived stay out of the statistics); a "once" habit simply comes back. */
app.post('/api/habits/:id/unarchive',need,async c=>{
  const today=clientToday((await body(c)).today),db=c.env.DB
  if(!today)return bad(c,'bad_date')
  const h=await db.prepare(`SELECT * FROM habits h WHERE id=? AND archived_at IS NOT NULL AND ${LAST_VERSION}`).bind(c.req.param('id')!).first<any>()
  if(!h)return bad(c,'not_found',404)
  if(!await canEditHabits(c,h.room_id,c.get('uid')))return no(c,h.room_id)
  if(h.once||h.per){await db.prepare('UPDATE habits SET archived_at=NULL WHERE id=?').bind(h.id).run();return c.json({id:h.id})}
  const id=crypto.randomUUID()
  await db.prepare('INSERT INTO habits(id,room_id,origin_id,title,category,days,once,assigned_to,valid_from) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,h.room_id,h.origin_id,h.title,h.category,h.days,0,h.assigned_to,today).run()
  return c.json({id})
})
/** Delete a habit for good: every version of it and every tick anyone made on it, so it also leaves all statistics. Active or archived. */
app.post('/api/habits/:id/delete',need,async c=>{
  const db=c.env.DB,h=await db.prepare('SELECT room_id,origin_id FROM habits WHERE id=?').bind(c.req.param('id')!).first<{room_id:string;origin_id:string}>()
  if(!h)return bad(c,'not_found',404)
  if(!await canEditHabits(c,h.room_id,c.get('uid')))return no(c,h.room_id)
  await db.batch([db.prepare('DELETE FROM checkins WHERE habit_id IN (SELECT id FROM habits WHERE origin_id=?)').bind(h.origin_id),db.prepare('DELETE FROM habits WHERE origin_id=?').bind(h.origin_id)])
  return c.json({ok:true})
})

// ---------- check-ins ----------
app.post('/api/habits/:id/checkin',need,async c=>{
  const b=await body(c),uid=c.get('uid'),db=c.env.DB,today=clientToday(b.today),date=b.date
  if(!today||typeof date!=='string'||!DATE.test(date)||(date!==today&&date!==addDays(today,-1)))return bad(c,'date_not_allowed')
  const h=await db.prepare('SELECT h.*,r.mode FROM habits h JOIN rooms r ON r.id=h.room_id WHERE h.id=?').bind(c.req.param('id')!).first<any>()
  if(!h)return bad(c,'not_found',404)
  const m=await db.prepare(`SELECT m.role,${WIN_FROM} AS f,${WIN_TO} AS t FROM room_members m WHERE m.room_id=? AND m.user_id=? AND m.status='active'`).bind(h.room_id,uid).first<{role:string;f:string|null;t:string|null}>()
  if(!m)return bad(c,'not_found',404)
  if(h.mode==='managed'&&m.role==='admin')return bad(c,'forbidden',403) // managed: only non-admin members tick
  const as=parseAssign(h.assigned_to);if(h.mode==='managed'&&as&&!as.includes(uid))return bad(c,'not_assigned',403) // only the assignees get a box
  if(!inWin(date,m))return bad(c,'habit_not_active') // before I joined, or while I was the admin
  if(date<h.valid_from||(h.archived_at&&date>=h.archived_at)||(!h.once&&!h.per&&!(h.days>>wday(date)&1)))return bad(c,'habit_not_active') // "once" and "X a week / Y a month" have no weekdays
  const del=await db.prepare('DELETE FROM checkins WHERE habit_id=? AND user_id=? AND date=?').bind(h.id,uid,date).run()
  if(del.meta.changes)return c.json({done:false})
  if(h.once&&await db.prepare('SELECT 1 FROM checkins WHERE habit_id=? AND user_id=?').bind(h.id,uid).first())return bad(c,'already_done',409) // done once, on another day
  if(h.per){const [ps,pe]=periodOf(date,h.per),n=await db.prepare('SELECT COUNT(*) AS n FROM checkins WHERE habit_id=? AND user_id=? AND date BETWEEN ? AND ?').bind(h.id,uid,ps,pe).first<{n:number}>()
    if((n?.n??0)>=h.target)return bad(c,'already_done',409)} // this week / month is already complete
  await db.prepare('INSERT INTO checkins(id,habit_id,user_id,date,created_at) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),h.id,uid,date,Date.now()).run()
  return c.json({done:true})
})

/** One query for heatmap and table: all ticks of the room's active members between two dates. Habits (incl. archived) come along so old days keep their names. */
app.get('/api/rooms/:id/checkins',need,async c=>{
  const room=c.req.param('id')!,from=c.req.query('from')||'',to=c.req.query('to')||''
  if(!DATE.test(from)||!DATE.test(to)||Date.parse(to)-Date.parse(from)>62*DAY)return bad(c,'bad_date') // at most about two months per request
  if(!await member(c,room,c.get('uid')))return bad(c,'not_found',404)
  const db=c.env.DB
  const [ticks,habits]=await Promise.all([
    db.prepare("SELECT k.habit_id,k.user_id,k.date FROM checkins k JOIN habits h ON h.id=k.habit_id JOIN room_members m ON m.room_id=h.room_id AND m.user_id=k.user_id AND m.status='active' WHERE h.room_id=? AND k.date BETWEEN ? AND ?").bind(room,from,to).all(),
    db.prepare('SELECT id,origin_id,title,category,days,once,per,target,assigned_to,valid_from,archived_at FROM habits WHERE room_id=? AND (archived_at IS NULL OR archived_at>?) ').bind(room,from).all()])
  const hide=await blockedWith(db,c.get('uid'))
  return c.json({checkins:ticks.results.filter((k:any)=>!hide.has(k.user_id)),habits:habits.results.map(habView)})
})

// ---------- invite and join ----------
app.get('/api/rooms/:id/invite',need,async c=>{
  const room=c.req.param('id')!
  if(!await member(c,room,c.get('uid')))return bad(c,'not_found',404)
  return c.json(await c.env.DB.prepare('SELECT code,token FROM invites WHERE room_id=?').bind(room).first())
})

/** Code join: needs approval from another active member. Link (token) join: active straight away. */
async function notifyJoin(db:D1Database,room:string,uid:string){ // every active member gets a join request notification
  const [u,r,mem]=await Promise.all([db.prepare('SELECT username,display_name FROM users WHERE id=?').bind(uid).first<any>(),db.prepare('SELECT name FROM rooms WHERE id=?').bind(room).first<any>(),
    db.prepare("SELECT user_id FROM room_members WHERE room_id=? AND status='active'").bind(room).all<{user_id:string}>()])
  const payload=JSON.stringify({room_id:room,room_name:r?.name,user_id:uid,username:u?.username,display_name:u?.display_name})
  if(mem.results.length)await db.batch(mem.results.map(m=>db.prepare("INSERT INTO notifications(id,user_id,type,payload,created_at) VALUES(?,?,'join_request',?,?)").bind(crypto.randomUUID(),m.user_id,payload,Date.now())))
}

app.post('/api/join',need,async c=>{
  const b=await body(c),uid=c.get('uid'),today=clientToday(b.today),db=c.env.DB
  if(!await allow(c,'jn:'+uid,10,6e5))return limited(c)
  if(!today)return bad(c,'bad_date')
  const inv=b.token?await db.prepare('SELECT room_id FROM invites WHERE token=?').bind(String(b.token)).first<any>():await db.prepare('SELECT room_id FROM invites WHERE code=?').bind(normCode(b.code)).first<any>()
  if(!inv)return bad(c,'invalid_code',404)
  const old=await db.prepare('SELECT status FROM room_members WHERE room_id=? AND user_id=?').bind(inv.room_id,uid).first<{status:string}>()
  if(old)return bad(c,old.status==='archived'?'archived_member':'already_member',409) // an archived copy is history: never overwritten (delete it from the archive first)
  if(await blockedInRoom(db,inv.room_id,uid))return bad(c,'invalid_code',404) // blocked with someone in the room: refused, and nothing says why
  const status=b.token?'active':'pending'
  await db.prepare('INSERT INTO room_members(room_id,user_id,role,joined_at,status) VALUES(?,?,?,?,?)').bind(inv.room_id,uid,'member',status==='active'?today:null,status).run()
  if(status==='pending')await notifyJoin(db,inv.room_id,uid)
  return c.json({status})
})

app.post('/api/rooms/:id/members/:user/:decision',need,async c=>{
  const room=c.req.param('id')!,target=c.req.param('user')!,d=c.req.param('decision')!,b=await body(c),today=clientToday(b.today),db=c.env.DB
  if(!today||(d!=='approve'&&d!=='reject'))return bad(c,'bad_request')
  if(!await member(c,room,c.get('uid')))return bad(c,'not_found',404)
  if(target===c.get('uid'))return bad(c,'forbidden',403) // any active member except the requester
  const p=await db.prepare("SELECT 1 FROM room_members WHERE room_id=? AND user_id=? AND status='pending'").bind(room,target).first()
  if(!p)return bad(c,'not_found',404)
  if(d==='approve'&&await blockedInRoom(db,room,target))return bad(c,'cannot_join',409) // a block appeared after the request
  await (d==='approve'?db.prepare("UPDATE room_members SET status='active',joined_at=? WHERE room_id=? AND user_id=?").bind(today,room,target):db.prepare('DELETE FROM room_members WHERE room_id=? AND user_id=?').bind(room,target)).run()
  await db.prepare("DELETE FROM notifications WHERE type='join_request' AND json_extract(payload,'$.room_id')=? AND json_extract(payload,'$.user_id')=?").bind(room,target).run() // answered: gone for everyone
  return c.json({ok:true})
})

// ---------- social: follow, block, friends, direct room invites ----------
// Rules: public profile = "Follow" is instant, private = "Request" (pending until the owner approves). Blocking removes follows both ways and hides each side from the other (404).
const UL='u.id,u.username,u.display_name,u.avatar_color'
const byName=(db:D1Database,name:string)=>db.prepare('SELECT id,username,display_name,avatar_color,is_public,created_at FROM users WHERE username=?').bind(name).first<any>()
const isBlocked=async(db:D1Database,a:string,b:string)=>!!await db.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND blocked_user_id=?) OR (user_id=? AND blocked_user_id=?)').bind(a,b,b,a).first()
/** is `uid` blocked (either direction) with any active member of the room? Joining and being invited are refused then (rule 17). Callers answer generically so nobody learns who blocked whom. */
const blockedInRoom=async(db:D1Database,room:string,uid:string)=>!!await db.prepare("SELECT 1 FROM room_members m JOIN blocks b ON (b.user_id=? AND b.blocked_user_id=m.user_id) OR (b.blocked_user_id=? AND b.user_id=m.user_id) WHERE m.room_id=? AND m.status='active' AND m.user_id!=? LIMIT 1").bind(uid,uid,room,uid).first()
/** everybody who blocked `uid` or whom `uid` blocked: their ticks, avatars and stats are invisible to `uid` inside rooms (rule 17) */
const blockedWith=async(db:D1Database,uid:string)=>new Set((await db.prepare('SELECT blocked_user_id AS o FROM blocks WHERE user_id=? UNION SELECT user_id AS o FROM blocks WHERE blocked_user_id=?').bind(uid,uid).all<{o:string}>()).results.map(r=>r.o))
const relOf=(db:D1Database,from:string,to:string)=>db.prepare('SELECT status FROM follows WHERE follower_id=? AND followee_id=?').bind(from,to).first<{status:string}>()
const count=async(db:D1Database,col:'followee_id'|'follower_id',id:string)=>(await db.prepare(`SELECT COUNT(*) AS n FROM follows WHERE ${col}=? AND status='accepted'`).bind(id).first<{n:number}>())?.n??0
/** may `uid` see the profile content / follower lists of `u`? (own, public, or an accepted follower) */
async function canSee(db:D1Database,uid:string,u:any){return u.id===uid||!!u.is_public||(await relOf(db,uid,u.id))?.status==='accepted'}
const dropNote=(db:D1Database,to:string,type:string,from:string)=>db.prepare("DELETE FROM notifications WHERE user_id=? AND type=? AND json_extract(payload,'$.user_id')=?").bind(to,type,from)
async function me(db:D1Database,uid:string){return db.prepare('SELECT username,display_name FROM users WHERE id=?').bind(uid).first<{username:string;display_name:string}>()}

app.get('/api/me/social',need,async c=>{ // my own counts + pending follow requests
  const uid=c.get('uid'),db=c.env.DB
  const [followers,following,req]=await Promise.all([count(db,'followee_id',uid),count(db,'follower_id',uid),
    db.prepare(`SELECT ${UL} FROM follows f JOIN users u ON u.id=f.follower_id WHERE f.followee_id=? AND f.status='pending' ORDER BY f.created_at`).bind(uid).all()])
  return c.json({followers,following,requests:req.results})
})

app.get('/api/users/search',need,async c=>{ // prefix match, at least 2 characters; not me, nobody blocked either way. People I already follow are listed too (the client shows them as Following)
  const uid=c.get('uid'),db=c.env.DB,q=String(c.req.query('q')||'').replace(/^@/,'').trim().toLowerCase()
  if(q.length<2||q.length>20)return c.json([])
  if(!await allow(c,'sr:'+uid,60,6e4))return limited(c)
  const r=await db.prepare(`SELECT u.username,u.display_name,u.avatar_color,u.is_public,
      EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=? AND f.followee_id=u.id AND f.status='pending') AS requested,
      EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=? AND f.followee_id=u.id AND f.status='accepted') AS following
    FROM users u WHERE u.id!=? AND u.username LIKE ? ESCAPE '\\'
      AND u.id NOT IN (SELECT blocked_user_id FROM blocks WHERE user_id=?) AND u.id NOT IN (SELECT user_id FROM blocks WHERE blocked_user_id=?)
    ORDER BY u.username LIMIT 10`).bind(uid,uid,uid,q.replace(/[\\%_]/g,'\\$&')+'%',uid,uid).all<any>()
  return c.json(r.results.map(x=>({...x,requested:!!x.requested,following:!!x.following})))
})

app.get('/api/users/:username',need,async c=>{
  const uid=c.get('uid'),db=c.env.DB,u=await byName(db,c.req.param('username')!)
  if(!u||(u.id!==uid&&await isBlocked(db,uid,u.id)))return bad(c,'not_found',404) // blocked either way: never reveal the account
  const [followers,following,mine,theirs]=await Promise.all([count(db,'followee_id',u.id),count(db,'follower_id',u.id),relOf(db,uid,u.id),relOf(db,u.id,uid)])
  const rel=(mine?.status??'none') as 'none'|'pending'|'accepted'
  return c.json({id:u.id,username:u.username,display_name:u.display_name,avatar_color:u.avatar_color,is_public:u.is_public,created_at:u.created_at,followers,following,rel,
    follows_me:theirs?.status==='accepted',can_see:u.id===uid||!!u.is_public||rel==='accepted',self:u.id===uid})
})

app.get('/api/users/:username/follows/:kind',need,async c=>{ // followers / following list: own, public, or accepted followers only; blocked users are never listed
  const uid=c.get('uid'),db=c.env.DB,kind=c.req.param('kind')!,u=await byName(db,c.req.param('username')!)
  if((kind!=='followers'&&kind!=='following')||!u||(u.id!==uid&&await isBlocked(db,uid,u.id)))return bad(c,'not_found',404)
  if(!await canSee(db,uid,u))return bad(c,'forbidden',403)
  const [pick,own]=kind==='followers'?['f.follower_id','f.followee_id']:['f.followee_id','f.follower_id']
  const r=await db.prepare(`SELECT ${UL} FROM follows f JOIN users u ON u.id=${pick} WHERE ${own}=? AND f.status='accepted'
    AND u.id NOT IN (SELECT blocked_user_id FROM blocks WHERE user_id=?) AND u.id NOT IN (SELECT user_id FROM blocks WHERE blocked_user_id=?) ORDER BY f.created_at DESC LIMIT 200`).bind(u.id,uid,uid).all()
  return c.json(r.results)
})

/** Someone else's profile statistics: only rooms they count on their profile. Room names and habit titles stay private (only categories are used). */
app.get('/api/users/:username/history',need,async c=>{
  const uid=c.get('uid'),db=c.env.DB,u=await byName(db,c.req.param('username')!)
  if(!u||(u.id!==uid&&await isBlocked(db,uid,u.id)))return bad(c,'not_found',404)
  if(!await canSee(db,uid,u))return bad(c,'forbidden',403)
  const [rooms,habits,done]=await Promise.all([
    db.prepare(`SELECT m.room_id,'' AS name,m.joined_at,m.left_at,${WIN_FROM} AS win_from,${WIN_TO} AS win_to,m.count_on_profile FROM room_members m WHERE m.user_id=? AND m.status IN ('active','archived') AND m.joined_at IS NOT NULL AND m.count_on_profile=1`).bind(u.id).all(),
    db.prepare(`SELECT h.id,h.room_id,h.origin_id,'' AS title,h.category,h.days,h.once,h.per,h.target,h.valid_from,h.archived_at FROM habits h JOIN room_members m ON m.room_id=h.room_id AND m.user_id=? AND m.status IN ('active','archived') AND m.joined_at IS NOT NULL AND m.count_on_profile=1 WHERE ${ASSIGNED_TO_ME}`).bind(u.id).all(),
    db.prepare("SELECT k.habit_id,k.date FROM checkins k JOIN habits h ON h.id=k.habit_id JOIN room_members m ON m.room_id=h.room_id AND m.user_id=k.user_id AND m.status IN ('active','archived') AND m.joined_at IS NOT NULL AND m.count_on_profile=1 WHERE k.user_id=?").bind(u.id).all<{habit_id:string;date:string}>()])
  return c.json({rooms:rooms.results,habits:habits.results,done:done.results.map(d=>[d.habit_id,d.date])})
})

app.get('/api/users/:username/invitable',need,async c=>{ // my rooms they are not part of yet (no membership in any state, no block in the way)
  const uid=c.get('uid'),db=c.env.DB,u=await byName(db,c.req.param('username')!)
  if(!u||await isBlocked(db,uid,u.id))return bad(c,'not_found',404)
  const r=await db.prepare("SELECT room_id FROM room_members WHERE user_id=? AND status='active' AND room_id NOT IN (SELECT room_id FROM room_members WHERE user_id=?)").bind(uid,u.id).all<{room_id:string}>()
  const ok:string[]=[];for(const x of r.results)if(!await blockedInRoom(db,x.room_id,u.id))ok.push(x.room_id)
  return c.json(ok)
})

app.post('/api/users/:username/follow',need,async c=>{
  const uid=c.get('uid'),db=c.env.DB
  if(!await allow(c,'fo:'+uid,60,6e5))return limited(c)
  const u=await byName(db,c.req.param('username')!)
  if(!u||await isBlocked(db,uid,u.id))return bad(c,'not_found',404)
  if(u.id===uid)return bad(c,'forbidden',403)
  const old=await relOf(db,uid,u.id);if(old)return c.json({status:old.status})
  const status=u.is_public?'accepted':'pending'
  await db.prepare('INSERT INTO follows(follower_id,followee_id,status,created_at) VALUES(?,?,?,?)').bind(uid,u.id,status,Date.now()).run()
  // the person followed gets a notification either way: "requested to follow" (private account, with Accept / Decline) or "followed you" (public account, informational)
  const m=await me(db,uid),type=status==='pending'?'follow_request':'followed'
  await db.batch([dropNote(db,u.id,type,uid),db.prepare("INSERT INTO notifications(id,user_id,type,payload,created_at) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),u.id,type,JSON.stringify({user_id:uid,username:m?.username,display_name:m?.display_name}),Date.now())])
  return c.json({status})
})

app.post('/api/users/:username/unfollow',need,async c=>{ // also cancels a pending request
  const uid=c.get('uid'),db=c.env.DB,u=await byName(db,c.req.param('username')!)
  if(!u)return bad(c,'not_found',404)
  await db.batch([db.prepare('DELETE FROM follows WHERE follower_id=? AND followee_id=?').bind(uid,u.id),dropNote(db,u.id,'follow_request',uid),dropNote(db,u.id,'followed',uid)])
  return c.json({ok:true})
})

app.post('/api/users/:username/remove-follower',need,async c=>{
  const uid=c.get('uid'),db=c.env.DB,u=await byName(db,c.req.param('username')!)
  if(!u)return bad(c,'not_found',404)
  await db.batch([db.prepare('DELETE FROM follows WHERE follower_id=? AND followee_id=?').bind(u.id,uid),dropNote(db,uid,'followed',u.id)])
  return c.json({ok:true})
})

app.post('/api/follow-requests/:user/:decision',need,async c=>{ // :user = the requester's id (from the notification)
  const uid=c.get('uid'),db=c.env.DB,target=c.req.param('user')!,d=c.req.param('decision')!
  if(d!=='approve'&&d!=='reject')return bad(c,'bad_request')
  if(!await db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND followee_id=? AND status='pending'").bind(target,uid).first())return bad(c,'not_found',404)
  await db.batch([d==='approve'?db.prepare("UPDATE follows SET status='accepted' WHERE follower_id=? AND followee_id=?").bind(target,uid):db.prepare('DELETE FROM follows WHERE follower_id=? AND followee_id=?').bind(target,uid),
    dropNote(db,uid,'follow_request',target)])
  return c.json({ok:true})
})

app.get('/api/friends',need,async c=>{ // people I follow who follow me back
  const r=await c.env.DB.prepare(`SELECT ${UL} FROM follows a JOIN follows b ON b.follower_id=a.followee_id AND b.followee_id=a.follower_id AND b.status='accepted' JOIN users u ON u.id=a.followee_id WHERE a.follower_id=? AND a.status='accepted' ORDER BY u.username`).bind(c.get('uid')).all()
  return c.json(r.results)
})

app.get('/api/blocks',need,async c=>{
  const r=await c.env.DB.prepare(`SELECT ${UL} FROM blocks b JOIN users u ON u.id=b.blocked_user_id WHERE b.user_id=? ORDER BY u.username`).bind(c.get('uid')).all()
  return c.json(r.results)
})

app.post('/api/users/:username/block',need,async c=>{ // follows both ways, direct invites and their notifications disappear
  const uid=c.get('uid'),db=c.env.DB,u=await byName(db,c.req.param('username')!)
  if(!u)return bad(c,'not_found',404)
  if(u.id===uid)return bad(c,'forbidden',403)
  await db.batch([db.prepare('INSERT OR IGNORE INTO blocks(user_id,blocked_user_id) VALUES(?,?)').bind(uid,u.id),
    db.prepare('DELETE FROM follows WHERE (follower_id=? AND followee_id=?) OR (follower_id=? AND followee_id=?)').bind(uid,u.id,u.id,uid),
    db.prepare('DELETE FROM room_invites_direct WHERE (from_user=? AND to_user=?) OR (from_user=? AND to_user=?)').bind(uid,u.id,u.id,uid),
    db.prepare("DELETE FROM notifications WHERE type IN ('follow_request','followed','room_invite') AND ((user_id=? AND json_extract(payload,'$.user_id')=?) OR (user_id=? AND json_extract(payload,'$.user_id')=?))").bind(uid,u.id,u.id,uid)])
  return c.json({ok:true})
})

app.post('/api/users/:username/unblock',need,async c=>{
  const uid=c.get('uid'),db=c.env.DB,u=await byName(db,c.req.param('username')!)
  if(!u)return bad(c,'not_found',404)
  await db.prepare('DELETE FROM blocks WHERE user_id=? AND blocked_user_id=?').bind(uid,u.id).run()
  return c.json({ok:true})
})

/** Invite a friend (mutual follow) to one of my rooms. Being invited counts as a member's approval: accepting joins straight away. */
app.post('/api/users/:username/invite',need,async c=>{
  const uid=c.get('uid'),db=c.env.DB,b=await body(c),room=String(b.room_id||'')
  if(!await allow(c,'iv:'+uid,20,6e5))return limited(c)
  const u=await byName(db,c.req.param('username')!)
  if(!u||await isBlocked(db,uid,u.id))return bad(c,'not_found',404)
  if(u.id===uid)return bad(c,'forbidden',403)
  if(!await member(c,room,uid))return bad(c,'not_found',404)
  const [mine,theirs,old,r]=await Promise.all([relOf(db,uid,u.id),relOf(db,u.id,uid),
    db.prepare('SELECT status FROM room_members WHERE room_id=? AND user_id=?').bind(room,u.id).first<{status:string}>(),db.prepare('SELECT name FROM rooms WHERE id=?').bind(room).first<{name:string}>()])
  if(mine?.status!=='accepted'||theirs?.status!=='accepted')return bad(c,'not_friend',403)
  if(old)return bad(c,old.status==='archived'?'archived_member':'already_member',409)
  if(await blockedInRoom(db,room,u.id))return bad(c,'cannot_join',409)
  const m=await me(db,uid)
  await db.batch([db.prepare("INSERT INTO room_invites_direct(room_id,from_user,to_user,status,created_at) VALUES(?,?,?,'pending',?) ON CONFLICT(room_id,to_user) DO UPDATE SET from_user=excluded.from_user,status='pending',created_at=excluded.created_at").bind(room,uid,u.id,Date.now()),
    db.prepare("DELETE FROM notifications WHERE user_id=? AND type='room_invite' AND json_extract(payload,'$.room_id')=?").bind(u.id,room),
    db.prepare("INSERT INTO notifications(id,user_id,type,payload,created_at) VALUES(?,?,'room_invite',?,?)").bind(crypto.randomUUID(),u.id,JSON.stringify({room_id:room,room_name:r?.name,user_id:uid,username:m?.username,display_name:m?.display_name}),Date.now())])
  return c.json({ok:true})
})

app.post('/api/rooms/:id/invite-response',need,async c=>{ // the invited user answers: approve = join now, reject = decline
  const uid=c.get('uid'),db=c.env.DB,room=c.req.param('id')!,b=await body(c),today=clientToday(b.today),d=b.decision
  if(!today||(d!=='approve'&&d!=='reject'))return bad(c,'bad_request')
  const inv=await db.prepare("SELECT 1 FROM room_invites_direct WHERE room_id=? AND to_user=? AND status='pending'").bind(room,uid).first()
  if(!inv)return bad(c,'not_found',404)
  const gone=db.prepare("DELETE FROM notifications WHERE user_id=? AND type='room_invite' AND json_extract(payload,'$.room_id')=?").bind(uid,room)
  const live=await db.prepare("SELECT 1 FROM room_members WHERE room_id=? AND status='active' LIMIT 1").bind(room).first()
  if(d==='reject'||!live){await db.batch([db.prepare("UPDATE room_invites_direct SET status='rejected' WHERE room_id=? AND to_user=?").bind(room,uid),gone]);return d==='reject'?c.json({ok:true}):bad(c,'not_found',404)}
  const old=await db.prepare('SELECT status FROM room_members WHERE room_id=? AND user_id=?').bind(room,uid).first<{status:string}>()
  if(old){await db.batch([db.prepare("UPDATE room_invites_direct SET status='rejected' WHERE room_id=? AND to_user=?").bind(room,uid),gone]);return bad(c,old.status==='archived'?'archived_member':'already_member',409)}
  if(await blockedInRoom(db,room,uid)){await db.batch([db.prepare("UPDATE room_invites_direct SET status='rejected' WHERE room_id=? AND to_user=?").bind(room,uid),gone]);return bad(c,'cannot_join',409)} // a block appeared after the invite
  await db.batch([db.prepare("INSERT INTO room_members(room_id,user_id,role,joined_at,status) VALUES(?,?,'member',?,'active')").bind(room,uid,today),
    db.prepare("UPDATE room_invites_direct SET status='accepted' WHERE room_id=? AND to_user=?").bind(room,uid),gone])
  return c.json({ok:true})
})

app.all('*',async c=>{
  if(c.req.path.startsWith('/api/'))return bad(c,'not_found',404)
  return c.env.ASSETS.fetch(c.req.raw)
})

export default app
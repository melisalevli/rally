const {makeEnv,Client,TODAY}=require('./harness.cjs'),app=require('./.out/index.js').default,fs=require('fs')
let pass=0,fail=0;const ok=(c,m,x)=>{if(c){pass++}else{fail++;console.log('  FAIL:',m,x!==undefined?JSON.stringify(x):'')}}
const sec=s=>console.log('\n# '+s)
const YEST=new Date(Date.parse(TODAY)-864e5).toISOString().slice(0,10)
;(async()=>{
  const env=makeEnv([__dirname+'/../schema.sql']),db=env.DB
  const mk=async(n,ip)=>{const c=new Client(app,env,ip);const r=await c.post('/api/signup',{username:n,email:n+'@x.io',password:'password1'});c.id=r.j.id;return c}
  const ann=await mk('ann','10.0.0.1'),bob=await mk('bob','10.0.0.2'),cara=await mk('cara','10.0.0.3'),dan=await mk('dan','10.0.0.4')

  sec('setup: managed room, ann is admin, bob and cara join')
  const r=await ann.post('/api/rooms',{name:'M',icon:0,mode:'managed',habits:[{title:'Everyone task',category:1,days:127}]});ok(r.s===201,'create',r)
  const room=r.j.id,inv=(await ann.get(`/api/rooms/${room}/invite`)).j
  ok((await bob.post('/api/join',{token:inv.token})).s===200,'bob joins');ok((await cara.post('/api/join',{token:inv.token})).s===200,'cara joins')
  const view=(await ann.get(`/api/rooms/${room}`)).j
  const am=view.members.find(m=>m.user_id===ann.id)
  ok(am.role==='admin','ann admin');ok(am.track_from===null&&am.track_to===TODAY,'admin: nothing counts before the handover (track_to = join day)',am)
  const bm=view.members.find(m=>m.user_id===bob.id);ok(bm.track_from===null&&bm.track_to===null,'member: no override',bm)
  ok(view.habits[0].assigned_to===null,'new habit = everyone',view.habits[0])
  ok(view.admin_transferred===0,'not transferred yet')

  sec('assignment: validation')
  const add=(who,body,rm=room)=>who.post(`/api/rooms/${rm}/habits`,{title:'T',category:null,days:127,...body})
  let x=await add(ann,{title:'Bob only',assigned_to:[bob.id]});ok(x.s===201,'admin assigns to bob',x)
  const bobHab=x.j.id
  ok((await add(ann,{assigned_to:[ann.id]})).s===400,'cannot assign to the admin')
  ok((await add(ann,{assigned_to:[dan.id]})).s===400,'cannot assign to a non-member')
  ok((await add(ann,{assigned_to:[]})).s===400,'empty list is invalid')
  ok((await add(ann,{assigned_to:'bob'})).s===400,'non-array invalid')
  ok((await add(bob,{assigned_to:[bob.id]})).s===403,'non-admin cannot add habits')
  x=await add(ann,{title:'Both',assigned_to:[cara.id,bob.id]});ok(x.s===201,'both');
  const v2=(await ann.get(`/api/rooms/${room}`)).j,both=v2.habits.find(h=>h.title==='Both')
  ok(both.assigned_to===null,'naming every non-admin member stores "everyone" (null)',both.assigned_to)
  const bo=v2.habits.find(h=>h.id===bobHab);ok(JSON.stringify(bo.assigned_to)===JSON.stringify([bob.id]),'assigned_to comes back as an array',bo.assigned_to)

  sec('assignment: check-ins')
  const tick=(who,h,date=TODAY)=>who.post(`/api/habits/${h}/checkin`,{date})
  x=await tick(cara,bobHab);ok(x.s===403&&x.j.error==='not_assigned','cara cannot tick bob\'s task',x)
  x=await tick(bob,bobHab);ok(x.s===200&&x.j.done===true,'bob ticks his task',x)
  x=await tick(ann,bobHab);ok(x.s===403,'admin cannot tick',x)
  x=await tick(cara,both.id);ok(x.s===200,'cara ticks the shared task',x)

  sec('history (profile) respects assignment and the admin window')
  const hb=(await bob.get('/api/me/history')).j,hc=(await cara.get('/api/me/history')).j,ha=(await ann.get('/api/me/history')).j
  ok(hb.habits.some(h=>h.id===bobHab),'bob sees his task in history');ok(!hc.habits.some(h=>h.id===bobHab),"cara's history leaves out bob's task")
  ok(hc.habits.some(h=>h.id===both.id),'cara sees shared task')
  const ar=ha.rooms[0];ok(ar.win_from===ar.win_to,'ann (admin): empty window in history',ar);ok(ar.left_at===null,'ann room still "active" (left_at untouched)',ar)
  const pub=(await cara.get('/api/users/bob/history')).j;ok(pub.habits.some(h=>h.id===bobHab)&&pub.rooms[0].win_from,'public profile history carries window',pub.rooms)
  const pc=(await bob.get('/api/users/cara/history')).j;ok(!pc.habits.some(h=>h.id===bobHab),"cara's public history leaves out bob's task")

  sec('versioning: changing the assignment on a later day keeps the past')
  db.exec(`UPDATE habits SET valid_from='2000-01-01'`)  // pretend the habits are old, so an edit today versions them
  x=await ann.patch(`/api/habits/${bobHab}`,{assigned_to:[cara.id]});ok(x.s===200&&x.j.id!==bobHab,'edit creates a new version',x)
  const hs=db.db.prepare('SELECT id,assigned_to,valid_from,archived_at FROM habits WHERE origin_id=?').all(bobHab)
  ok(hs.length===2,'two versions',hs);const old=hs.find(h=>h.id===bobHab),nw=hs.find(h=>h.id!==bobHab)
  ok(old.archived_at===TODAY&&JSON.stringify(JSON.parse(old.assigned_to))===JSON.stringify([bob.id]),'old version keeps bob',old);ok(nw.valid_from===TODAY&&JSON.parse(nw.assigned_to)[0]===cara.id,'new version = cara',nw)
  x=await ann.patch(`/api/habits/${nw.id}`,{assigned_to:null});ok(x.s===200,'back to everyone (same-day edit in place)',x)
  ok(db.db.prepare('SELECT assigned_to FROM habits WHERE id=?').get(nw.id).assigned_to===null,'stored as null')
  x=await ann.patch(`/api/habits/${nw.id}`,{assigned_to:[ann.id]});ok(x.s===400,'edit cannot assign the admin')
  x=await ann.patch(`/api/habits/${nw.id}`,{title:'renamed'});ok(x.s===200&&db.db.prepare('SELECT assigned_to FROM habits WHERE id=?').get(nw.id).assigned_to===null,'rename leaves assignment alone')

  sec('mutual rooms: no assignment, windows do not get in the way')
  const mu=(await bob.post('/api/rooms',{name:'Mu',icon:1,mode:'mutual',habits:[]})).j
  const mh=(await add(bob,{title:'Walk'},mu.id));ok(mh.s===201,'mutual habit');
  ok((await add(bob,{assigned_to:[bob.id]},mu.id)).s===400,'mutual: assigned_to rejected')
  const mm=mu.members[0];ok(mm.track_to===null&&mm.track_from===null,'mutual creator: no override',mm)
  ok((await tick(bob,mh.j.id)).s===200,'mutual tick today')
  db.exec(`UPDATE habits SET valid_from='2000-01-01'`)
  ok((await tick(bob,mh.j.id,YEST)).s===400,'cannot tick a day before I joined (server-side now)')

  sec('admin transfer')
  x=await bob.post(`/api/rooms/${room}/transfer-admin`,{user:cara.id});ok(x.s===403,'non-admin cannot transfer',x)
  x=await ann.post(`/api/rooms/${room}/transfer-admin`,{user:ann.id});ok(x.s===404,'cannot transfer to self',x)
  x=await ann.post(`/api/rooms/${room}/transfer-admin`,{user:dan.id});ok(x.s===404,'cannot transfer to a non-member',x)
  x=await ann.post(`/api/rooms/${room}/leave`,{});ok(x.s===409&&x.j.error==='admin_must_transfer','admin cannot just leave',x)
  x=await ann.post(`/api/rooms/${room}/transfer-admin`,{user:bob.id});ok(x.s===200,'ann hands over to bob',x)
  const v3=(await ann.get(`/api/rooms/${room}`)).j,a3=v3.members.find(m=>m.user_id===ann.id),b3=v3.members.find(m=>m.user_id===bob.id)
  ok(a3.role==='member'&&b3.role==='admin','roles swapped');ok(v3.admin_transferred===1,'flag set')
  ok(a3.track_from===TODAY&&a3.track_to===null,'old admin: counting starts today',a3);ok(b3.track_to===TODAY,'new admin: counting stops today',b3)
  x=await ann.post(`/api/rooms/${room}/transfer-admin`,{user:cara.id});ok(x.s===403,'old admin cannot transfer again',x)
  x=await bob.post(`/api/rooms/${room}/transfer-admin`,{user:cara.id});ok(x.s===409&&x.j.error==='transfer_used','new admin cannot either: once only',x)
  const allv=db.db.prepare('SELECT id,title FROM habits WHERE room_id=? AND archived_at IS NULL').all(room),sh=allv.find(h=>h.title==='Everyone task')
  x=await tick(ann,sh.id);ok(x.s===200,'old admin can tick today now',x)
  x=await tick(ann,sh.id,YEST);ok(x.s===400,'...but not yesterday, when she was admin',x)
  x=await tick(bob,sh.id);ok(x.s===403,'new admin can no longer tick',x)
  const hb2=(await bob.get('/api/me/history')).j.rooms.find(r=>r.room_id===room);ok(hb2.win_to===TODAY&&hb2.left_at===null,'bob: window closed, still active',hb2)
  x=await ann.post(`/api/rooms/${room}/remove/${bob.id}`,{});ok(x.s===403,'old admin cannot remove the new admin')
  x=await bob.post(`/api/rooms/${room}/leave`,{});ok(x.s===409,'new admin cannot leave while others are in the room')
  x=await ann.post(`/api/rooms/${room}/leave`,{});ok(x.s===200,'old admin (now a member) can leave',x)

  sec('alone in the room: the admin can leave')
  const solo=(await dan.post('/api/rooms',{name:'S',icon:0,mode:'managed',habits:[]})).j
  ok((await dan.post(`/api/rooms/${solo.id}/leave`,{})).s===200,'sole admin leaves')

  sec('deleting the admin account')
  const e1=await mk('eve','10.0.1.1'),f1=await mk('fay','10.0.1.2'),g1=await mk('gil','10.0.1.3')
  const er=(await e1.post('/api/rooms',{name:'E',icon:0,mode:'managed',habits:[]})).j,ei=(await e1.get(`/api/rooms/${er.id}/invite`)).j
  await f1.post('/api/join',{token:ei.token});await g1.post('/api/join',{token:ei.token})
  x=await e1.post('/api/me/delete',{});ok(x.s===200,'admin deletes her account',x)
  const after=(await f1.get(`/api/rooms/${er.id}`)).j
  ok(after.members.length===2&&after.members.filter(m=>m.role==='admin').length===1,'the room still has exactly one admin',after.members.map(m=>m.role))
  ok(after.members.find(m=>m.role==='admin').user_id===f1.id,'the longest-standing member (fay) took over')
  ok(after.members.find(m=>m.role==='admin').track_to===TODAY&&after.admin_transferred===1,'new admin: nothing counts from today; transfer marked used',after)
  const ch=await f1.post(`/api/rooms/${er.id}/habits`,{title:'Walk',category:null,days:127});ok(ch.s===201,'new admin can edit habits',ch)
  const sole=await mk('hal','10.0.1.4');const sr=(await sole.post('/api/rooms',{name:'S2',icon:0,mode:'managed',habits:[]})).j
  ok((await sole.post('/api/me/delete',{})).s===200&&!db.db.prepare('SELECT 1 FROM rooms WHERE id=?').get(sr.id),'a sole admin deleting the account removes the empty room')

  sec('migration: a database made from the OLD schema')
  const old2=makeEnv([__dirname+'/fixtures/schema-v0.sql']).DB
  old2.exec(`INSERT INTO users VALUES('u1','a','a@a','x','a','', '#B52B70',1,1),('u2','b','b@b','x','b','','#B52B70',1,1);
    INSERT INTO rooms VALUES('r1','Managed',0,NULL,'managed','u1',1),('r2','Mutual',0,NULL,'mutual','u1',1);
    INSERT INTO room_members(room_id,user_id,role,joined_at,status) VALUES('r1','u1','admin','2026-11-01','active'),('r1','u2','member','2026-11-02','active'),('r2','u1','member','2026-11-01','active'),('r2','u2','member','2026-11-01','active');`)
  old2.exec(fs.readFileSync(__dirname+'/../migrations/0001_managed_mode.sql','utf8'))
  const rows=old2.db.prepare('SELECT room_id,user_id,track_from,track_to FROM room_members ORDER BY room_id,user_id').all().map(r=>({...r}))
  ok(rows.find(r=>r.room_id==='r1'&&r.user_id==='u1').track_to==='2026-11-01','old managed admin: empty window',rows)
  ok(rows.filter(r=>!(r.room_id==='r1'&&r.user_id==='u1')).every(r=>r.track_to===null&&r.track_from===null),'everyone else untouched',rows)
  ok(old2.db.prepare('SELECT admin_transferred FROM rooms WHERE id=?').get('r1').admin_transferred===0,'rooms.admin_transferred defaults to 0')
  const fresh=makeEnv([__dirname+'/../schema.sql']).DB
  const cols=t=>fresh.db.prepare(`PRAGMA table_info(${t})`).all().map(c=>c.name)
  ok(cols('room_members').includes('track_from')&&cols('rooms').includes('admin_transferred'),'fresh schema has the same columns')

  console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0)
})().catch(e=>{console.error(e);process.exit(2)})

// "Once" habits, archived habits (unarchive, delete) and permissions around them.
const assert=require('node:assert'),path=require('path'),{makeEnv,Client,TODAY}=require('./harness.cjs')
const app=require('./.out/index.js').default
const YEST=new Date(Date.parse(TODAY)-864e5).toISOString().slice(0,10),n=(c,id)=>c.get('/api/rooms/'+id).then(r=>r.j)
;(async()=>{
  const env=makeEnv([path.join(__dirname,'../schema.sql')]),ann=new Client(app,env,'1.1.1.1'),bob=new Client(app,env,'2.2.2.2'),eve=new Client(app,env,'3.3.3.3')
  for(const [c,u] of [[ann,'ann'],[bob,'bob'],[eve,'eve']])assert.equal((await c.post('/api/signup',{username:u,email:u+'@x.test',password:'password1'})).s,200)
  const r=(await ann.post('/api/rooms',{today:TODAY,name:'Run',mode:'mutual',habits:[{title:'Stretch',days:127},{title:'Call mum',once:true},{title:'Bad',once:'yes'}]}))
  assert.equal(r.j.error,'invalid_habit')   // once must be true/false
  const room=(await ann.post('/api/rooms',{today:TODAY,name:'Run',mode:'mutual',habits:[{title:'Stretch',days:127},{title:'Call mum',once:true,days:3}]})).j
  const [daily,once]=[room.habits.find(h=>h.title==='Stretch'),room.habits.find(h=>h.title==='Call mum')]
  assert.equal(once.once,true);assert.equal(once.days,127);assert.equal(daily.once,false);assert.deepEqual(once.done,{});assert.deepEqual(room.archived_habits,[])
  const token=(await ann.get(`/api/rooms/${room.id}/invite`)).j.token;assert.equal((await bob.post('/api/join',{token})).j.status,'active')
  await env.DB.prepare('UPDATE habits SET valid_from=? WHERE id=?').bind(YEST,once.id).run()   // made yesterday, so yesterday can be ticked
  await env.DB.prepare('UPDATE room_members SET joined_at=? WHERE room_id=?').bind(YEST,room.id).run()
  // ticking a once habit: any weekday, toggles off again, and only one day can ever hold the tick
  assert.equal((await ann.post(`/api/habits/${once.id}/checkin`,{today:TODAY,date:TODAY})).j.done,true)
  assert.equal((await ann.post(`/api/habits/${once.id}/checkin`,{today:TODAY,date:YEST})).j.error,'already_done')
  let v=await n(bob,room.id);assert.equal(v.habits.find(h=>h.id===once.id).done[(await ann.get('/api/me')).j.id],TODAY)   // others see who finished it
  assert.equal((await ann.post(`/api/habits/${once.id}/checkin`,{today:TODAY,date:TODAY})).j.done,false)
  assert.equal((await ann.post(`/api/habits/${once.id}/checkin`,{today:TODAY,date:YEST})).j.done,true)                   // yesterday is fine once today is clear
  const hist=(await ann.get('/api/me/history')).j;assert.equal(hist.habits.find(h=>h.id===once.id).once,1);assert.equal(hist.habits.find(h=>h.id===daily.id).once,0)
  // editing a once habit keeps its id (and its tick); making it a daily habit starts a new version
  assert.equal((await ann.patch('/api/habits/'+once.id,{today:TODAY,title:'Call mum today'})).j.id,once.id)
  const nv=(await ann.patch('/api/habits/'+once.id,{today:TODAY,once:false,days:5})).j.id;assert.ok(nv)
  // archive: lands in archived_habits; unarchive gives a normal habit a new version, the old one stays hidden
  assert.equal((await ann.patch('/api/habits/'+daily.id,{today:TODAY,archived:true})).s,200)
  v=await n(ann,room.id);assert.deepEqual(v.archived_habits.map(h=>h.title),['Stretch']);assert.ok(!v.habits.some(h=>h.title==='Stretch'))
  assert.equal((await bob.post(`/api/habits/${daily.id}/unarchive`,{today:TODAY})).s,200)
  v=await n(ann,room.id);assert.deepEqual(v.archived_habits.map(h=>h.title),[]);assert.ok(v.habits.some(h=>h.title==='Stretch'&&h.id!==daily.id))
  assert.equal((await ann.post(`/api/habits/${daily.id}/unarchive`,{today:TODAY})).s,404)   // already taken back: not archived any more
  // a once habit comes back with the same id
  const o2=(await ann.post(`/api/rooms/${room.id}/habits`,{today:TODAY,title:'Renew passport',once:true})).j.id
  await ann.patch('/api/habits/'+o2,{today:TODAY,archived:true})
  assert.equal((await ann.post(`/api/habits/${o2}/unarchive`,{today:TODAY})).j.id,o2);assert.ok((await n(ann,room.id)).habits.some(h=>h.id===o2&&h.once))
  // delete: every version and every tick goes; strangers get 404
  assert.equal((await eve.post(`/api/habits/${o2}/delete`,{})).s,404)
  await ann.post(`/api/habits/${o2}/checkin`,{today:TODAY,date:TODAY})
  assert.equal((await ann.post(`/api/habits/${o2}/delete`,{})).s,200)
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM checkins WHERE habit_id=?').bind(o2).first()).n,0)
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM habits WHERE origin_id=?').bind(o2).first()).n,0)
  assert.equal((await ann.post(`/api/habits/${nv}/delete`,{})).s,200)                      // deleting by the id of any version removes the whole habit
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM habits WHERE origin_id=?').bind(once.id).first()).n,0)
  // an archived habit can be deleted too; managed rooms: only the admin
  const g=(await ann.post(`/api/rooms/${room.id}/habits`,{today:TODAY,title:'Tmp'})).j.id;await ann.patch('/api/habits/'+g,{today:TODAY,archived:true})
  assert.equal((await ann.post(`/api/habits/${g}/delete`,{})).s,200)
  const mg=(await ann.post('/api/rooms',{today:TODAY,name:'Boss',mode:'managed',habits:[{title:'Read'}]})).j,mt=(await ann.get(`/api/rooms/${mg.id}/invite`)).j.token
  await bob.post('/api/join',{token:mt});const rh=mg.habits[0].id
  assert.equal((await bob.post(`/api/habits/${rh}/delete`,{})).j.error,'forbidden');assert.equal((await bob.post(`/api/habits/${rh}/unarchive`,{today:TODAY})).s,404)
  console.log('habits: ok')
})().catch(e=>{console.error(e);process.exit(1)})

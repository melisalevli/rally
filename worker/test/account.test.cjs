// Duplicate usernames / emails, notifications that follow renames, rooms that can still be offered in an invite.
const assert=require('node:assert'),path=require('path'),{makeEnv,Client}=require('./harness.cjs')
const app=require('./.out/index.js').default
;(async()=>{
  const env=makeEnv([path.join(__dirname,'../schema.sql')]),ann=new Client(app,env,'1.1.1.1'),bob=new Client(app,env,'2.2.2.2'),cat=new Client(app,env,'3.3.3.3')
  const su=(c,u,e)=>c.post('/api/signup',{username:u,email:e,password:'password1'})
  assert.equal((await su(ann,'ann','ann@x.test')).s,200);assert.equal((await su(bob,'bob','bob@x.test')).s,200)
  assert.equal((await su(cat,'Ann','new@x.test')).j.error,'username_taken')   // ignores case
  assert.equal((await su(cat,'cat','ANN@x.test')).j.error,'email_taken')      // ignores case
  assert.equal((await su(cat,'cat','cat@x.test')).s,200)
  // editing: someone else's name is refused (any case), my own name in another case is fine, nothing else is lost
  assert.equal((await bob.patch('/api/me',{username:'ANN',bio:'hi'})).j.error,'username_taken')
  assert.equal((await bob.patch('/api/me',{username:'Bob'})).s,200)
  assert.equal((await bob.get('/api/me')).j.username,'Bob');await bob.patch('/api/me',{username:'bob'})
  // follow each other, ann makes a room and invites bob
  for(const [a,b,n] of [[ann,bob,'bob'],[bob,ann,'ann']])assert.equal((await a.post('/api/users/'+n+'/follow')).s,200)
  const room=(await ann.post('/api/rooms',{name:'Run',mode:'mutual',habits:[]})).j.id,other=(await ann.post('/api/rooms',{name:'Read',mode:'mutual',habits:[]})).j.id
  assert.deepEqual((await ann.get('/api/users/bob/invitable')).j.sort(),[room,other].sort())
  assert.equal((await ann.post('/api/users/bob/invite',{room_id:room})).s,200)
  let n=(await bob.get('/api/notifications')).j.find(x=>x.type==='room_invite');assert.equal(n.payload.username,'ann');assert.equal(n.payload.room_name,'Run')
  await ann.patch('/api/me',{username:'ann2',display_name:'Annie'});await ann.patch('/api/rooms/'+room,{name:'Run daily'})
  n=(await bob.get('/api/notifications')).j.find(x=>x.type==='room_invite');assert.equal(n.payload.username,'ann2');assert.equal(n.payload.display_name,'Annie');assert.equal(n.payload.room_name,'Run daily')
  // once bob is in a room it is no longer offered
  const token=(await ann.get(`/api/rooms/${room}/invite`)).j.token
  assert.equal((await bob.post('/api/join',{token})).j.status,'active')
  assert.deepEqual((await ann.get('/api/users/bob/invitable')).j,[other])
  console.log('account: ok')
})().catch(e=>{console.error(e);process.exit(1)})

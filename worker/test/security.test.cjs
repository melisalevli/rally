// Hashed sessions, per-account login limit, invite renewal on removal, write limit, headers, origin check.
const assert=require('node:assert'),path=require('path'),{makeEnv,Client}=require('./harness.cjs')
const app=require('./.out/index.js').default
;(async()=>{
  const env=makeEnv([path.join(__dirname,'../schema.sql')]),ann=new Client(app,env,'1.1.1.1'),bob=new Client(app,env,'2.2.2.2')
  for(const [c,u] of [[ann,'ann'],[bob,'bob']])assert.equal((await c.post('/api/signup',{username:u,email:u+'@x.test',password:'password1'})).s,200)
  const raw=ann.jar.slice(4),ids=(await env.DB.prepare('SELECT id FROM sessions').all()).results.map(r=>r.id)
  assert(!ids.includes(raw));assert.equal((await ann.get('/api/me')).s,200)
  const room=(await ann.post('/api/rooms',{name:'Run',mode:'mutual',habits:[]})).j.id
  const token=(await ann.get(`/api/rooms/${room}/invite`)).j.token
  await bob.post('/api/join',{token})
  const bobId=(await bob.get('/api/me')).j.id
  assert.equal((await ann.post(`/api/rooms/${room}/remove/${bobId}`)).s,200)
  await bob.post(`/api/rooms/${room}/archive/delete`)
  assert.equal((await bob.post('/api/join',{token})).j.error,'invalid_code')
  let s;for(let i=0;i<11;i++)s=(await new Client(app,env,'9.9.9.'+i).post('/api/login',{username:'BOB',password:'wrong-pass'})).s
  assert.equal(s,429)
  for(let i=0;i<121;i++)s=(await ann.patch('/api/me',{bio:'x'})).s
  assert.equal(s,429)
  const res=await app.fetch(new Request('http://x/'),env)
  assert.equal(res.headers.get('x-frame-options'),'DENY');assert.equal(res.headers.get('x-content-type-options'),'nosniff')
  const evil=await app.fetch(new Request('http://x/api/logout',{method:'POST',headers:{origin:'https://evil.test','content-type':'text/plain'}}),env)
  assert.equal(evil.status,403)
  console.log('security: ok')
})().catch(e=>{console.error(e);process.exit(1)})

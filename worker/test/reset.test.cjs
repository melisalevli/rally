// Forgotten password: request, single use, expiry, sessions, no account enumeration.
const assert=require('node:assert'),path=require('path'),{makeEnv,Client}=require('./harness.cjs')
const app=require('./.out/index.js').default
;(async()=>{
  const env=makeEnv([path.join(__dirname,'../schema.sql')]),mails=[]
  Object.assign(env,{BREVO_API_KEY:'k',MAIL_FROM:'Rally <a@x.test>',APP_URL:'https://x.test/'})
  global.fetch=async(u,o)=>{assert.equal(u,'https://api.brevo.com/v3/smtp/email');assert.equal(o.headers['api-key'],'k');mails.push(JSON.parse(o.body));return new Response('{}')}
  const a=new Client(app,env),b=new Client(app,env,'2.2.2.2')
  assert.equal((await a.post('/api/signup',{username:'ann',email:'ann@x.test',password:'oldpassword'})).s,200)
  const known=await b.post('/api/password/forgot',{email:'ANN@x.test'}),unknown=await b.post('/api/password/forgot',{email:'no@x.test'})
  assert.deepEqual(known,unknown);assert.equal(mails.length,1)
  assert.deepEqual(mails[0].sender,{name:'Rally',email:'a@x.test'});assert.deepEqual(mails[0].to,[{email:'ann@x.test'}])
  const token=/#reset\/([0-9a-f]{64})/.exec(mails[0].textContent)[1]
  assert.notEqual(env.DB.db.prepare('SELECT token_hash FROM password_resets').get().token_hash,token)
  assert.equal((await b.post('/api/password/reset',{token,password:'short'})).j.error,'weak_password')
  assert.equal((await b.post('/api/password/reset',{token,password:'newpassword'})).s,200)
  assert.equal((await b.post('/api/password/reset',{token,password:'another-one'})).j.error,'invalid_reset')
  assert.equal((await a.get('/api/me')).s,401)
  assert.equal((await b.post('/api/login',{username:'ann',password:'oldpassword'})).s,401)
  assert.equal((await b.post('/api/login',{username:'ann',password:'newpassword'})).s,200)
  await b.post('/api/password/forgot',{email:'ann@x.test'})
  const t2=/#reset\/([0-9a-f]{64})/.exec(mails[1].textContent)[1]
  env.DB.exec('UPDATE password_resets SET expires_at=0')
  assert.equal((await b.post('/api/password/reset',{token:t2,password:'newpassword2'})).j.error,'invalid_reset')
  for(let i=0;i<2;i++)await new Client(app,env,'3.3.3.'+i).post('/api/password/forgot',{email:'ann@x.test'})
  assert.equal(mails.length,3) // 3 per account per hour
  console.log('reset: ok')
})().catch(e=>{console.error(e);process.exit(1)})

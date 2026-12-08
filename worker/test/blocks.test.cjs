const {makeEnv,Client,TODAY}=require('./harness.cjs'),app=require('./.out/index.js').default
let pass=0,fail=0;const ok=(c,m,x)=>{c?pass++:(fail++,console.log('  FAIL:',m,x!==undefined?JSON.stringify(x):''))}
;(async()=>{
  const env=makeEnv([__dirname+'/../schema.sql']),db=env.DB
  const mk=async(n,ip)=>{const c=new Client(app,env,ip);const r=await c.post('/api/signup',{username:n,email:n+'@x.io',password:'password1'});c.id=r.j.id;return c}
  const ann=await mk('ann','9.0.0.1'),bob=await mk('bob','9.0.0.2'),cara=await mk('cara','9.0.0.3'),dan=await mk('dan','9.0.0.4')
  const room=(await ann.post('/api/rooms',{name:'R',icon:0,mode:'mutual',habits:[{title:'Run',category:null,days:127}]})).j
  const inv=(await ann.get(`/api/rooms/${room.id}/invite`)).j,hab=room.habits[0].id
  ok((await bob.post('/api/join',{token:inv.token})).s===200,'bob joins')
  ok((await cara.post('/api/join',{token:inv.token})).s===200,'cara joins')
  await bob.post(`/api/habits/${hab}/checkin`,{date:TODAY});await cara.post(`/api/habits/${hab}/checkin`,{date:TODAY})
  const ids=async w=>(await w.get(`/api/rooms/${room.id}`)).j.members.map(m=>m.user_id).sort().join()
  ok((await ids(ann)).includes(bob.id),'ann sees bob before the block')

  // join paths
  await dan.post('/api/users/ann/block',{})                                     // dan blocks ann
  let x=await dan.post('/api/join',{token:inv.token});ok(x.s===404&&x.j.error==='invalid_code','blocked with a member: join by link refused, nothing says why',x)
  x=await dan.post('/api/join',{code:inv.code});ok(x.s===404,'... and by code',x)
  ok(!db.db.prepare('SELECT 1 FROM room_members WHERE user_id=?').get(dan.id),'no membership row created')
  await dan.post('/api/users/ann/unblock',{})
  x=await dan.post('/api/join',{code:inv.code});ok(x.s===200&&x.j.status==='pending','after unblock a code join is pending again',x)
  await bob.post('/api/users/dan/block',{})                                      // block appears while the request is pending
  x=await ann.post(`/api/rooms/${room.id}/members/${dan.id}/approve`,{});ok(x.s===409&&x.j.error==='cannot_join','approval refused when a block appeared',x)
  ok(!!db.db.prepare("SELECT 1 FROM room_members WHERE user_id=? AND status='pending'").get(dan.id),'request stays pending')
  const pendSeenByBob=(await bob.get(`/api/rooms/${room.id}`)).j.pending.map(p=>p.user_id)
  ok(!pendSeenByBob.includes(dan.id),"bob does not see dan's pending request (blocked)",pendSeenByBob)
  await bob.post('/api/users/dan/unblock',{});await ann.post(`/api/rooms/${room.id}/members/${dan.id}/reject`,{})

  // direct invites (need mutual follows)
  const fol=async(a,b)=>{await a.post(`/api/users/${b.un}/follow`,{});await b.post(`/api/users/${a.un}/follow`,{})}
  ann.un='ann';dan.un='dan';await fol(ann,dan)
  await bob.post('/api/users/dan/block',{});                                    // dan is now blocked with bob, a member
  x=await ann.post('/api/users/dan/invite',{room_id:room.id});ok(x.s===409&&x.j.error==='cannot_join','direct invite refused: invitee is blocked with a member',x)
  await bob.post('/api/users/dan/unblock',{})
  x=await ann.post('/api/users/dan/invite',{room_id:room.id});ok(x.s===200,'invite fine without the block',x)
  await cara.post('/api/users/dan/block',{})
  x=await dan.post(`/api/rooms/${room.id}/invite-response`,{decision:'approve'});ok(x.s===409&&x.j.error==='cannot_join','accepting refused when a block appeared in between',x)
  ok(!db.db.prepare('SELECT 1 FROM room_members WHERE user_id=?').get(dan.id),'dan is not a member')
  ok(db.db.prepare("SELECT status FROM room_invites_direct WHERE to_user=?").get(dan.id).status==='rejected','the invite is closed')
  await cara.post('/api/users/dan/unblock',{})

  // existing members: rule 17
  await ann.post('/api/users/bob/block',{})
  const va=(await ann.get(`/api/rooms/${room.id}`)).j,vb=(await bob.get(`/api/rooms/${room.id}`)).j,vc=(await cara.get(`/api/rooms/${room.id}`)).j
  ok(!va.members.some(m=>m.user_id===bob.id)&&va.members.some(m=>m.user_id===cara.id),'ann no longer sees bob (she blocked him), still sees cara')
  ok(!vb.members.some(m=>m.user_id===ann.id)&&vb.members.some(m=>m.user_id===cara.id),'bob no longer sees ann (she blocked him)')
  ok(vc.members.length===3,'cara sees everyone')
  const tk=async w=>(await w.get(`/api/rooms/${room.id}/checkins?from=${TODAY}&to=${TODAY}`)).j.checkins.map(k=>k.user_id).sort().join()
  ok(await tk(ann)===cara.id,"ann sees only cara's tick",await tk(ann));ok((await tk(bob)).split(',').sort().join()===[bob.id,cara.id].sort().join(),"bob sees his own tick and cara's, not ann's");ok((await tk(cara)).split(',').length===2,'cara sees both ticks')
  ok(db.db.prepare('SELECT COUNT(*) n FROM checkins').get().n===2,'nothing deleted: the blocked person is still a member')
  await ann.post('/api/users/bob/unblock',{})
  ok((await ids(ann)).includes(bob.id),'unblock: visible again')
  // search lists people I already follow (as following), not myself, not people blocked either way
  const names=async(w,q)=>(await w.get('/api/users/search?q='+q)).j
  await ann.post('/api/users/cara/follow',{})
  let r=await names(ann,'ca');ok(r.length===1&&r[0].username==='cara'&&r[0].following===true&&r[0].requested===false,'search shows a followed account, flagged following',r)
  r=await names(ann,'bo');ok(r.length===1&&r[0].username==='bob'&&r[0].following===false,'a non-followed account is flagged not following',r)
  r=await names(ann,'an');ok(!r.some(u=>u.username==='ann'),'never myself',r)
  await ann.post('/api/users/cara/block',{});r=await names(ann,'ca');ok(r.length===0,'blocked accounts stay out of search',r)
  await ann.post('/api/users/cara/unblock',{})
  // notifications: "followed you" (public account) and "requested to follow" (private account). Nothing for unfollow, removal or approval.
  const notes=async w=>(await w.get('/api/notifications')).j
  const eve=await mk('eve','9.0.0.5'),fay=await mk('fay','9.0.0.6')
  await eve.post('/api/users/fay/follow',{})                                     // fay's account is public
  let n=await notes(fay);ok(n.length===1&&n[0].type==='followed'&&n[0].payload.username==='eve','public account: "followed you"',n)
  ok((await notes(eve)).length===0,'the follower gets nothing')
  await eve.post('/api/users/fay/unfollow',{});n=await notes(fay);ok(n.length===0,'unfollow: no notification, and the old "followed" disappears',n)
  await eve.post('/api/users/fay/follow',{});await eve.post('/api/users/fay/unfollow',{});await eve.post('/api/users/fay/follow',{})
  n=await notes(fay);ok(n.length===1,'follow, unfollow, follow again: still one note, no spam',n.length)
  await fay.post('/api/users/eve/remove-follower',{});n=await notes(fay);ok(n.length===0&&(await notes(eve)).length===0,'remove follower: nobody is notified, old note gone',n)
  await eve.post('/api/users/fay/follow',{});await fay.post('/api/users/eve/block',{});ok((await notes(fay)).length===0,'block clears it')
  await fay.post('/api/users/eve/unblock',{})
  db.exec("UPDATE users SET is_public=0 WHERE username='fay'")                   // now private
  x=await eve.post('/api/users/fay/follow',{});ok(x.j.status==='pending','private account: request')
  n=await notes(fay);ok(n.length===1&&n[0].type==='follow_request','"requested to follow" with Accept / Decline',n)
  x=await fay.post(`/api/follow-requests/${eve.id}/approve`,{});ok(x.s===200,'approve')
  ok((await notes(fay)).length===0,'approving leaves no "followed you" for the owner')
  ok((await notes(eve)).length===0,'...and nothing for the requester ("following approved" is not a notification)')
  db.exec("UPDATE users SET is_public=1 WHERE username='fay'");await eve.post('/api/users/fay/unfollow',{})
  db.exec("UPDATE users SET is_public=0 WHERE username='fay'");await eve.post('/api/users/fay/follow',{});await eve.post('/api/users/fay/unfollow',{})
  ok((await notes(fay)).length===0,'cancelling a pending request removes the request')
  await eve.post('/api/users/fay/follow',{});await fay.post(`/api/follow-requests/${eve.id}/reject`,{});ok((await notes(fay)).length===0&&(await notes(eve)).length===0,'rejecting notifies no one')
  db.exec("UPDATE users SET is_public=1 WHERE username='fay'");await eve.post('/api/users/fay/follow',{})
  db.exec(`UPDATE notifications SET created_at=${Date.now()-31*864e5} WHERE type='followed'`);ok((await notes(fay)).length===0,'a "followed" note older than 30 days is dropped')
  console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0)
})().catch(e=>{console.error(e);process.exit(2)})

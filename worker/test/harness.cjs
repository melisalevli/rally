// Runs the real worker (compiled by tsc to CommonJS) against node:sqlite through a minimal D1 shim.
const {DatabaseSync}=require('node:sqlite'),fs=require('fs'),path=require('path')
const norm=a=>a.map(v=>v===undefined?null:typeof v==='boolean'?+v:v)
class Stmt{constructor(db,sql,p=[]){this.db=db;this.sql=sql;this.p=p}
  bind(...a){return new Stmt(this.db,this.sql,norm(a))}
  _run(){return this.db.prepare(this.sql)}
  async first(){const r=this._run().get(...this.p);return r?{...r}:null}
  async all(){return {results:this._run().all(...this.p).map(r=>({...r})),success:true}}
  async run(){const r=this._run().run(...this.p);return {success:true,meta:{changes:Number(r.changes)}}}}
class D1{constructor(){this.db=new DatabaseSync(':memory:');this.db.exec('PRAGMA foreign_keys=OFF')}
  exec(sql){this.db.exec(sql)}
  prepare(sql){return new Stmt(this.db,sql)}
  async batch(list){this.db.exec('BEGIN');try{const out=[];for(const s of list)out.push(await s.run());this.db.exec('COMMIT');return out}catch(e){this.db.exec('ROLLBACK');throw e}}}
function makeEnv(schemaFiles){const DB=new D1();for(const f of schemaFiles)DB.exec(fs.readFileSync(f,'utf8'));return {DB,ASSETS:{fetch:()=>new Response('asset')}}}
class Client{constructor(app,env,ip='1.1.1.1'){this.app=app;this.env=env;this.jar='';this.ip=ip}
  async call(method,url,body){
    const r=await this.app.fetch(new Request('http://x'+url,{method,headers:{'content-type':'application/json','cf-connecting-ip':this.ip,...(this.jar?{cookie:this.jar}:{})},body:method==='GET'?undefined:JSON.stringify({today:TODAY,...body})}),this.env)
    const sc=r.headers.get('set-cookie');if(sc){const m=/sid=([^;]*)/.exec(sc);if(m)this.jar=m[1]?'sid='+m[1]:''}
    const j=await r.json().catch(()=>({}));return {s:r.status,j}}
  get(u){return this.call('GET',u)}post(u,b){return this.call('POST',u,b)}patch(u,b){return this.call('PATCH',u,b)}}
const TODAY=new Date().toISOString().slice(0,10)
module.exports={makeEnv,Client,TODAY,D1}

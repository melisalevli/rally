const enc=new TextEncoder()
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b))
const unb64=(s:string):Uint8Array<ArrayBuffer>=>{
  const bin=atob(s)
  const out=new Uint8Array(new ArrayBuffer(bin.length))
  for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i)
  return out
}
const derive=async(pw:string,salt:Uint8Array<ArrayBuffer>):Promise<Uint8Array<ArrayBuffer>>=>new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100_000},await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveBits']),256))
export async function hashPassword(pw:string){
  const salt=crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
  return `${b64(salt)}$${b64(await derive(pw,salt))}`
}
export async function verifyPassword(pw:string,stored:string){
  const [s='',h='']=stored.split('$'),a=await derive(pw,unb64(s)),b=unb64(h);let diff=a.length^b.length
  for(let i=0;i<a.length;i++)diff|=a[i]^(b[i]??0)
  return diff===0}
export const randomToken=(bytes=32)=>[...crypto.getRandomValues(new Uint8Array(bytes))].map(x=>x.toString(16).padStart(2,'0')).join('')
const ALPHA='ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I
export const inviteCode=()=>{const r=crypto.getRandomValues(new Uint8Array(8)),s=[...r].map(x=>ALPHA[x%ALPHA.length]).join('');return s.slice(0,4)+'-'+s.slice(4)}
export const sha256=async(s:string)=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))))
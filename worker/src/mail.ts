export type MailEnv={BREVO_API_KEY?:string;MAIL_FROM?:string;APP_URL?:string}
const text={
  en:{s:'Reset your Rally password',b:(u:string,l:string)=>`Hi ${u},\n\nOpen this link to choose a new password. It works once and expires in 30 minutes:\n${l}\n\nIf you did not ask for this, you can ignore this email.`},
  tr:{s:'Rally şifreni sıfırla',b:(u:string,l:string)=>`Merhaba ${u},\n\nYeni bir şifre belirlemek için bu bağlantıyı aç. Bağlantı bir kez çalışır ve 30 dakika geçerlidir:\n${l}\n\nBu isteği sen yapmadıysan bu e-postayı yok sayabilirsin.`}}
export async function sendReset(env:MailEnv,to:string,username:string,token:string,lang:unknown){
  const t=text[lang==='tr'?'tr':'en'],link=`${env.APP_URL!.replace(/\/+$/,'')}/#reset/${token}`
  // MAIL_FROM is "Name <address>" or a bare address; Brevo wants the two parts separately
  const from=env.MAIL_FROM!.match(/^\s*(.*?)\s*<([^>]+)>\s*$/),sender=from?{name:from[1]||'Rally',email:from[2]}:{name:'Rally',email:env.MAIL_FROM!.trim()}
  const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':env.BREVO_API_KEY!,'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify({sender,to:[{email:to}],subject:t.s,textContent:t.b(username,link)})})
  if(!r.ok)throw new Error(`brevo ${r.status}: ${await r.text()}`)
}

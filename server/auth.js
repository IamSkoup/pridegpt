import {randomBytes,randomUUID,createHash,scrypt,timingSafeEqual} from 'node:crypto';
import {relaySecret} from './relay.js';
import {promisify} from 'node:util';
import {auth,cloud,read,change,put,fail} from './store.js';
const derive=promisify(scrypt), hash=s=>createHash('sha256').update(s).digest('hex');
const cookie=req=>(req.headers.cookie||'').match(/(?:^|; )pride=([a-f0-9]{64})(?:;|$)/)?.[1];
export const profile=(uid,name,email)=>({uid,name,email,created:Date.now(),prefs:{},projects:[],gallery:[],history:[]});
export async function identify(req){
 if(cloud){
 const token=(req.headers.authorization||'').replace(/^Bearer /,'');let claims;
 if(process.env.PRIDE_RELAY==='true' && req.socket.remoteAddress==='127.0.0.1' && req.headers['x-pride-relay']===relaySecret){
  const account=await auth.getUser(decodeURIComponent(req.headers['x-pride-uid']));
  if(account.disabled)fail(403,'Аккаунт заблокирован');
  claims={uid:account.uid,email:account.email,name:account.displayName,email_verified:account.emailVerified,admin:account.customClaims?.admin===true};
 }else{
  if(!token)fail(401,'Войдите в аккаунт');
  try{claims=await auth.verifyIdToken(token,true);}catch{fail(401,'Сессия истекла');}
 }
 if(!claims.email_verified)fail(403,'Подтвердите электронную почту');
 const uid=claims.uid;if(!await read('u/'+uid))await change(['u/'+uid,'stats'],s=>{if(!s['u/'+uid]){s['u/'+uid]=profile(uid,claims.name||claims.email.split('@')[0],claims.email);(s.stats??={users:0}).users++;}});
 return {uid,admin:claims.admin===true};
 }
 const token=cookie(req), session=token&&await read('s/'+hash(token));if(!session||session.until<Date.now()||!await read('u/'+session.uid))fail(401,'Войдите в аккаунт');
 return {uid:session.uid,admin:false};
}
export async function localAuth(action,b,req,res){
 if(cloud)fail(404,'Используйте Firebase');
 if(action==='logout'){if(cookie(req))await put('s/'+hash(cookie(req)),undefined);res.setHeader('Set-Cookie','pride=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return {};}
 const email=String(b.email||'').trim().toLowerCase(),pw=String(b.password||'');
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>180||pw.length<8||pw.length>256)fail(400,'Введите email и пароль от 8 до 256 символов');
 const k='login/'+hash(email);let uid;
 if(action==='register'){uid=randomUUID();const salt=randomBytes(16).toString('hex'),digest=(await derive(pw,salt,64)).toString('hex');
 await change([k,'u/'+uid,'stats'],s=>{if(s[k])fail(409,'Адрес уже зарегистрирован');s[k]={uid,salt,digest};s['u/'+uid]=profile(uid,email.split('@')[0],email);(s.stats??={users:0}).users++;});}
 else if(action==='login'){const row=await read(k);const digest=await derive(pw,row?.salt||'absent',64);if(!row||!timingSafeEqual(digest,Buffer.from(row.digest,'hex')))fail(401,'Проверьте адрес и пароль');uid=row.uid;}
 else fail(404,'Не найдено');
 const raw=randomBytes(32).toString('hex');await put('s/'+hash(raw),{uid,until:Date.now()+604800000});
 res.setHeader('Set-Cookie','pride='+raw+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800');return {};
}
export const loginKey=email=>'login/'+hash(email);

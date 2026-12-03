import {startRelay} from './relay.js';
import {validateRelease} from './release.js';
import {assist} from './assist.js';
import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {cloud,read,put,change,auth,fail} from './store.js';
import {identify,localAuth,loginKey} from './auth.js';
import {webhook,link} from './billing.js';
import {catalogue} from './catalog.js';
import {config,generate,getImage} from './gateway.js';
import {activePlan,advanced,families,levels} from './policy.js';
const e=process.env,root=resolve('public'), ipHits=new Map();
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.json':'application/json','.webmanifest':'application/manifest+json'};
const json=(res,v)=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(v??{}));};
const idOK=x=>typeof x==='string'&&/^[a-z0-9-]{1,64}$/i.test(x);
async function body(req){if(!req.headers['content-type']?.includes('application/json'))fail(415,'Ожидается JSON');let size=0,arr=[];for await(const b of req){size+=b.length;if(size>(req.url==='/api/assist'?8500000:900000))fail(413,'Файл слишком велик');arr.push(b);}try{return JSON.parse(Buffer.concat(arr).toString());}catch{fail(400,'Ошибка JSON');}}
validateRelease(e);
const server=http.createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,method=req.method;
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
 if(!path.startsWith('/api/')){
 if(method!=='GET'&&method!=='HEAD')fail(405,'Метод недоступен');
 const f=resolve(root,'.'+decodeURIComponent(['/','/login','/register'].includes(path)?'/index.html':path));if(!f.startsWith(root+sep))fail(404,'Файл не найден');
 try{if(!(await stat(f)).isFile())fail(404,'Файл не найден');}catch{fail(404,'Файл не найден');}
 res.setHeader('Content-Type',(types[extname(f)]||'application/octet-stream')+'');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://apis.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.googleapis.com https://*.firebaseapp.com; frame-src 'self' https://*.firebaseapp.com; object-src 'none'; base-uri 'none'; form-action 'self'");
 res.end(method==='HEAD'?undefined:await readFile(f));return;}
 res.setHeader('Cache-Control','no-store');
 if(method!=='GET'&&req.headers.origin&&req.headers.origin!==(e.APP_URL||'http://localhost:4317')&&!( (e.HOST||'127.0.0.1')==='127.0.0.1' && ['localhost','127.0.0.1'].includes(new URL(req.headers.origin).hostname)&&new URL(req.headers.origin).host===req.headers.host))fail(403,'Недопустимый источник');
 const p=path.slice(5),b=method==='POST'?await body(req):{};
 if(p==='models'&&method==='GET')return json(res,await catalogue());
 if(p==='config'&&method==='GET'){const cfg=await config();return json(res,{cloud,localServal:e.LOCAL_SERVAL==='true',searchProvider:e.TAVILY_API_KEY?'Tavily':'Wiby + Wikipedia',plans:cfg.plans,families,firebase:cloud?{projectId:e.FIREBASE_PROJECT_ID,apiKey:e.PUBLIC_FIREBASE_API_KEY,authDomain:e.PUBLIC_FIREBASE_AUTH_DOMAIN,appId:e.PUBLIC_FIREBASE_APP_ID}:null});}
 if(p==='telegram'&&method==='POST'){await webhook(req,b);return json(res,{ok:true});}
 if(p.startsWith('auth/')&&method==='POST'){const ip=req.socket.remoteAddress,now=Date.now();let hits=ipHits.get(ip);if(!hits||hits.end<now)ipHits.set(ip,hits={n:0,end:now+60000});if(++hits.n>20)fail(429,'Повторите через минуту');return json(res,await localAuth(p.slice(5),b,req,res));}
 const {uid,admin}=await identify(req),key='u/'+uid,u=await read(key),plan=activePlan(u);
 if(p==='me'&&method==='GET')return json(res,{...u,plan,admin,meter:await read('meter/'+uid)||{}});
 if(p==='assist'&&method==='POST'){await assist(u,b,res);return res.end();}
 if(p.startsWith('artifact/')&&method==='GET'){const id=p.slice(9);if(!idOK(id))fail(400,'Неверный ID');const f=await read('artifact/'+uid+'/'+id);if(!f)fail(404,'Файл не найден');res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(f.name));return res.end(Buffer.from(f.data,'base64'));}
 if(p==='link'&&method==='POST')return json(res,await link(uid));
 if(p==='generate'&&method==='POST'){await generate(u,b,res);return res.end();}
 if(p.startsWith('image/')&&method==='GET'){let id=p.slice(6);if(!u.gallery.some(v=>v.id===id))fail(404,'Не найдено');res.setHeader('Content-Type','image/jpeg');return res.end(await getImage(uid,id));}
 if(p==='settings'&&method==='POST'){if(JSON.stringify(b).length>11000)fail(400,'Слишком длинные настройки');await change([key],s=>{s[key].name=String(b.name||u.name).slice(0,80);s[key].prefs=b.prefs||{};});return json(res,{});}
 if(p.startsWith('chat/')){const id=p.slice(5);if(!idOK(id))fail(400,'Неверный ID');const ck='chat/'+uid+'/'+id;
 if(method==='GET'){const row=await read(ck);if(!row)fail(404,'Чат не найден');return json(res,row);}
 await change([key,ck],s=>{let row=s[ck];if((row?.revision||0)!==b.revision)fail(409,'Версия изменилась. Откройте чат заново.');
 const list=s[key].history.filter(x=>x.id!==id);
 if(method==='DELETE'||b.remove){delete s[ck];s[key].history=list;return;}
 if(method!=='POST'||!Array.isArray(b.messages)||b.messages.length>500||Buffer.byteLength(JSON.stringify(b.messages))>650000||b.messages.some(x=>!['user','assistant'].includes(x.role)||typeof x.content!=='string'))fail(400,'Слишком большой или некорректный диалог');
 const meta={id,title:String(b.title||'Новый чат').slice(0,100),archived:!!b.archived,pinned:!!b.pinned,time:Date.now(),mode:['chat','work','code','image'].includes(b.mode)?b.mode:'chat'};
 if(list.length>=1500)fail(413,'Архивируйте данные через экспорт и освободите историю');
 s[ck]={...meta,family:families.includes(b.family)?b.family:'Serval',level:levels.includes(b.level)?b.level:'medium',revision:b.revision+1,messages:b.messages};s[key].history=[meta,...list];});return json(res,{revision:b.revision+1});}
 if(p==='project'){if(!advanced(plan))fail(403,'Требуется Primal');const k='project/'+uid;if(method==='GET')return json(res,await read(k)||{files:{},revision:0});
 if(method!=='POST'||!b.files||Object.keys(b.files).length>200||Buffer.byteLength(JSON.stringify(b.files))>500000||Object.entries(b.files).some(([n,v])=>typeof v!=='string'||!n||n.startsWith('/')||n.includes('..')||/[\\:\x00-\x1f]/.test(n)))fail(400,'Проверьте пути и размер проекта');
 await change([k],s=>{if((s[k]?.revision||0)!==b.revision)fail(409,'Проект изменился в другой вкладке');s[k]={files:b.files,revision:b.revision+1};});return json(res,{revision:b.revision+1});}
 if(p==='export'&&method==='GET')return json(res,{profile:u,chats:await Promise.all(u.history.map(h=>read('chat/'+uid+'/'+h.id))),project:await read('project/'+uid)});
 if(['erase-history','erase-account'].includes(p)&&method==='POST'&&b.confirm===p){
 if(p==='erase-account'&&(u.gallery.length||u.payments?.length))fail(409,'Удаление медиа и платёжных данных требует обращения в поддержку');
 for(const h of u.history)await put('chat/'+uid+'/'+h.id,undefined);
 if(p==='erase-account'){if(u.gallery.length||u.payments?.length)fail(409,'Удаление медиа и платёжных данных требует обращения в поддержку');for(const id of u.artifacts||[])await put('artifact/'+uid+'/'+id,undefined);if(cloud)await auth.deleteUser(uid);else await put(loginKey(u.email),undefined);for(const k of [key,'project/'+uid,'meter/'+uid,...(u.telegram?['tg/'+u.telegram]:[])])await put(k,undefined);}
 else await change([key],s=>{s[key].history=[];});return json(res,{});}
 if(p==='admin'){if(!admin)fail(403,'Требуется серверная роль администратора');
 if(method==='POST'){if(!b.plans||typeof b.prompt!=='string'||!Number.isFinite(b.dailyUSD)||!Number.isFinite(b.monthlyUSD)||b.dailyUSD<0||b.monthlyUSD<0)fail(400,'Проверьте конфигурацию');
 for(const [name,plan] of Object.entries((await config()).plans))for(const k of Object.keys(plan))if(!Number.isFinite(b.plans[name]?.[k])||b.plans[name][k]<0)fail(400,'Проверьте тарифы');
 const toolCosts={};for(const k of Object.keys((await config()).toolCosts)){const n=b.toolCosts?.[k];if(!Number.isSafeInteger(n)||n< -1||n>100000)fail(400,'Неверная стоимость инструмента');toolCosts[k]=n;}
 await put('config',{toolCosts,plans:b.plans,prompt:b.prompt,maintenance:!!b.maintenance,dailyUSD:b.dailyUSD,monthlyUSD:b.monthlyUSD});}
 return json(res,{config:await config(),stats:await read('stats'),usage:await read('spend')});}
 fail(404,'Не найдено');
 }catch(err){if(res.destroyed)return;if(res.headersSent){res.end(JSON.stringify({error:err.status?err.message:'Ответ прерван'})+'\n');return;}res.statusCode=err.status||500;json(res,{error:err.status?err.message:'Внутренняя ошибка сервера'});if(!err.status)console.error(err.name,err.code||'unexpected');}});
server.listen(Number(e.PORT||4317),e.HOST||'127.0.0.1',()=>console.log('PrideGPT listening on '+server.address().port));

if(e.PRIDE_RELAY==='true'&&cloud)server.once('listening',()=>startRelay(server.address().port));

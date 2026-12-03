import {kiloFetch} from './kilo-fetch.js';
import {readFileSync,mkdirSync,writeFileSync,readFileSync as load} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {read,change,fail,bucket,cloud} from './store.js';
import {allowed,activePlan,counted,maxTokens,defaultPrompt,defaultPlans} from './policy.js';
import {catalogue} from './catalog.js';
import {reserve,settle} from './meter.js';
import {defaults as toolCosts} from './tools.js';
const e=process.env,providers=JSON.parse(readFileSync(new URL('../providers.json',import.meta.url)));
export async function config(){return {toolCosts,plans:defaultPlans,prompt:defaultPrompt,maintenance:false,dailyUSD:Number(e.GLOBAL_DAILY_USD||0),monthlyUSD:Number(e.GLOBAL_MONTHLY_USD||0),...await read('config')};}
export async function* chunks(body){
 const decoder=new TextDecoder();
 async function* lines(){
  let buffer='';
  for await(const bytes of body){
   buffer+=decoder.decode(bytes,{stream:true});
   let end;
   while((end=buffer.indexOf('\n'))>=0){
    yield buffer.slice(0,end);
    buffer=buffer.slice(end+1);
   }
  }
  yield buffer+decoder.decode();
 }
 for await(const line of lines()){
  if(!line.startsWith('data:'))continue;
  const data=line.slice(5).trim();
  if(!data)continue;
  if(data==='[DONE]')return;
  let event;
  try{event=JSON.parse(data);}catch{fail(502,'Некорректное событие шлюза');}
  if(!event||typeof event!=='object'||event.error)fail(502,'Шлюз прервал ответ');
  yield event;
 }
 fail(502,'Поток прерван поставщиком');
}
export function billedTokens(usage,weight,reserved,delivered){
 const total=usage?.total_tokens;
 return Number.isSafeInteger(total)&&total>=0?total*weight:delivered?reserved:0;
}
export async function generate(user,b,res){
 const cfg=await config(),plan=activePlan(user),{mode,family,level,id}=b,uid=user.uid;
 if(!allowed(plan,mode,family,level))fail(403,'Режим или уровень недоступен на вашем тарифе');
 if(cfg.maintenance)fail(503,'Техническое обслуживание');
 if(!/^[a-f0-9-]{36}$/.test(id))fail(400,'Неверный идентификатор');
 if(mode==='image')return generateImage(user,b,cfg,plan,res);
 const local=e.LOCAL_SERVAL==='true'&&family==='Serval';

 if(!Array.isArray(b.messages)||!b.messages.length||b.messages.length>80)fail(400,'Некорректная история');
 const m=local?{id:'pride-local',inputUsdPerMillion:0,outputUsdPerMillion:0,reasoningEfforts:[],contextLength:8192,inputModalities:['text']}:(await catalogue())[family], prefs=user.prefs||{};
 if(!m)fail(503,'Бесплатная модель недоступна в каталоге Kilo. Выберите другую.');
 const messages=[{role:'system',content:cfg.prompt+'\nРежим '+mode+'. Предпочтения пользователя с меньшим приоритетом: '+JSON.stringify({style:prefs.style,length:prefs.length,instructions:prefs.instructions,memory:!b.temporary&&prefs.memoryEnabled?prefs.memory:''})},...b.messages.map(x=>{
 if(!['user','assistant'].includes(x.role)||typeof x.content!=='string')fail(400,'Неверное сообщение');
 return {role:x.role,content:x.content};})];
 if(b.image){if(!m.inputModalities.includes('image'))fail(422,'Этой модели нужен текстовый файл. Для изображений выберите модель с поддержкой изображений.');
 if(!/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(b.image)||b.image.length>650000)fail(400,'Неверное изображение');const last=messages.at(-1);last.content=[{type:'text',text:last.content},{type:'image_url',image_url:{url:b.image}}];}
 const input=Buffer.byteLength(JSON.stringify(messages))+256,output=maxTokens[level];
 if(input+output>m.contextLength)fail(413,'Контекст слишком велик. Начните новую ветку.');
 const weight=1+Object.keys(providers.freeModels).indexOf(family),bill=counted(plan,mode,level);
 const maximum=(input*m.inputUsdPerMillion+output*m.outputUsdPerMillion)/1e6;
 const budget=bill?(input+output)*weight:0;
 await reserve(uid,id,cfg.plans[plan],budget,false,maximum,cfg);
 const controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(115000)]);
 res.on('close',()=>controller.abort());let usage,delivered='',started=false;
 try{
 const effort=level==='low'||level==='medium'?(m.reasoningEfforts.includes('none')?'none':'low'):'high';
 const upstream=await (local?fetch:kiloFetch)((local?'http://127.0.0.1:4318/v1':providers.baseUrl)+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({model:m.id,messages,stream:true,stream_options:{include_usage:true},max_tokens:output,...(m.reasoningEfforts?.includes(effort)&&{reasoning:{effort}})})});
 if(!upstream.ok)fail(upstream.status===429?429:502,upstream.status===429?'Лимит бесплатного шлюза Kilo. Повторите позже.':'Шлюз моделей вернул HTTP '+upstream.status);
 started=true;res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'});
 for await(const event of chunks(upstream.body)){if(event.usage)usage=event.usage;const delta=event.choices?.[0]?.delta?.content;if(typeof delta==='string'){delivered+=delta;res.write(JSON.stringify({delta})+'\n');}}
 if(!delivered)fail(502,'Модель завершила генерацию без текста. Попробуйте более высокий уровень или повторите запрос.');
 res.write(JSON.stringify({done:true})+'\n');
 }finally{
 const actual=usage?(Number(usage.cost??((usage.prompt_tokens*m.inputUsdPerMillion+usage.completion_tokens*m.outputUsdPerMillion)/1e6))):started?maximum:0;
 await settle(uid,id,bill?billedTokens(usage,weight,budget,delivered):0,false,Number.isFinite(actual)&&actual>=0?actual:maximum);}
}
async function cf(model,payload){
 const url='https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(e.IMAGE_PROVIDER_ACCOUNT_ID)+'/ai/run/'+model;
 const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+e.IMAGE_PROVIDER_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(55000)});if(!r.ok)fail(502,'Workers AI вернул HTTP '+r.status);const j=await r.json();if(!j.success)fail(502,'Workers AI отказал в обработке');return j.result;
}
export async function getImage(uid,id){
 if(bucket)return (await bucket.file('images/'+uid+'/'+id+'.jpg').download())[0];
 return load((e.DATA_DIR||'data')+'/images/'+uid+'/'+id+'.jpg');
}
export async function generateImage(user,b,cfg,plan,res){
 const uid=user.uid,prompt=b.messages?.at(-1)?.content,usd=Number(e.IMAGE_MAX_USD);
 if(!e.IMAGE_PROVIDER_API_KEY||!e.IMAGE_PROVIDER_ACCOUNT_ID||e.IMAGE_APPROVED!=='true'||!Number.isFinite(usd)||usd<0||cloud&&!bucket)fail(503,'Генерация изображений пока не подключена');
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>2048)fail(400,'Описание должно содержать до 2048 символов');
 const units=cfg.toolCosts.generate_image;if(units<0)fail(403,'Генерация отключена');await reserve(uid,b.id,cfg.plans[plan],units,true,usd,cfg);
 let ok=false,started=false;
 try{
 started=true;const verdict=await cf('@cf/meta/llama-guard-3-8b',{messages:[{role:'user',content:prompt}]});
 if(String(verdict.response).trim().toLowerCase()!=='safe')fail(422,'Запрос не прошёл проверку безопасности');
 const result=await cf(providers.image.model,{prompt,steps:providers.image.steps}),bytes=Buffer.from(result.image||'','base64');if(bytes[0]!==255||bytes[1]!==216)fail(502,'Поставщик не прислал JPEG');
 const id=randomUUID();if(bucket)await bucket.file('images/'+uid+'/'+id+'.jpg').save(bytes,{contentType:'image/jpeg'});else{const dir=(e.DATA_DIR||'data')+'/images/'+uid;mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+id+'.jpg',bytes);}
 await change(['u/'+uid],s=>{s['u/'+uid].gallery.unshift({id,prompt,time:Date.now()});});
 ok=true;res.setHeader('Content-Type','application/json');res.write(JSON.stringify({image:id}));
 }finally{await settle(uid,b.id,ok?units:0,ok,started?usd:0);}
}

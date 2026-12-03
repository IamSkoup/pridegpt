import {catalogue} from './catalog.js';
import {kiloFetch} from './kilo-fetch.js';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,basename} from 'node:path';
import {put,read,change,fail} from './store.js';
import {advanced,activePlan} from './policy.js';
import {reserve,settle} from './meter.js';
import {search,openPage} from './search.js';
import {execute} from './sandbox.js';
export const defaults={web_search:160,open_webpage:120,read_file:240,create_file:420,create_archive:420,analyze_image:700,execute_python:360,execute_javascript:360,edit_project:380,generate_image:2000};
export const statuses={verify:'Проверка результата',web_search:'Поиск в интернете',open_webpage:'Изучение источников',read_file:'Чтение документа',create_file:'Создание файла',create_archive:'Создание файла',analyze_image:'Анализ изображения',execute_python:'Выполнение кода',execute_javascript:'Выполнение кода',edit_project:'Предпросмотр изменений',generate_image:'Генерация изображения'};
function worker(args){
 const bundled=resolve(process.env.USERPROFILE||'.','.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe');
 const py=process.env.PRIDE_PYTHON||(existsSync(bundled)?bundled:'python3');
 return new Promise((ok,no)=>{const p=spawn(py,['-I',fileURLToPath(new URL('./document_worker.py',import.meta.url))],{windowsHide:true,stdio:['pipe','pipe','ignore'],env:Object.fromEntries(['SYSTEMROOT','PATH','TMP','TEMP','PRIDE_FONT'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))});
 const tm=setTimeout(()=>p.kill(),14000);let data='';p.stdout.on('data',b=>{data+=b;if(data.length>6000000)p.kill();});p.on('error',no);p.stdin.on('error',()=>{});p.on('close',()=>{clearTimeout(tm);try{const j=JSON.parse(data);if(j.error)throw Error(j.error);ok(j);}catch(e){no(e);}});p.stdin.end(JSON.stringify(args));});
}
export async function invoke(name,args,ctx){
 const {user,cfg}=ctx,pl=activePlan(user),uid=user.uid,cost=cfg.toolCosts[name];
 if(!Object.hasOwn(defaults,name)||!Number.isSafeInteger(cost)||cost<0)fail(403,'Инструмент отключён');
 if(name==='generate_image')fail(422,'Для генерации откройте режим изображений');
 if(name==='edit_project'&&!advanced(pl))fail(403,'Требуется Primal');
 const id=randomUUID();await reserve(uid,id,cfg.plans[pl],cost,false,0,cfg);let good=false;
 try{ctx.status?.(name);
 let result;
 if(name==='web_search')result=await search(String(args.query||''));
 if(name==='open_webpage')result=await openPage(String(args.url));
 if(name==='read_file'){const f=ctx.files[args.index];if(!f)fail(400,'Нет вложения');result=await worker({op:'read',name:basename(f.name),data:f.data});}
 if(name==='execute_python'||name==='execute_javascript')result=await execute(name.slice(8),args.code);
 if(name==='edit_project'){if(!args.path||!args.content||args.path.includes('..'))fail(400,'Неверный путь');result={proposal:{path:args.path,content:args.content},preview:'Изменение требует применения в редакторе'};}
 if(name==='analyze_image'){const img=args.data;if(!/^data:image\/(png|jpeg|webp);base64,/.test(img)||img.length>1600000)fail(400,'Некорректное изображение');const local=process.env.VISION_FREE_ONLY==='true'&&process.env.VISION_BASE_URL;const vision=local?process.env.VISION_MODEL:Object.values(await catalogue()).find(m=>m.inputModalities.includes('image'))?.id;if(!vision)fail(503,'Бесплатная модель для изображений сейчас недоступна');const r=await (local?fetch:kiloFetch)((local||'https://ai-gateway.kilo.ai/api/v1')+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',...(local&&process.env.VISION_API_KEY&&{Authorization:'Bearer '+process.env.VISION_API_KEY})},body:JSON.stringify({model:vision,...(!local&&{reasoning:{effort:'none'}}),max_tokens:512,messages:[{role:'user',content:[{type:'text',text:args.question||'Опиши видимое изображение, текст и данные. Отметь неуверенность.'},{type:'image_url',image_url:{url:img}}]}]}),signal:AbortSignal.timeout(45000)});if(!r.ok)fail(502,'Vision HTTP '+r.status);const content=(await r.json()).choices?.[0]?.message?.content;if(!content)fail(502,'Модель не прислала описание изображения');result={text:content};}
 if(['create_archive','create_file'].includes(name)){
 const fileName=basename(String(args.name||'result.zip')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,120);
 const payload=await worker({op:'create',name:fileName,text:String(args.text||'').slice(0,120000),files:args.files});
 if(payload.size>600000)fail(413,'Созданный файл превышает 600 КБ');ctx.status?.('verify');await worker({op:'read',name:fileName,data:payload.data});const fileId=randomUUID();
 const f={id:fileId,name:fileName,size:payload.size,preview:String(args.text||Object.keys(args.files||{}).join('\n')).slice(0,400)};
 await change(['artifact/'+uid+'/'+fileId,'u/'+uid],s=>{if(!s['u/'+uid])fail(401,'Аккаунт недоступен');s['artifact/'+uid+'/'+fileId]={...f,data:payload.data};(s['u/'+uid].artifacts??=[]).push(fileId);});result={file:f};}
 good=true;return result;
 }catch(e){fail(e.status||422,e.message);}finally{await settle(uid,id,good?cost:0,false,0);}
}
export {worker as documentWorker};

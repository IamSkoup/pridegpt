import {getFirestore} from 'firebase-admin/firestore';
import {randomBytes} from 'node:crypto';

export const relaySecret=randomBytes(32).toString('hex');
const routes=/^(models|me|assist|settings|project|export|link|erase-history|erase-account|admin|(chat|artifact|image)\/[a-z0-9-]{1,64})$/i;
export function startRelay(port){
 const db=getFirestore();
 async function handle(ref){
  const row=await db.runTransaction(async tx=>{
   const value=(await tx.get(ref)).data();
   if(value?.state!=='queued')return;
   tx.update(ref,{state:'running',body:''});
   return value;
  });
  if(!row)return;
  const controller=new AbortController();
  const stop=ref.onSnapshot(s=>{
   const v=s.data();
   if(v?.id!==row.id || v.state==='cancelled')controller.abort();
  },()=>controller.abort());
  const publish=fields=>db.runTransaction(async tx=>{
   const v=(await tx.get(ref)).data();
   if(v?.id===row.id&&v.state==='running')tx.update(ref,fields);
   else controller.abort();
  });
  try{
   const parts=ref.path.split('/');
   if(parts.length!==4||parts[0]!=='users'||!(parts[3]==='current'||(parts[3]==='generation'&&row.path==='assist'))||!routes.test(row.path)||Date.now()-row.created.toMillis()>160000)throw Error('Недействительный запрос');
   const response=await fetch('http://127.0.0.1:'+port+'/api/'+row.path,{
    method:row.body==='null'?'GET':'POST',headers:{'Content-Type':'application/json','X-Pride-Relay':relaySecret,'X-Pride-Uid':encodeURIComponent(parts[1])},
    body:row.body==='null'?undefined:row.body,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(140000)])
   });
   if(!response.ok)throw Error((await response.json()).error||'Ошибка сервера');
   const type=response.headers.get('content-type')||'application/octet-stream';
   const buffers=[];
   let size=0, last=0;
   for await(const bytes of response.body){
    size+=bytes.length;
    if(size>680000)throw Error('Ответ превышает лимит передачи 680 КБ');
    buffers.push(bytes);
    if(type.includes('ndjson')&&Date.now()-last>=350){
     await publish({type,output:Buffer.concat(buffers,size).toString('base64')});
     last=Date.now();
    }
   }
   await publish({state:'done',type,output:Buffer.concat(buffers,size).toString('base64')});
  }catch(e){await publish({state:'error',error:e.message.slice(0,300)});}
  finally{stop();controller.abort();}
 }
 const listen=()=>db.collectionGroup('prideGatewayRequests').where('state','==','queued').onSnapshot(s=>{
  for(const change of s.docChanges())if(change.type!=='removed')handle(change.doc.ref).catch(e=>console.error('Relay request failed',e.code));
 },e=>{console.error('Relay listener',e.code||e.message.slice(0,220));setTimeout(listen,15000);});
 listen();
}

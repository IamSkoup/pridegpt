import {getFirestore} from 'firebase-admin/firestore';
import {randomBytes} from 'node:crypto';

export const relaySecret=randomBytes(32).toString('hex');
const routes=/^(me|assist|settings|project|export|link|erase-history|erase-account|admin|(chat|artifact|image)\/[a-z0-9-]{1,64})$/i;
export function startRelay(port){
 const db=getFirestore();
 const apply=(ref,id,fields)=>db.runTransaction(async tx=>{
  const row=(await tx.get(ref)).data();
  if(row?.id!==id||row.state!=='running')return;
  tx.update(ref,{...fields,body:''});
 });
 async function handle(ref){
  const row=await db.runTransaction(async tx=>{
   const value=(await tx.get(ref)).data();
   if(value?.state!=='queued')return;
   tx.update(ref,{state:'running'});
   return value;
  });
  if(!row)return;
  try{
   const parts=ref.path.split('/');
   if(parts.length!==4||parts[0]!=='users'||parts[3]!=='current'||!routes.test(row.path)||Date.now()-row.created.toMillis()>160000)throw Error('Недействительный запрос');
   const response=await fetch('http://127.0.0.1:'+port+'/api/'+row.path,{
    method:row.body==='null'?'GET':'POST',headers:{'Content-Type':'application/json','X-Pride-Relay':relaySecret,'X-Pride-Uid':encodeURIComponent(parts[1])},
    body:row.body==='null'?undefined:row.body,signal:AbortSignal.timeout(140000)
   });
   if(!response.ok)throw Error((await response.json()).error||'Ошибка сервера');
   const bytes=Buffer.from(await response.arrayBuffer());
   if(bytes.length>680000)throw Error('Ответ превышает лимит передачи 680 КБ');
   await apply(ref,row.id,{state:'done',type:response.headers.get('content-type')||'application/octet-stream',output:bytes.toString('base64')});
  }catch(e){await apply(ref,row.id,{state:'error',error:e.message.slice(0,300)});}
 }
 const listen=()=>db.collectionGroup('prideRequests').where('state','==','queued').onSnapshot(s=>{
  for(const change of s.docChanges())if(change.type!=='removed')handle(change.doc.ref).catch(()=>console.error('Relay request failed'));
 },e=>{console.error('Relay listener',e.message);setTimeout(listen,15000);});
 listen();
}

import {getApp} from 'firebase/app';
import {getAuth} from 'firebase/auth';
import {getFirestore,doc,onSnapshot,setDoc,runTransaction,serverTimestamp} from 'firebase/firestore';
export async function hosted(path,data,raw,signal){
 if(path==='config')return (await fetch('/hosting-config.json',{cache:'no-store'})).json();
 const user=getAuth(getApp()).currentUser;
 if(!user?.emailVerified)throw Error('Войдите и подтвердите электронную почту');
 const db=getFirestore(),ref=doc(db,'users',user.uid,'prideGatewayRequests',path==='assist'?'generation':'current');
 const id=crypto.randomUUID(),body=JSON.stringify(data??null);
 if(new Blob([body]).size>700000)throw Error('Для публичного сервера уменьшите размер вложений до 700 КБ вместе с историей');
 signal?.throwIfAborted();
 await setDoc(ref,{id,path,body,state:'queued',created:serverTimestamp()});
 let stop=()=>{},cancel,offset=0;
 const stream=new ReadableStream({
  start(controller){
   const finish=()=>{clearTimeout(timer);stop();signal?.removeEventListener('abort',cancel);};
   cancel=()=>{
    finish();
    runTransaction(db,async tx=>{
     const r=(await tx.get(ref)).data();
     if(r?.id===id&&['queued','running'].includes(r.state))tx.update(ref,{state:'cancelled'});
    }).catch(()=>{});
    controller.error(new DOMException('Остановлено','AbortError'));
   };
   const timer=setTimeout(()=>{finish();controller.error(Error('Сервер PrideGPT не успел ответить'));},150000);
   stop=onSnapshot(ref,snap=>{
    const r=snap.data();
    if(!r||r.id!==id){finish();controller.error(Error('Открыт другой запрос'));return;}
    if(['error','cancelled'].includes(r.state)){finish();controller.error(Error(r.error||'Остановлено'));return;}
    if(r.output){
     const bytes=Uint8Array.from(atob(r.output),c=>c.charCodeAt(0));
     if(bytes.length>offset){controller.enqueue(bytes.subarray(offset));offset=bytes.length;}
    }
    if(r.state==='done'){finish();controller.close();}
   },e=>{finish();controller.error(e);});
   signal?.addEventListener('abort',cancel,{once:true});
   if(signal?.aborted)cancel();
  }
 });
 const response=new Response(stream);
 return raw?response:response.json();
}

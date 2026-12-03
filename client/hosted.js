import {getApp} from 'firebase/app';
import {getAuth} from 'firebase/auth';
import {getFirestore,doc,onSnapshot,setDoc,serverTimestamp} from 'firebase/firestore';

export async function hosted(path,data,raw,signal){
 if(path==='config'){
  const response=await fetch('/hosting-config.json');
  return response.json();
 }
 const user=getAuth(getApp()).currentUser;
 if(!user?.emailVerified)throw Error('Войдите и подтвердите электронную почту');
 const ref=doc(getFirestore(),'users',user.uid,'prideRequests','current');
 const id=crypto.randomUUID(),body=JSON.stringify(data??null);
 if(new Blob([body]).size>700000)throw Error('Запрос превышает лимит публичного сервера 700 КБ');
 await setDoc(ref,{id,path,body,state:'queued',created:serverTimestamp()});
 const result=await new Promise((resolve,reject)=>{
  let stop=()=>{};
  const finish=(fn,value)=>{stop();clearTimeout(timer);signal?.removeEventListener('abort',abort);fn(value);};
  const abort=()=>finish(reject,new DOMException('Остановлено','AbortError'));
  const timer=setTimeout(()=>finish(reject,Error('Сервер модели не успел ответить')),150000);
  stop=onSnapshot(ref,snap=>{
   const row=snap.data();
   if(row?.id!==id)return;
   if(row.state==='error')finish(reject,Error(row.error));
   if(row.state==='done')finish(resolve,row);
  },error=>finish(reject,error));
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)abort();
 });
 const bytes=Uint8Array.from(atob(result.output),c=>c.charCodeAt(0));
 const response=new Response(bytes,{headers:{'Content-Type':result.type}});
 return raw?response:response.json();
}

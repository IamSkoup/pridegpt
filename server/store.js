import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const cloud = Boolean(process.env.FIREBASE_PROJECT_ID);
let db, firestore, auth, bucket;
if (cloud) {
  const { initializeApp, cert, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getAuth } = await import('firebase-admin/auth');
  const { getStorage } = await import('firebase-admin/storage');
  const e = process.env;
  initializeApp({projectId:e.FIREBASE_PROJECT_ID,storageBucket:e.FIREBASE_STORAGE_BUCKET,credential:e.FIREBASE_PRIVATE_KEY?cert({projectId:e.FIREBASE_PROJECT_ID,clientEmail:e.FIREBASE_CLIENT_EMAIL,privateKey:e.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n')}):applicationDefault()});
  firestore=getFirestore(); auth=getAuth(); if(e.FIREBASE_STORAGE_BUCKET) bucket=getStorage().bucket();
} else {
  if(process.env.NODE_ENV==='production') throw Error('Production requires FIREBASE_PROJECT_ID');
  mkdirSync(process.env.DATA_DIR||'data',{recursive:true});
  db=new DatabaseSync((process.env.DATA_DIR||'data')+'/pride.sqlite');
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS docs(k TEXT PRIMARY KEY,v TEXT NOT NULL)');
}
export {cloud,auth,bucket};
const ref=k=>firestore.collection('pride').doc(createHash('sha256').update(k).digest('hex'));
export async function read(k){
  if(cloud)return (await ref(k).get()).data()?.value;
  const row=db.prepare('SELECT v FROM docs WHERE k=?').get(k); return row&&JSON.parse(row.v);
}
// Read all keys before writing, on both storage engines. The synchronous callback may be retried.
export async function change(keys,fn){
  keys=[...new Set(keys)];
  if(cloud)return firestore.runTransaction(async tx=>{
    const rows=await Promise.all(keys.map(k=>tx.get(ref(k))));
    const state=Object.fromEntries(keys.map((k,i)=>[k,rows[i].data()?.value]));
    const result=fn(state); for(const k of keys){if(state[k]===undefined)tx.delete(ref(k));else tx.set(ref(k),{key:k,value:state[k]});}return result;
  });
  db.exec('BEGIN IMMEDIATE');
  try{
    const state={};for(const k of keys){const row=db.prepare('SELECT v FROM docs WHERE k=?').get(k);state[k]=row&&JSON.parse(row.v);}
    const result=fn(state);
    for(const k of keys){if(state[k]===undefined)db.prepare('DELETE FROM docs WHERE k=?').run(k);else db.prepare('INSERT OR REPLACE INTO docs VALUES(?,?)').run(k,JSON.stringify(state[k]));}
    db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export const put=(key,value)=>change([key],s=>{s[key]=value;});
export function fail(status,message){throw Object.assign(Error(message),{status});}

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'pride-check-'));delete process.env.FIREBASE_PROJECT_ID;
const {documentWorker,invoke,defaults}=await import('../server/tools.js');
const {execute}=await import('../server/sandbox.js');
const {read,put}=await import('../server/store.js');
const {defaultPlans,allowed,resetAt,counted}=await import('../server/policy.js');
const {reserve,settle}=await import('../server/meter.js');
const {confirmPayment}=await import('../server/billing.js');
const {openPage}=await import('../server/search.js');
for(const ext of ['pdf','docx','xlsx','pptx','zip','txt','csv','json','xml','log','html','css','js','py','java','cpp']){
 test('Создание и чтение '+ext,async()=>{const name='test.'+ext,text=ext==='json'?'{"test":42}':ext==='xml'?'<test>42</test>':ext==='xlsx'?'Значение,Формула\n42,=A2*2':'Проверка 42';
 const created=await documentWorker({op:'create',name,text});assert.ok(created.size>0);const result=await documentWorker({op:'read',name,data:created.data});assert.match(result.text,/42/);if(ext==='xlsx')assert.match(result.text,/=A2\*2/);});}
test('XML DTD и вложения без поддержки',async()=>{await assert.rejects(documentWorker({op:'read',name:'a.xml',data:Buffer.from('<!DOCTYPE a><a/>').toString('base64')}));});
test('WASM исполняет обе программы',async()=>{assert.equal((await execute('python','print(sum(range(5)))')).output,'10\n');assert.equal((await execute('javascript','console.log(6*7)')).output,'42\n');});
test('В WASM нет сети, Node и файловой системы. Цикл прерывается',async()=>{assert.match((await execute('javascript','console.log(typeof fetch, typeof process, typeof require)')).output,/undefined undefined undefined/);await assert.rejects(execute('javascript','while(true){}'));});
test('Локальные URL недоступны',async()=>{await assert.rejects(openPage('https://127.0.0.1/'));await assert.rejects(openPage('file:///etc/hosts'));});
test('Тарифы и окна',()=>{for(const p of Object.keys(defaultPlans)){assert.equal(allowed(p,'code','Lion','ultra'),['Primal','Apex','King'].includes(p));assert.equal(allowed(p,'chat','Serval','max'),p!=='Free');}assert.equal(counted('King','chat','max'),false);assert.equal(resetAt('five',100),18000100);assert.equal(resetAt('week',100),604800100);assert.equal(new Date(resetAt('day',Date.parse('2026-12-03T20:59:00Z'))).toISOString(),'2026-12-03T21:00:00.000Z');});
test('Атомарный резерв, возврат и повторная доставка',async()=>{const cfg={dailyUSD:0,monthlyUSD:0};await reserve('quota','a',defaultPlans.Free,500,false,0,cfg);await assert.rejects(reserve('quota','b',defaultPlans.Free,500,false,0,cfg));await settle('quota','a',30,false,0);await settle('quota','a',30,false,0);assert.equal((await read('meter/quota')).day.used,30);await assert.rejects(reserve('quota','a',defaultPlans.Free,500,false,0,cfg));});
test('Stars: неверная сумма и повторное событие',async()=>{await put('invoice/i',{uid:'tester',tg:'123',amount:40,plan:'Primal'});await put('u/tester',{name:'QA'});await put('tg/123','tester');const p={invoice_payload:'i',currency:'XTR',total_amount:40,subscription_expiration_date:Math.floor(Date.now()/1000)+86400,telegram_payment_charge_id:'synthetic-1'};await assert.rejects(confirmPayment('123',{...p,total_amount:1}));await confirmPayment('123',p);await confirmPayment('123',p);assert.equal((await read('u/tester')).payments.length,1);});
test('Файл сохраняется только в пространстве автора. Отключение инструмента',async()=>{const user={uid:'writer'};await put('u/writer',user);const cfg={plans:defaultPlans,toolCosts:{...defaults},dailyUSD:0,monthlyUSD:0};const r=await invoke('create_file',{name:'example.txt',text:'Привет'},{user,cfg});assert.ok(await read('artifact/writer/'+r.file.id));assert.equal(await read('artifact/other/'+r.file.id),undefined);cfg.toolCosts.create_file=-1;await assert.rejects(invoke('create_file',{}, {user,cfg}));});

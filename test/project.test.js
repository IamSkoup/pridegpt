import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'pride-project-test-'));delete process.env.FIREBASE_PROJECT_ID;
const {invoke,defaults}=await import('../server/tools.js');const {defaultPlans}=await import('../server/policy.js');
test('Предложение изменения файла доступно с Primal и требует применения',async()=>{
 const user={uid:'qa'},cfg={plans:defaultPlans,toolCosts:defaults,dailyUSD:0,monthlyUSD:0},args={path:'main.js',content:'console.log(42)'};
 await assert.rejects(invoke('edit_project',args,{user,cfg}));user.subscription={plan:'Primal',until:Date.now()+3600000};
 const {proposal}=await invoke('edit_project',args,{user,cfg});assert.deepEqual(proposal,args);
 const {read}=await import('../server/store.js');assert.equal(await read('project/qa'),undefined);
});
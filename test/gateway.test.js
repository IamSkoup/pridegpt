import test from 'node:test';
import assert from 'node:assert/strict';
import {chunks,billedTokens} from '../server/gateway.js';

test('stream preserves split Unicode and accepts a final marker without newline',async()=>{
 const packet=Buffer.from('data: {"text":"ёж"}\r\n\r\ndata: [DONE]');
 const frames=await Array.fromAsync(chunks(Array.from(packet,byte=>Buffer.from([byte]))));
 assert.deepEqual(frames,[{text:'ёж'}]);
});
test('truncated stream cannot report success',async()=>{
 await assert.rejects(Array.fromAsync(chunks([Buffer.from('data: {}\n')])),/Поток прерван/);
});
test('invalid usage cannot corrupt the quota balance',()=>{
 for(const usage of [{},null,{total_tokens:-1},{total_tokens:'7'}]){
  assert.equal(billedTokens(usage,2,40,true),40);
 }
 assert.equal(billedTokens({total_tokens:7},2,40,true),14);
 assert.equal(billedTokens(null,2,40,false),0);
});

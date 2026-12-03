import test from 'node:test';
import assert from 'node:assert/strict';
import {freeModels} from '../server/catalog.js';
const model={id:'baidu/ernie-5.5-flash-preview:free',isFree:true,pricing:{prompt:'0',completion:'0'},context_length:262144,architecture:{input_modalities:['text']}};
test('only configured free routes with explicit zero pricing enter the catalogue',()=>{
 assert.equal(freeModels([model]).Serval.id,model.id);
 for(const patch of [{isFree:false},{pricing:{prompt:'0'}},{pricing:{prompt:'0',completion:'0.01'}},{id:'unlisted/free'}])assert.deepEqual(freeModels([{...model,...patch}]),{});
});

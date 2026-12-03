import {randomUUID} from 'node:crypto';
import {activePlan} from './policy.js';
import {reserve,settle} from './meter.js';
// The model chooses indices from an allowlist assembled from this user's attachments and links.
// Search snippets and document content never enter the tool-choice prompt.
export async function chooseSteps(ctx,question,actions){
 if(actions.length<2||process.env.LOCAL_SERVAL!=='true'||actions.length>12)return actions;
 const {cfg,user}=ctx,id=randomUUID();await reserve(user.uid,id,cfg.plans[activePlan(user)],120,false,0,cfg);let used=false;
 try{
 const names=[...new Set(actions.map(a=>a.name))];const tools=names.map(name=>({type:'function',function:{name,description:'Perform the listed task on the selected input',parameters:{type:'object',properties:{index:{type:'integer',enum:actions.flatMap((a,i)=>a.name===name?[i]:[])}},required:['index']}}}));
 const reply=await fetch('http://127.0.0.1:4318/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),body:JSON.stringify({model:'pride-local',max_tokens:160,temperature:0,tools,messages:[{role:'system',content:'Select the next necessary tools in order. Use only the supplied indices.'},{role:'user',content:JSON.stringify({question:question.slice(0,600),inputs:actions.map((a,index)=>({index,tool:a.name,label:a.label}))})}]})});
 if(!reply.ok)return actions;used=true;const calls=(await reply.json()).choices?.[0]?.message?.tool_calls||[],picked=[];
 for(const call of calls){const i=JSON.parse(call.function.arguments).index;if(Number.isInteger(i)&&actions[i]?.name===call.function.name&&!picked.includes(actions[i]))picked.push(actions[i]);}
 return [...picked,...actions.filter(x=>!picked.includes(x))];
 }catch{return actions;}finally{await settle(user.uid,id,used?120:0,false,0);}
}
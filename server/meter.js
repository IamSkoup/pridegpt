import {change,fail} from './store.js';
import {resetAt,windows} from './policy.js';
function reserveWindow(state,k,limit,amount,now){
 let w=state[k];if(!w||w.end<=now)w=state[k]={used:0,end:resetAt(k,now)};
 if(w.used+amount>limit)fail(429,'Лимит исчерпан до '+new Date(w.end).toISOString());
 w.used+=amount;return w.end;
}
export async function reserve(uid,id,plan,cost,image,usd,config){
 const keys=['meter/'+uid,'spend','operation/'+uid+'/'+id];
 return change(keys,s=>{
 const [m,g,r]=keys;if(s[r])fail(409,'Этот запрос уже обработан');
 const now=Date.now(),meter=s[m]??={},global=s[g]??={};
 if(meter.busy>now)fail(429,'Дождитесь завершения текущего запроса');
 if(!meter.rate||meter.rate.end<=now)meter.rate={end:now+60000,n:0};if(++meter.rate.n>30)fail(429,'До 30 операций в минуту');
 const rows=[];for(const [k,[lim,n]] of Object.entries(windows(plan,cost,image)))rows.push([m,k,reserveWindow(meter,k,lim,n,now),n]);
 for(const [k,lim] of [['day',config.dailyUSD],['month',config.monthlyUSD]])rows.push([g,k,reserveWindow(global,k,lim,usd,now),usd]);
 meter.busy=now+150000;meter.operation=id;meter.last=now;s[r]={rows};});
}
export async function settle(uid,id,cost,image,usd){
 const keys=['meter/'+uid,'spend','operation/'+uid+'/'+id];
 await change(keys,s=>{const [m,g,r]=keys;if(!s[r]?.rows)return;
 for(const [doc,k,end,n] of s[r].rows){let w=s[doc]?.[k];if(w?.end===end)w.used+=Math.min(n,doc===g?usd:k==='images'?Number(image):cost)-n;}
 if(s[m].operation===id)s[m].busy=0;s[r]={finished:Date.now(),cost,usd};s[g].requests=(s[g].requests||0)+1;s[g].images=(s[g].images||0)+Number(image);
 });}

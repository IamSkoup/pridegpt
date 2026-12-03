import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {read,change,put,fail,cloud} from './store.js';
import {activePlan,defaultPlans} from './policy.js';
const env=process.env,hash=v=>createHash('sha256').update(String(v)).digest('hex');
export const tokenKey=t=>'link/'+hash(t);
export async function link(uid){
 if(!env.TELEGRAM_BOT_USERNAME||!env.TELEGRAM_BOT_TOKEN)fail(503,'Бот ещё не подключён');
 const t=randomBytes(24).toString('hex');await put(tokenKey(t),{uid,until:Date.now()+600000});return {url:'https://t.me/'+env.TELEGRAM_BOT_USERNAME+'?start='+t};
}
export async function bot(method,body){
 const response=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(9000)});
 const data=await response.json();if(!data.ok)fail(502,'Telegram отклонил операцию');return data.result;
}
const approved=()=>cloud&&env.PAYMENTS_ENABLED==='true';
const amount=p=>Number(env['XTR_'+String(p).toUpperCase()]);
export async function confirmPayment(tg,payment){
 const order=await read('invoice/'+payment.invoice_payload);
 if(!order||order.tg!==tg||payment.currency!=='XTR'||payment.total_amount!==order.amount||!Number.isSafeInteger(payment.subscription_expiration_date))fail(400,'Неверные данные оплаты');
 const u='u/'+order.uid,k='charge/'+hash(payment.telegram_payment_charge_id),bind='tg/'+tg;
 await change([u,k,bind],s=>{
 if(s[k])return;if(!s[u]||s[bind]!==order.uid)fail(409,'Привязка изменилась');
 const until=payment.subscription_expiration_date*1000,p={plan:order.plan,until,charge:payment.telegram_payment_charge_id,amount:order.amount,time:Date.now()};
 s[k]={uid:order.uid,tg};(s[u].payments??=[]).push(p);
 if(until>=(s[u].subscription?.until||0))s[u].subscription={...p,rootCharge:payment.is_recurring&&!payment.is_first_recurring?s[u].subscription?.rootCharge||p.charge:p.charge};});
}
export async function webhook(req,b){
 const secret=env.TELEGRAM_WEBHOOK_SECRET;if(!secret||!timingSafeEqual(Buffer.from(hash(secret)),Buffer.from(hash(req.headers['x-telegram-bot-api-secret-token']||''))))fail(403,'Доступ закрыт');
 const m=b.message,q=b.pre_checkout_query,tg=String((m||q)?.from?.id||'');if(!tg||m&&m.chat.type!=='private')return;
 const uid=await read('tg/'+tg),user=uid&&await read('u/'+uid),[command,arg]=String(m?.text||'').trim().split(/\s+/);
 const send=(text,extra={})=>bot('sendMessage',{chat_id:tg,text,...extra});
 if(q){const o=await read('invoice/'+q.invoice_payload);const ok=Boolean(approved()&&o&&o.uid===uid&&o.tg===tg&&o.until>Date.now()&&q.currency==='XTR'&&o.amount===q.total_amount&&amount(o.plan)===o.amount);
 await bot('answerPreCheckoutQuery',{pre_checkout_query_id:q.id,ok,...(!ok&&{error_message:'Счёт недействителен. Откройте /plans.'})});return;}
 if(m.refunded_payment){const p=m.refunded_payment,key='charge/'+hash(p.telegram_payment_charge_id),charge=await read(key);if(!charge||charge.tg!==tg)return;const k='u/'+charge.uid;await change([k,key],s=>{const account=s[k];const payment=account?.payments?.find(x=>x.charge===p.telegram_payment_charge_id);if(!payment||payment.refunded||p.currency!=='XTR'||p.total_amount!==payment.amount)return;payment.refunded=true;s[key].refunded=true;if(account.subscription?.charge===payment.charge){account.subscription=account.payments.filter(x=>!x.refunded&&x.until>Date.now()).sort((a,b)=>b.until-a.until)[0]||null;}});return;}
 if(m.successful_payment){await confirmPayment(tg,m.successful_payment);return;}
 if(command==='/start'&&arg){const key=tokenKey(arg),v=await read(key);if(!v)return send('Ссылка истекла. Откройте настройки PrideGPT.');
 await change([key,'u/'+v.uid,'tg/'+tg],s=>{const a=s[key],p=s['u/'+v.uid];if(!p||!a||a.until<Date.now()||p.telegram&&p.telegram!==tg||s['tg/'+tg]&&s['tg/'+tg]!==v.uid)fail(409,'Привязка недоступна');p.telegram=tg;s['tg/'+tg]=v.uid;delete s[key];});return send('Аккаунт привязан.');}
 if(command==='/refund')return send('Для рассмотрения возврата используйте /paysupport.');
 if(command==='/buy'){if(!approved()||!uid||!Object.hasOwn(defaultPlans,arg)||arg==='Free'||!Number.isSafeInteger(amount(arg))||amount(arg)<1||amount(arg)>10000)return send('Покупка недоступна.');
 if(activePlan(user)!=='Free')return send('Сначала дождитесь окончания действующей подписки.');
 const id=randomBytes(18).toString('hex');await put('invoice/'+id,{uid,tg,amount:amount(arg),plan:arg,until:Date.now()+600000});
 const url=await bot('createInvoiceLink',{title:'PrideGPT '+arg,description:'30 дней с автоматическим продлением',payload:id,currency:'XTR',prices:[{label:arg,amount:amount(arg)}],subscription_period:2592000});return send(url);}
 if(command==='/cancel'&&user?.subscription){await bot('editUserStarSubscription',{user_id:Number(tg),telegram_payment_charge_id:user.subscription.rootCharge,is_canceled:true});return send('Продление отменено. Доступ сохранён до окончания подписки.');}
 if(command==='/plans')return send(Object.entries(defaultPlans).filter(([p])=>p!=='Free').map(([p,v])=>p+' · '+(amount(p)?amount(p)+' ⭐':'цена согласуется')+' · /buy '+p).join('\n'));
 if(command==='/subscription')return send('Тариф '+activePlan(user)+'\n/cancel — отменить продление');
 if(command==='/account')return send(user?'Привязан аккаунт '+user.name:'Откройте Настройки → Аккаунт → Привязать Telegram.');
 if(command==='/paysupport'||command==='/help')return send(env.TELEGRAM_SUPPORT||'Поддержка платежей ещё не настроена.');
 return send('PrideGPT · KapaniPride',{reply_markup:{inline_keyboard:[[{text:'Открыть PrideGPT',url:env.APP_URL}],[{text:'Тарифы',switch_inline_query_current_chat:''}]].slice(0,1)},...{text:'PrideGPT · KapaniPride\n/plans — купить подписку\n/subscription — моя подписка\n/account — привязать аккаунт\n/help — поддержка'}});
}

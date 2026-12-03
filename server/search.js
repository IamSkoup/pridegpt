import https from 'node:https';
import {lookup} from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
export const validLink=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port;}catch{return false;}};
const clean=s=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
export async function openPage(url,hops=0){
 if(!validLink(url)||hops>3)throw Error('Нужна публичная HTTPS-ссылка');
 const u=new URL(url);const ips=await lookup(u.hostname,{all:true});if(!ips.length||ips.some(x=>ipaddr.process(x.address).range()!=='unicast'))throw Error('Локальные адреса запрещены');
 const ip=ips[0];return new Promise((resolve,reject)=>{
 const req=https.get(u,{agent:false,headers:{'User-Agent':'PrideGPT/1.0 (user-directed reading)','Accept-Encoding':'identity'},signal:AbortSignal.timeout(8000),lookup:(_host,opts,cb)=>opts.all?cb(null,[ip]):cb(null,ip.address,ip.family)},async r=>{
 if(r.statusCode>=300&&r.statusCode<400&&r.headers.location){r.destroy();try{resolve(await openPage(new URL(r.headers.location,u).href,hops+1));}catch(e){reject(e);}return;}
 if(r.statusCode!==200||!/^text\/(html|plain)/i.test(r.headers['content-type']||'')){r.destroy();reject(Error('Страница недоступна для чтения'));return;}
 try{const chunks=[];let size=0;for await(const c of r){size+=c.length;if(size>1500000)throw Error('Страница слишком велика');chunks.push(c);}const html=Buffer.concat(chunks).toString('utf8');resolve({url:u.href,title:clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||u.hostname).slice(0,180),content:clean(html).slice(0,8500),retrieved:new Date().toISOString()});}catch(e){r.destroy();reject(e);}
 });req.on('error',reject);});}
export async function search(query){
 if(!query||query.length>500)throw Error('Неверный запрос поиска');
 const key=process.env.TAVILY_API_KEY;
 if(key){const r=await fetch('https://api.tavily.com/search',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({query,max_results:4,search_depth:'basic'}),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Tavily HTTP '+r.status);return (await r.json()).results.filter(x=>validLink(x.url)).map(x=>({title:x.title,url:x.url,content:x.content.slice(0,1800),retrieved:new Date().toISOString()}));}
 const wiby=await fetch('https://wiby.me/json/?'+new URLSearchParams({q:query}),{redirect:'error',signal:AbortSignal.timeout(5000)}).then(r=>r.ok?r.json():[]).then(items=>items.filter(x=>validLink(x.URL||x.url)).slice(0,3).map(x=>({provider:'Wiby',title:clean(String(x.Title||x.title||x.URL||x.url)),url:x.URL||x.url,content:clean(String(x.Snippet||x.snippet||x.Description||x.description||'')),retrieved:new Date().toISOString()}))).catch(()=>[]);
 const lang=/[а-я]/i.test(query)?'ru':'en',url=new URL('https://'+lang+'.wikipedia.org/w/api.php');url.search=new URLSearchParams({action:'query',format:'json',list:'search',srsearch:query,srlimit:'4'});
 try{const r=await fetch(url,{headers:{'User-Agent':'PrideGPT/1.0 (KapaniPride; encyclopedia search)'},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Поиск Wikipedia HTTP '+r.status);
 return [...wiby,...(await r.json()).query.search.map(x=>({title:x.title,url:'https://'+lang+'.wikipedia.org/?curid='+x.pageid,content:clean(x.snippet),updated:x.timestamp,retrieved:new Date().toISOString()}))];}catch(e){if(wiby.length)return wiby;throw e;}}
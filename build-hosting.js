import {catalogue} from './server/catalog.js';
import {cp,readFile,writeFile} from 'node:fs/promises';
import {defaultPlans} from './server/policy.js';
const dest='hosting-dist';
await cp('public',dest,{recursive:true});
const shell=await readFile('public/index.html','utf8');
await writeFile(dest+'/index.html',shell.replace('<head>','<head><meta name="pride-hosted" content="firebase">'));
const firebase=JSON.parse(await readFile('firebase.public.json','utf8'));
await writeFile(dest+'/hosting-config.json',JSON.stringify({cloud:true,localServal:false,models:await catalogue(),plans:defaultPlans,families:['Serval','Cheetah','Leopard','Lion'],searchProvider:'Wiby + Wikipedia',firebase}));

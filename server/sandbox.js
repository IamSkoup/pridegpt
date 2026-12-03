import {getQuickJS} from 'quickjs-emscripten';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export async function execute(language,code){
 if(typeof code!=='string'||code.length>24000)throw Error('Код слишком большой');
 const vm=(await getQuickJS()).newContext(),end=Date.now()+3500;let output='';
 vm.runtime.setMemoryLimit(48*1024*1024);vm.runtime.setMaxStackSize(512*1024);vm.runtime.setInterruptHandler(()=>Date.now()>end);
 function run(src){const r=vm.evalCode(src,'pride.js',{type:'global'});if(r.error){let e=vm.dump(r.error);r.error.dispose();throw Error(String(e?.message||e).slice(0,400));}r.value.dispose();}
 try{
 const log=vm.newFunction('print',v=>{output=(output+vm.getString(v)).slice(0,12000);});vm.setProp(vm.global,'emitText',log);log.dispose();
 run('var self=globalThis,window=globalThis,console={log:(...args)=>emitText(args.join(" ")+"\\n"),warn:()=>{},error:()=>{}};');
 if(language==='python'){
 run(readFileSync(require.resolve('skulpt/dist/skulpt.min.js'),'utf8'));run(readFileSync(require.resolve('skulpt/dist/skulpt-stdlib.js'),'utf8'));
 run('Sk.configure({__future__:Sk.python3,output:emitText,read:(name)=>{if(!Sk.builtinFiles.files[name])throw Error("module unavailable");return Sk.builtinFiles.files[name];},execLimit:1800});Sk.importMainWithBody("<stdin>",false,'+JSON.stringify(code)+',false);');
 }else run(code);
 return {output:output||'(без вывода)'};
 }finally{vm.dispose();}
}

import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';
import {esc,download} from './app.js';
export async function workspace(host,api,say){
 if(!host)return;let state=await api('project'),files={...state.files},active=Object.keys(files)[0]||'',history=[],tabs=new Set(active?[active]:[]);
 const safe=n=>n&&n.length<160&&!n.startsWith('/')&&!n.includes('..')&&!/[\\:\x00-\x1f]/.test(n)&&!['__proto__','constructor','prototype'].includes(n);
 const log=()=>history.push({...files});const button=(a,l)=>'<button class="plain" data-c="'+a+'">'+l+'</button>';
 function draw(){host.innerHTML='<section class="panel stack"><div class="fieldrow">'+button('new','Новый файл')+button('import','Импорт ZIP')+button('export','Экспорт ZIP')+button('undo','Отменить')+'</div><div class="fieldrow">'+Object.keys(files).sort().map(n=>'<button class="pill" data-path="'+esc(n)+'">'+esc(n)+'</button>').join('')+'</div><div class="fieldrow">'+[...tabs].map(n=>'<button class="plain" data-path="'+esc(n)+'">'+(n===active?'● ':'')+esc(n)+'</button>').join('')+'</div>'+(active?'<textarea class="editor" spellcheck="false" aria-label="Редактор кода">'+esc(files[active])+'</textarea><div class="fieldrow">'+button('diff','Сравнить')+button('apply','Применить')+button('delete','Удалить')+button('preview','Предпросмотр HTML')+'</div>':'<p>Создайте файл или загрузите текстовый проект в ZIP.</p>')+'<input type="file" hidden accept=".zip"><pre hidden></pre><small>Изменения сохраняются по кнопке «Применить». Предпросмотр HTML без выполнения скриптов.</small></section>';}
 const persist=async()=>{state=await api('project',{files,revision:state.revision});draw();};
 host.onclick=async e=>{try{if(e.target.dataset.path){active=e.target.dataset.path;tabs.add(active);draw();return;}const a=e.target.dataset.c,text=host.querySelector('textarea')?.value;
 if(a==='new'){const n=prompt('Путь к файлу');if(!safe(n)||Object.hasOwn(files,n))return;log();files[n]='';active=n;tabs.add(n);await persist();}
 if(a==='apply'){if(active.endsWith('.json'))JSON.parse(text);log();files[active]=text;await persist();say('Файл сохранён');}
 if(a==='delete'&&confirm('Удалить файл?')){log();delete files[active];tabs.delete(active);active=Object.keys(files)[0]||'';await persist();}
 if(a==='undo'&&history.length){files=history.pop();active=Object.keys(files)[0]||'';tabs=new Set(active?[active]:[]);await persist();}
 if(a==='diff'){const p=host.querySelector('pre');p.hidden=false;p.textContent=files[active]===text?'Изменений нет':'− '+files[active].split('\n').join('\n− ')+'\n+ '+text.split('\n').join('\n+ ');}
 if(a==='preview'){let f=document.createElement('iframe');f.sandbox='';f.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">'+text;host.querySelector('iframe')?.remove();host.append(f);}
 if(a==='import')host.querySelector('input').click();
 if(a==='export')download('pride-project.zip',new Blob([zipSync(Object.fromEntries(Object.entries(files).map(([n,v])=>[n,strToU8(v)])))],{type:'application/zip'}));
 }catch(err){say(err.message);}};
 host.onchange=async e=>{if(e.target.type!=='file')return;try{const file=e.target.files[0];if(!file||file.size>550000)throw Error('ZIP должен быть меньше 550 КБ');let total=0,count=0;const entries=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{if(f.name.endsWith('/'))return false;total+=f.originalSize;if(total>450000||++count>200||!safe(f.name))throw Error('Недопустимый путь или размер проекта');return true;}});
 if(!confirm('Заменить файлы текущего проекта импортированными?'))return;log();files=Object.fromEntries(Object.entries(entries).map(([n,data])=>[n,strFromU8(data)]));active=Object.keys(files)[0]||'';tabs=new Set(active?[active]:[]);await persist();}catch(err){say(err.message);}};draw();
}
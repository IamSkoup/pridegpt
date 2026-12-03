import {build} from 'esbuild';
import {mkdir,copyFile,cp} from 'node:fs/promises';
await mkdir('public/icons',{recursive:true});
const icons='plus search message-square briefcase-business code-2 images archive settings panel-left menu sparkles paperclip arrow-up chevron-down chevron-right sliders-horizontal brain zap cpu crown user messages-square pencil trash-2 pin copy rotate-ccw square download x lock history folder image layers library terminal lightbulb feather git-branch file-text send log-out shield-check'.split(' ');
for(const i of icons)await copyFile('node_modules/lucide-static/icons/'+i+'.svg','public/icons/'+i+'.svg');
await build({entryPoints:['client/app.js'],outdir:'public/assets',bundle:true,splitting:true,format:'esm',minify:true,chunkNames:'chunks/[name]-[hash]'});
await cp('node_modules/katex/dist/fonts','public/fonts',{recursive:true});await copyFile('node_modules/katex/dist/katex.min.css','public/katex.css');await copyFile('node_modules/highlight.js/styles/github-dark.min.css','public/highlight.css');

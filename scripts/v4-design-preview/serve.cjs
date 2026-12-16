'use strict';
const fs=require('node:fs'),path=require('node:path');
const pics=['cerradura-camara','cerradura-teclado','portero-columna','portero-pantalla','portero-teclado'];
const files=new Map();
for(const f of ['index.html','demo.js','nixa.css'])files.set('/'+f,path.join(__dirname,f));
const fonts=process.env.SV_ICON_DIR;
if(fonts)for(const f of ['tabler-icons.min.css','fonts/tabler-icons.woff2'])files.set(f.endsWith('css')?'/icons.css':'/'+f,path.join(fonts,f));
pics.forEach((p,i)=>files.set('/img/'+i,path.resolve(__dirname,'../../assets/proposal-scenes',p+'-thumb.jpg')));
if(process.env.SV_V4_DESIGN)for(const mode of ['before','modules'])for(let i=0;i<4;i++)for(const w of [390,1130,1280])files.set('/'+mode+'/'+i+'-'+w+'.png',path.join(process.env.SV_V4_DESIGN,mode+'-'+i+'-'+w+'.png'));
require('node:http').createServer((q,s)=>{
 const u=q.url.split('?')[0],f=files.get(u==='/'?'/index.html':u);
 if(!f||!fs.existsSync(f)){s.writeHead(404);return s.end()}
 s.writeHead(200,{'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; connect-src 'none'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'",'Content-Type':{'.css':'text/css','.woff2':'font/woff2','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpg':'image/jpeg','.png':'image/png'}[path.extname(f)]});
 fs.createReadStream(f).pipe(s);
}).listen(24189,'127.0.0.1');

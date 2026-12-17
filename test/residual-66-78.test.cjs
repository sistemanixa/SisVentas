'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {fixture}=require('./helpers/user-access-fixture.cjs');
const index=fs.readFileSync(require.resolve('../cotizador/index.js'),'utf8');
test('opciones omite sólo nombre propio, la edición sigue con autor',async()=>{
 const f=fixture(),seen=[],ref=f.db.ref;
 f.data.sv_chat_directorio={admin:{nombre:'Autor'}};
 f.db.ref=p=>{seen.push(p);return ref(p);};
 const api=require('../cotizador/projects').createProjects({auth:f.auth,db:f.db,enabled:true});
 const actor=await api.authorize({...f.request('admin'),method:'GET'},'/proyectos/opciones');
 const options=await api.options(actor,'','base');
 a.equal(seen.includes('sv_chat_directorio/admin/nombre'),false);
 a.equal((await api.authorize(f.request('admin'))).name,'Autor');
 a.deepEqual(options,await api.options(await api.authorize(f.request('admin')),'','base'));
 f.data.sv_permisos.admin.bloqueados=['proyectos'];
 await a.rejects(api.authorize(f.request('admin'),true),{statusCode:403});
});
for(const method of ['profile','email','temporary'])test('UID duplicado detectado con dos resultados '+method,async()=>{
 const f=fixture(),ref=f.db.ref;let limit=0;
 f.data.sv_usuarios.b={...f.data.sv_usuarios.p};
 f.db.ref=p=>{const r=ref(p);r.limitToFirst=n=>{limit=n;return r;};return r;};
 if(method==='profile')await a.rejects(require('../cotizador/user-directory').createUserDirectory({db:f.db,enabled:true}).profile({uid:'worker',role:'tecnico'}),{statusCode:403});
 else await a.rejects(f.service[method](f.request('admin'),{profileKey:'p'}),{statusCode:409});
 a.equal(limit,2);a.equal(f.updates.length+f.emails.length,0);
});
test('no admin no consulta la configuración de administración',async()=>{
 const f=fixture(),ref=f.db.ref;
 f.db.ref=p=>{a.notEqual(p,'sv_permisos/admin');return ref(p);};
 await a.rejects(f.service.status(f.request('other')),{statusCode:403});
});
for(const mode of ['ok','disabled','changed','type'])test('proveedor '+mode,async()=>{
 const cut=(start,end)=>index.slice(index.indexOf(start),index.indexOf(end,index.indexOf(start)));
 let reads=0,writes=0,external=0;
 const source={nombre:'Biosegur',activo:true,web:'https://fixture.invalid'};
 const ctx={verificacionesProveedor:new Map(),db:{ref:()=>({get:async()=>{reads++;const v=structuredClone(source);return{val:()=>v};},child:()=>({set:async()=>writes++})})},cacheConsultas:{consultar:(_,fn)=>fn()},claveConsulta:()=>'',cotizarSinCondicion:async(_,p)=>{external++;a.deepEqual(p,source);if(mode==='disabled')source.activo=false;if(mode==='changed')source.web+='2';if(mode==='type')source.nombre='Otro';return{ok:true,precioArs:20};},convertirMonedaProveedor:v=>v,aplicarCondicionComercial:v=>v,validarResultadoPrecioIndividual:v=>v,firmaAcceso:p=>p.web};
 vm.runInNewContext([cut('async function verificarProveedor(','function send('),cut('function tipoProveedor(','function esUrlMercadoLibre('),cut('async function cotizar(reqBody','async function cotizarSinCondicion(')].join('\n'),ctx);
 const run=ctx.verificarProveedor({proveedorKey:'demo',url:'https://fixture.invalid/product'});
 if(mode==='ok')a.equal((await run).conexion.estado,'verificado');else await a.rejects(run,/cambiaron/);
 a.equal(reads,2);a.equal(writes,mode==='ok'?1:0);a.equal(external,1);
});

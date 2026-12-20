'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=name=>fs.readFileSync(require.resolve('../js/modules/'+name),'utf8');
const host=read('commercial-pages-host.v1'),view=read('commercial-pages-view.v1');
const snippet=(src,from,to)=>{const start=src.indexOf(from),end=src.indexOf(to,start);assert.ok(start>=0&&end>start);return src.slice(start,end);};
const code=[snippet(host,'function capture()','function eligible()'),snippet(host,'async function paymentAction(','function sameActor('),
 host.split('\n').find(line=>line.startsWith('function sameActor(')),snippet(view,'async function action(','async function open(')].join('\n');
for(const mode of ['confirmar','vacío','cancelar','importe','sede','permisos','revisión','fila','sesión','acuse'])test('Compatibilidad paginada · '+mode,async()=>{
 const writes=[],notes=[],row={key:'pay',saleKey:'v',amountCents:10000},page={rows:[row],revision:1};
 let allowed=true;
 const c={currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},fbAuth:{currentUser:{uid:'u'}},fbDB:{},
  document:{hidden:false},_histDomicilioSeleccionado:'a',route:()=> 'cobranzas',permisoModulo:()=>true,tienePermiso:()=>allowed,
  status(){},epoch:0,blocked:false,type:'payments',busy:false,error:'',source:()=>page,notify:m=>notes.push(m),refresh(){},svFechaLocalISO:()=> '2026-12-01',
  svConfirm:async()=>true,svPrompt:async()=>{
   if(mode==='sede')c._histDomicilioSeleccionado='b';
   if(mode==='importe')row.amountCents=13500;
   if(mode==='permisos')allowed=false;
   if(mode==='revisión')page.revision++;
   if(mode==='fila')page.rows=[{...row,amountCents:13500}];
   if(mode==='sesión')c.currentUserUid='otro';
   return mode==='cancelar'?null:mode==='vacío'?'':'Duplicado ficticio';
  },
  SVFinancialCommands:{annul:async(k,v,meta)=>{writes.push([k,v,meta.motivo]);if(mode==='acuse')c._histDomicilioSeleccionado='b';return true;}}
 };
 c.root=c;vm.runInNewContext(code,c);c.onAction=c.paymentAction;
 await c.action('annul',row);assert.equal(c.error,'');assert.equal(c.busy,false);
 const sent=['confirmar','vacío','acuse'].includes(mode);
 assert.deepEqual(writes,sent?[['pay','v',mode==='vacío'?'':'Duplicado ficticio']]:[]);
 assert.equal(notes.length,Number(sent&&mode!=='acuse'));
});

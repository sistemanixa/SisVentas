'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/arca-period-fixture.cjs');
const doc={neto:100,totalIVA:21,iva21:21,tipo:'1',fecha:'2026-11-10',cuitEmisor:'123',cuitReceptor:'123',ptoVta:'02',nroDoc:'001',total:121};
function setup(k){
 const f=create(),c=f.ctx,notes=[];
 Object.assign(c,{Date,structuredClone,SVGuardedWrites:require('../js/core/guarded-writes'),
   notify:m=>notes.push(m),fbRef:(_,path)=>path,svConfirm:async()=>true,tienePermiso:()=>true});
 c.fbApp=c.fbAuth.app=c.fbDB.app={options:{databaseURL:'https://demo.invalid'}};
 c.SVV4Session=require('../js/core/v4/session');
 c.document.removeEventListener=()=>{};
 require('./helpers/app-functions.cjs').load(c,['svCapturarContextoOperacion']);
 require('node:vm').runInContext(require('node:fs').readFileSync('js/modules/action-permissions.js','utf8'),c);
 c.cfCargar();c.fvCargar();
 f.emit(k,[{...doc,fecha:'2026-10-10',nroDoc:'9'}]);
 c.factSelPeriodo('2026-11');
 const s={c,notes,run:()=>c[k+'SubirAFirebase']([doc]),writes:0,reads:0,
   data:Object.fromEntries(c[k.toUpperCase()+'_DATA'].map(({fbKey,...r})=>[fbKey,r]))};
 c.fbGet=async()=>{s.reads++;return {val:()=>structuredClone(s.data)};};
 c.fbRunTransaction=async(_,update)=>{
   a.ok(update(structuredClone(s.data)));
   s.race?.();
   const next=update(structuredClone(s.data));
   if(!next)return {committed:false};
   s.data=next;s.writes++;
   if(s.lost)throw Error('sin acuse');
   return {committed:true};
 };
 s.reload=()=>f.emit(k,Object.values(s.data));
 return s;
}
for(const k of ['cf','fv']){
 test(k+' alta concurrente con otra clave conserva terceros',async()=>{
   const s=setup(k);
   s.race=()=>{s.data.otro={...doc,total:999};};
   a.equal(await s.run(),false);a.equal(s.data.otro.total,999);a.equal(s.writes,0);
 });
 test(k+' pérdida de acuse de importación y de borrado',async()=>{
   const s=setup(k);s.lost=true;
   a.equal(await s.run(),true,s.notes.join());a.equal(s.reads,1);
   s.reload();a.equal(await s.run(),true);a.equal(s.writes,1);
   s.data={f0:s.data.f0,f1:Object.values(s.data)[1]};
   a.equal(await s.c[k+'EliminarPeriodo']('2026-11'),false);
   a.equal(s.writes,2,s.notes.join());a.equal(s.reads,2);
   a.equal(Object.keys(s.data).length,1);a.equal(s.data.f0.nroDoc,'9');
   a.match(s.notes.at(-1),/ya no tiene comprobantes/);
 });
 test(k+' cambiar y volver al período invalida la operación',async()=>{
   const s=setup(k);
   s.race=()=>{s.c.factSelPeriodo('2026-10');s.c.factSelPeriodo('2026-11');};
   a.equal(await s.run(),false);a.equal(s.writes,0);
 });
}
test('fv no pisa edición concurrente',async()=>{
 const s=setup('fv');s.data.f1={...doc,total:200,iva21:21,totalIVA:21,neto:100};s.reload();
 s.race=()=>{s.data.f1.total=300;};
 a.equal(await s.run(),false);a.equal(s.data.f1.total,300);a.equal(s.writes,0);
});
for(const k of ['cf','fv']){
 test(k+' un archivo leído después de cambiar de mes no inicia la importación',async()=>{
   const {c}=setup(k);
   let reader,procesados=0;
   c.FileReader=class{readAsText(){reader=this;}};
   c[k+'ProcesarArchivo']=()=>procesados++;
   c.detectarTipoCSVAfip=()=>k==='cf'?'recibidos':'emitidos';
   await c[k+'CargarCSV']({files:[{}]});
   c.factSelPeriodo('2026-10');
   await reader.onload({target:{result:''}});
   a.equal(procesados,0);
 });
 test(k+' revocación antes del segundo cálculo',async()=>{
   const s=setup(k);
   s.race=()=>{s.c.PERMISOS_ROLES.admin.indiceRevision++;};
   a.equal(await s.run(),false);a.equal(s.writes,0);
 });
}
test('fv conserva el vínculo y el adjunto de una factura externa',async()=>{
 const s=setup('fv');
 s.data.f1={...doc,total:200,ventaFbKey:'otra',archivoAdjunto:true};s.reload();
 a.equal(await s.run(),true);a.equal(s.data.f1.total,200);a.equal(s.writes,0);
});

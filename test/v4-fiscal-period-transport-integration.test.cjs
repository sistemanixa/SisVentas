'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const {memoryDB}=require('./helpers/private-finance-fixtures.cjs');
function setup(kind,extra={}){
 const file=require.resolve('./v4-period-confirmation.test.cjs'),source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=source.indexOf("for(const k of ['cf','fv'])");assert(end>0);
 const box={require:createRequire(file),module:{exports:{}},structuredClone};vm.runInNewContext(source.slice(0,end)+';module.exports={setup};',box);
 const f=box.module.exports.setup(kind,extra),domain=kind==='cf'?'comprobantesCompra':'comprobantesVenta';
 const other=kind==='cf'?'comprobantesVenta':'comprobantesCompra';
 const db=memoryDB({
  sisventas:{[domain]:structuredClone(f.data),[other]:{keep:{fecha:'2026-11-20',total:45.67}},ventas:{s:{total:121.01,pagos:{p:{monto:20.15}},costoTotal:7.13,comisiones:{keep:8.27}}}},
  sv_fiscal_emissions:{keep:{estado:'autorizada',resultado:{cae:'FICTICIO',numero:'123',pdf_url:'https://fixture.invalid/invoice.pdf'}}}
 });
 const attempts=[],commits=[];f.c.fbRunTransaction=async(path,update,options)=>{assert.equal(options.applyLocally,false);attempts.push(path);const result=await db.ref(path).transaction(update);if(result.committed)commits.push(path);return result;};
 return{...f,db,domain,other,attempts,commits};
}
for(const kind of ['cf','fv']){
 test('V4-28/29 '+kind+' lector y borrado de período conservan comprobante vinculado, adjunto y economía',async()=>{
  const f=setup(kind,{ventaFbKey:'s',archivoAdjunto:{nombre:'factura-ficticia.pdf',ref:'private-fixture'}}),before=structuredClone(f.db.root);
  assert.equal(await f.run(),false);assert.equal(f.prompts,0);assert.deepEqual(f.attempts,[]);assert.deepEqual(f.db.root,before);assert.match(f.notes.at(-1),/vinculados|adjuntos/);
 });
 test('V4-28/29 '+kind+' inserción después de confirmar bloquea mes obsoleto sin perder otro mes',async()=>{
  const f=setup(kind),base=structuredClone(f.db.root),branch=f.db.root.sisventas[f.domain];let inserted=false;
  const original=f.c.svConfirm;f.c.svConfirm=async()=>{const yes=await original();await f.db.ref('sisventas/'+f.domain).transaction(current=>({...current,newInvoice:{fecha:'2026-11-21',total:333.33,cae:'SYNTHETIC-CANONICAL'}}));inserted=true;return yes;};
  assert.equal(await f.run(),false);assert.equal(inserted,true);assert.equal(f.attempts.length,1);assert.equal(f.commits.length,0);assert.deepEqual(f.db.root.sisventas[f.domain],{...base.sisventas[f.domain],newInvoice:{fecha:'2026-11-21',total:333.33,cae:'SYNTHETIC-CANONICAL'}});
  assert.deepEqual(f.db.root.sisventas[f.other],base.sisventas[f.other]);assert.deepEqual(f.db.root.sisventas.ventas,base.sisventas.ventas);assert.deepEqual(f.db.root.sv_fiscal_emissions,base.sv_fiscal_emissions);
  assert.equal(branch.f0.total,base.sisventas[f.domain].f0.total);
 });
}

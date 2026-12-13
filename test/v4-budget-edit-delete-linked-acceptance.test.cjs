'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const {load}=require('./helpers/app-functions.cjs');
function setup(){
 const file=require.resolve('./guarded-budget-cache.test.cjs'),source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=source.indexOf("\ntest('copia independiente");
 if(end<0)throw Error('Missing explicit genuine fixture boundary');
 const c={require:createRequire(file),structuredClone,URL,TextEncoder,AbortController,AbortSignal,console};
 const f=vm.runInNewContext(source.slice(0,end)+';fixture();',c);
 f.c.tienePermiso=action=>action==='presupuestos.eliminar';f.c.navigator={onLine:true};
 load(f.c,['pptoPersistirEliminar']);return f;
}
test('V4-01 editar y borrar desde dos bases: revisión vieja no elimina; venta/pagos/costos sobreviven',async()=>{
 const f=setup(),copy=await f.independentCopy(),key=copy.fbKey;
 const sale={id:'V-FICTICIA',presupuestoFbKey:key,total:121,pagos:{p:{monto:20.15}},saldo:100.85,comisionTotal:8.27,items:[{cod:'P-FICTICIO',qty:1,punit:100,costoUnitarioCompra:7.13}]};
 f.backend.db.root.sisventas.ventas.linked=structuredClone(sale);
 const snapshot=structuredClone(f.backend.db.root.sisventas.ventas),old=f.record(key);
 const saved=await f.c.pptoPersistirGuardar({...old,observaciones:'Edición desde vista A'},old);assert.equal(saved.observaciones,'Edición desde vista A');
 f.stale(key,f.record(key));
 await assert.rejects(f.c.pptoPersistirEliminar(key,null,old),{code:'SV_CONFLICT'});
 assert.equal(f.record(key).observaciones,'Edición desde vista A');assert.deepEqual(f.backend.db.root.sisventas.ventas,snapshot);
 assert.equal(f.calls.restPut.length,0,'rechazo de revisión vieja no debe enviar DELETE por PUT');
 await f.c.pptoPersistirEliminar(key,null,f.record(key));assert.equal(Object.hasOwn(f.records,key),false);
 assert.deepEqual(f.backend.db.root.sisventas.ventas,snapshot);
 const sdkDeletes=f.calls.sdkTransaction.filter(x=>x.next===null).length,restDeletes=f.calls.restPut.filter(x=>x.value===null&&x.status===200).length;
 assert.equal(sdkDeletes+restDeletes,1,'una sola eliminación confirmada, vía SDK o fallback ETag genuino');
 assert.ok(f.calls.sdkTransaction.every(x=>x.path.startsWith('sisventas/presupuestos/')));assert.equal(f.calls.unexpected.length,0);
});
test('V4-01 editar desde una base vieja no modifica el presupuesto nuevo ni su venta vinculada',async()=>{
 const f=setup(),copy=await f.independentCopy(),key=copy.fbKey,old=f.record(key);
 const sale={presupuestoFbKey:key,total:121,pagos:20.15,comision:8.27,costo:7.13};f.backend.db.root.sisventas.ventas.linked=sale;
 f.foreign(key,{total:242,items:[{cod:'P-FICTICIO',qty:2,punit:100}]});const authoritative=structuredClone(f.records[key]);f.stale(key,authoritative);
 await assert.rejects(f.c.pptoPersistirGuardar({...old,observaciones:'Cambio viejo'},old),{code:'SV_CONFLICT'});
 assert.deepEqual(f.records[key],authoritative);assert.deepEqual(f.backend.db.root.sisventas.ventas.linked,sale);assert.equal(f.calls.restPut.length,0);
});

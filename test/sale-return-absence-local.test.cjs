'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite');
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const M=require('./helpers/return-absence-model.cjs'),{open}=require('./helpers/return-absence-sqlite.cjs');
const R=require('../cotizador/sale-return-to-budget'),P=require('../cotizador/payment-membership-index');
const sale={id:'V-FICTICIA-001',numero:'V-001'},key='s';
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'return-index-')),file=path.join(dir,'state.sqlite');
 const x=open(file,true),y=open(file),direct=new DatabaseSync(file);
 t.after(()=>{x.close();y.close();direct.close();fs.rmSync(dir,{recursive:true,force:true});});
 return {x,y,direct,file,read:()=>x.inspect(key,sale)};
}
const reject={code:'SV_RETURN_INDEX_REVIEW'};
async function compare(t,sale,records){
 const {x}=setup(t);x.write(records.map(([d,i,r])=>[d,i,null,r]));
 const lists={},blocked=[];let queries=0;
 for(const d of M.domains){
  const hits=await R.related(async(p,f,v)=>{
   queries++;
   return Object.fromEntries(records.filter(([domain,,r])=>p==='sisventas/'+domain&&r[f]===v).map(([,id,r])=>[id,r]));
  },d,key,sale);
  if(d==='listas_materiales')Object.assign(lists,hits);
  else for(const id of Object.keys(hits))blocked.push(d+'/'+id);
 }
 for(const [d,id,r] of records)if(d==='pagos'&&P.belongsToSale(r,{...sale,fbKey:key}))blocked.push(d+'/'+id);
 const first=x.inspect(key,sale),last=x.inspect(key,sale);
 a.deepEqual(first.view,{lists,blocked:blocked.sort()});a.deepEqual(first,last);
 t.diagnostic(JSON.stringify({originalQueries:queries,aliasTokens:first.probes,hits:first.rows,unique:blocked.length+Object.keys(lists).length}));
 return first;
}
test('paridad contra consultas originales, aliases contradictorios, ID anterior y prioridad sólo en pagos',async t=>{
 const records=[];
 for(const domain of M.domains){
  for(const field of P.TECHNICAL_FIELDS)records.push([domain,field,{[field]:key}]);
  for(const field of P.BUSINESS_FIELDS){
   for(const v of [sale.id,sale.numero,'#'+sale.id,'#'+sale.numero,'001','1',1,'#001','otra']){
    records.push([domain,'r'+records.length,{ventaKey:'other',[field]:v}]);
   }
  }
  records.push([domain,'both',{ventaKey:key,ventaId:sale.id}]);
 }
 for(const r of [{ventaKey:'other',ventaId:sale.id},{ventaOrigenFbKey:key},{nroVenta:'vieja001'},{venta:1},{ventaId:'001',venta:sale.numero}]){
  records.push(['pagos','p'+records.length,r]);
 }
 const result=await compare(t,sale,records);
 a.ok(result.view.blocked.includes('comisiones_generacion/ventaKey'));
 a.equal(result.view.blocked.filter(k=>k.startsWith('pagos/')).length,3);
});
test('ausencia con referencias ajenas, sin leer originales ajenos',async t=>{
 const result=await compare(t,{id:'V-FICTICIA-1'},Array.from({length:200},(_,i)=>[M.domains[i%6],'k'+i,{ventaKey:'otro',ventaId:'otra'}]));
 a.equal(result.rows,0);a.deepEqual(result.view,{lists:{},blocked:[]});
});
for(const domain of [...M.domains,'pagos'])test('escritor sin proyección invalida ausencia incluso al reiniciar '+domain,t=>{
 const {x,y,direct,read,file}=setup(t),one=read(),two=read(),row={ventaId:sale.id};
 direct.prepare('INSERT INTO originals VALUES(?,?,?)').run(domain,'new',JSON.stringify(row));
 a.throws(()=>x.decide('op',one,two),reject);a.equal(x.count(),0);
 a.throws(read,reject);a.throws(()=>y.write([['agenda','other',null,{venta:'otra'}]]),reject);
 const restart=open(file);try{a.throws(()=>restart.inspect(key,sale),reject);}finally{restart.close();}
 y.rebuild();const restored=read();
 if(domain==='listas_materiales')a.deepEqual(restored.view.lists.new,row);
 else a.deepEqual(restored.view.blocked,[domain+'/new']);
 a.throws(()=>x.decide('op',one,two),reject);
});
test('pago con cobertura antigua formalmente válida pasa el índice anterior y bloquea el nuevo',async t=>{
 const {direct,read}=setup(t),old=P.buildIndex({},{generation:'test-coverage',ready:true}).patch;
 const payment={ventaFbKey:key,monto:1};
 direct.prepare('INSERT INTO originals VALUES(?,?,?)').run('pagos','p',JSON.stringify(payment));
 const raw=async p=>p==='sisventas/pagos/p'?payment:old[p]??null;
 a.equal(P.belongsToSale(payment,{...sale,fbKey:key}),true);
 await R.assertNoPayments(raw,sale,key);
 a.throws(read,reject);
});
test('pago sin cambio de identidad, borrado y recreación invalidan la fotografía',t=>{
 const {x,y,read}=setup(t),p={ventaKey:'other',monto:1},changed={...p,monto:2};
 x.write([['pagos','p',null,p]]);
 const one=read(),two=read();y.write([['pagos','p',p,changed],['pagos','p',changed,null],['pagos','p',null,p]]);
 a.throws(()=>x.decide('op',one,two),reject);a.ok(read().seal.rev>two.seal.rev);
});
test('eliminar entrada de índice sin proyección no produce ausencia válida',t=>{
 const {x,direct,read}=setup(t);
 x.write([['pagos','p',null,{ventaKey:key}]]);a.deepEqual(read().view.blocked,['pagos/p']);
 direct.exec('DELETE FROM refs');a.throws(read,reject);
});
test('dos observaciones distintas, sin falsificación y sin reutilizar tras reconstrucción',t=>{
 const {x,y,read}=setup(t),one=read(),two=read();
 a.throws(()=>x.decide('op',one,one),reject);a.throws(()=>x.decide('op',one,structuredClone(two)),reject);
 a.throws(()=>x.decide('op',one,x.inspect('otro',sale)),reject);
 y.rebuild();a.throws(()=>x.decide('op',one,two),reject);
 x.decide('op',read(),read());a.equal(x.count(),1);
});
test('edición y borrado retiran sólo el alias propio. Fallo intermedio revierte proyección y originales',t=>{
 const {x,read}=setup(t),row={ventaKey:key,estado:'preparacion'},other={ventaKey:'otro'};
 x.write([['listas_materiales','l',null,row],['agenda','a',null,row]]);
 const before=read();
 a.throws(()=>x.write([['agenda','a',row,other],['listas_materiales','l',null,other]]),reject);
 a.deepEqual(read(),before);
 x.write([['agenda','a',row,other]]);
 a.throws(()=>x.decide('op',read(),read()),reject);
 const changes=[['listas_materiales','l',row,{...row,estado:'cancelada'}]];
 x.decide('op',read(),read(),changes);a.equal(read().view.lists.l.estado,'cancelada');
 x.write([['listas_materiales','l',changes[0][3],null]]);
 a.deepEqual(read().view.lists,{});a.deepEqual(x.inspect('otro',sale).view.blocked,['agenda/a']);
});
for(const mutation of ["DROP TRIGGER watch_originals_INSERT","DROP TRIGGER watch_refs_DELETE; CREATE TRIGGER watch_refs_DELETE AFTER DELETE ON refs BEGIN SELECT 1; END","UPDATE control SET policy='prior'"])test('no certifica con contrato retirado '+mutation.split(';')[0],t=>{
 const {x,direct,read}=setup(t),one=read(),two=read();
 direct.exec(mutation);a.throws(read,reject);a.throws(()=>x.decide('op',one,two),reject);
 a.equal(x.count(),0);
});
for(const mutation of ["UPDATE originals SET body='{}'","DELETE FROM originals"])test('no se puede ocultar un pago existente con '+mutation,t=>{
 const {x,direct,read}=setup(t);
 x.write([['pagos','p',null,{ventaId:sale.id,monto:10}]]);
 a.deepEqual(read().view.blocked,['pagos/p']);direct.exec(mutation);a.throws(read,reject);
});
test('orden nueva después de segunda lectura impide la decisión y mantiene la lista sin cambios',t=>{
 const {x,y,read}=setup(t),old={estado:'preparacion',ventaFbKey:key};
 x.write([['listas_materiales','l',null,old]]);
 const first=read(),final=read();
 y.write([['ordenes','oc',null,{ventaOrigenFbKey:key}]]);
 a.throws(()=>x.decide('op',first,final,[['listas_materiales','l',old,{...old,estado:'cancelada'}]]),reject);
 a.equal(x.count(),0);a.deepEqual(read().view,{lists:{l:old},blocked:['ordenes/oc']});
});

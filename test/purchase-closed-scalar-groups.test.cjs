'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),G=require('../scripts/lib/purchase-closed-scalar-groups.cjs');
test('reutiliza bindings y conserva validadores sin crear literales que oculten comodines',()=>{
 const r={sisventas:{listas_materiales:{$record:{simuladorParaguay:{'.validate':'originalContainer',$p0:{'.validate':'old($p0)',$p1:{'.validate':'old($p0,$p1)'}}},$other:{'.validate':'freezeOther'}}}}},prefix=['sisventas','listas_materiales','$source','simuladorParaguay'],rows=[{parts:[...prefix,'parameters','usd'],tokens:['sisventas','listas_materiales','KEY','simuladorParaguay','parameters','usd'],type:'newData.isNumber()'},{parts:[...prefix,'version'],tokens:['sisventas','listas_materiales','KEY','simuladorParaguay','version'],type:'newData.val() === 6'}],calls=[];
 G.install({rules:r,fields:rows,pattern:paths=>'^'+paths.map(p=>p.join('\\/')).join('|')+'$',leafGate:p=>{calls.push(p);return 'freshReceipt';},containerGate:()=> 'containerCapability'});
 const sim=r.sisventas.listas_materiales.$record.simuladorParaguay;assert.equal(sim.parameters,undefined);assert.equal(sim.version,undefined);assert.equal(sim['.write'],undefined);
 const vm=require('node:vm');for(const [node,p0,p1,wanted]of [[sim.$p0,'version','usd',['version']],[sim.$p0.$p1,'parameters','usd',['parameters','usd']]])for(const allowed of [false,true]){const seen=[],ctx={old:(...args)=>{seen.push(args);return allowed;},$record:'KEY',$p0:p0,$p1:p1,freshReceipt:false,containerCapability:false,data:{hasChildren:()=>false},newData:{hasChildren:()=>false,exists:()=>true,isNumber:()=>true,val:()=>6}};assert.equal(vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+node['.validate'],ctx),allowed);assert.deepEqual(seen[0],wanted);}
 for(const node of [sim.$p0,sim.$p0.$p1]){assert(node['.write'].includes('!data.hasChildren()'));assert(node['.write'].includes('!newData.hasChildren()'));assert(node['.write'].includes('freshReceipt'));assert(node['.write'].includes('constructor'));assert(node['.write'].includes('prototype'));}
 assert(calls.some(p=>p.join('/').endsWith('/simuladorParaguay/$p0/$p1')));assert(!calls.some(p=>p.includes('$source')));
});
test('un literal preexistente mantiene su rama y no cae por la ruta de otra propiedad',()=>{
 const literal={'.validate':'keepLiteral'},r={sisventas:{listas_materiales:{$record:{simuladorParaguay:{exteriorAppliedAt:literal,$p0:{'.validate':'generic'}}}}}},parts=['sisventas','listas_materiales','$source','simuladorParaguay','exteriorAppliedAt'];let actual;
 G.install({rules:r,fields:[{parts,tokens:['sisventas','listas_materiales','KEY','simuladorParaguay','exteriorAppliedAt'],type:'newData.isNumber()'}],pattern:paths=>'^'+paths[0].join('\\/')+'$',leafGate:p=>{actual=p;return 'receipt';},containerGate:()=> 'cap'});
 assert(actual.includes('exteriorAppliedAt'));assert(literal['.validate'].startsWith('(keepLiteral)'));assert.equal(r.sisventas.listas_materiales.$record.simuladorParaguay.$p0['.write'],undefined);assert.equal(literal.$p0,undefined);
});
test('la creación de bindings sólo ocurre dentro de una fuente revisada',()=>{
 assert.throws(()=>G.install({rules:{},fields:[{parts:['other','root','$id','value'],tokens:['other','root','KEY','value'],type:'true'}],pattern:()=>'^$',leafGate:()=> 'false',containerGate:()=> 'false'}));
});
test('modos de archivo create y diario delete no autorizan overwrite ni creación inversa',()=>{
 const vm=require('node:vm');for(const mode of ['create','delete']){
  const r={sisventas:{listas_materiales:{$record:{$other:{}}}}},parts=['sisventas','listas_materiales','$source','journal','value'];G.install({rules:r,fields:[{parts,tokens:['sisventas','listas_materiales','KEY','journal','value'],type:'newData.isNumber()',mode}],pattern:paths=>'^'+paths[0].join('\\/')+'$',leafGate:()=> 'true',containerGate:()=> 'false'});
  const expression=r.sisventas.listas_materiales.$record.$other.$purchaseField4['.write'];for(const oldPresent of [false,true])for(const newPresent of [false,true]){const context={$record:'KEY',$other:'journal',$purchaseField4:'value',data:{hasChildren:()=>false,exists:()=>oldPresent},newData:{hasChildren:()=>false,exists:()=>newPresent,isNumber:()=>true}};const allowed=vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+expression,context);assert.equal(allowed,mode==='create'?!oldPresent&&newPresent:oldPresent&&!newPresent,mode+' '+oldPresent+' '+newPresent);}
 }
});
test('un marcador de resumen sólo permite true hacia ausencia, no false ni un objeto',()=>{
 const vm=require('node:vm'),r={sisventas:{listas_materiales:{$record:{$other:{}}}}},parts=['sisventas','listas_materiales','$source','marker'];G.install({rules:r,fields:[{parts,tokens:['sisventas','listas_materiales','KEY','marker'],type:'false',mode:'delete',oldGuard:'data.val() === true'}],pattern:paths=>'^'+paths[0].join('\\/')+'$',leafGate:()=> 'true',containerGate:()=> 'false'});
 const expression=r.sisventas.listas_materiales.$record.$other['.write'];for(const value of [true,false,{},null]){const context={$record:'KEY',$other:'marker',data:{hasChildren:()=>value!==null&&typeof value==='object',exists:()=>value!==null,val:()=>value},newData:{hasChildren:()=>false,exists:()=>false}};assert.equal(vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+expression,context),value===true);}
});

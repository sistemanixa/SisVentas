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
test('puntero técnico sólo admite borrado de valor previo válido',()=>{
 const vm=require('node:vm'),r={sisventas:{listas_materiales:{$record:{$other:{}}}}},parts=['sisventas','listas_materiales','$source','pointer'];G.install({rules:r,fields:[{parts,tokens:['sisventas','listas_materiales','KEY','pointer'],type:'false',mode:'delete',oldGuard:G.technicalPointerOldGuard}],pattern:paths=>'^'+paths[0].join('\\/')+'$',leafGate:()=> 'true',containerGate:()=> 'false'});
 const expression=r.sisventas.listas_materiales.$record.$other['.write'];for(const old of ['joint_123',null,true,{},'constructor','__proto__','prototype','bad/path'])for(const next of [null,'new_joint']){const context={$record:'KEY',$other:'pointer',data:{hasChildren:()=>old!==null&&typeof old==='object',exists:()=>old!==null,val:()=>old,isString:()=>typeof old==='string'},newData:{hasChildren:()=>false,exists:()=>next!==null}};assert.equal(vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+expression,context),old==='joint_123'&&next===null);}
});
test('wrapper seguro deduplica guardas idénticas conservando la tabla completa de admisión',()=>{
 const vm=require('node:vm');function render(leafGate){const r={sisventas:{listas_materiales:{$record:{$other:{}}}}};G.install({rules:r,fields:[{parts:['sisventas','listas_materiales','$source','value'],tokens:['sisventas','listas_materiales','[-A-Za-z0-9_]{1,160}','value'],type:'newData.isNumber()'}],pattern:paths=>'^'+paths[0].join('\\/')+'$',leafGate,containerGate:()=> 'false'});return r.sisventas.listas_materiales.$record.$other['.write'];}
 const previous=render(parts=>'(!data.hasChildren() && !newData.hasChildren() && '+G.dynamicSafety(parts)+' && freshReceipt)'),next=render(G.withScalarSafety(()=> 'freshReceipt'));
 assert.equal((previous.match(/\$record[.]matches/g)||[]).length,2);assert.equal((next.match(/\$record[.]matches/g)||[]).length,1);
 for(const key of ['KEY','constructor','__proto__','bad/path'])for(const oldObject of [false,true])for(const newObject of [false,true])for(const freshReceipt of [false,true])for(const numeric of [false,true]){const context={$record:key,$other:'value',freshReceipt,data:{hasChildren:()=>oldObject},newData:{hasChildren:()=>newObject,exists:()=>true,isNumber:()=>numeric}},run=expr=>vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+expr,context);assert.equal(run(next),run(previous));assert.equal(run(next),key==='KEY'&&!oldObject&&!newObject&&freshReceipt&&numeric);}
});
test('propiedades públicas no fabrican el marcador y el cuerpo OR no escapa guardas escalares',()=>{
 const vm=require('node:vm'),parts=['sisventas','listas_materiales','$record','field'];assert.throws(()=>G.withScalarSafety(null));assert.throws(()=>G.withScalarSafety(()=>false)(parts));
 const gate=G.withScalarSafety(()=> 'false || true'),context={$record:'KEY',data:{hasChildren:()=>true},newData:{hasChildren:()=>false}};assert.equal(vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+gate(parts),context),false);
 const fake=()=> 'true';fake.scalarSafety=true;fake.withScalarSafety=true;const r={sisventas:{listas_materiales:{$record:{$other:{}}}}};G.install({rules:r,fields:[{parts:['sisventas','listas_materiales','$source','field'],tokens:['sisventas','listas_materiales','KEY','field'],type:'true'}],pattern:paths=>'^'+paths[0].join('\\/')+'$',leafGate:fake,containerGate:()=> 'false'});assert(r.sisventas.listas_materiales.$record.$other['.write'].includes('!data.hasChildren()'));
});
test('bound y proxy no copian el marcador privado y el cuerpo no cambia los bindings',()=>{
 const parts=['sisventas','listas_materiales','$record','field'],gate=G.withScalarSafety(()=> 'true');
 for(const callback of [gate.bind(null),new Proxy(gate,{})]){const r={sisventas:{listas_materiales:{$record:{$other:{}}}}};G.install({rules:r,fields:[{parts:['sisventas','listas_materiales','$source','field'],tokens:['sisventas','listas_materiales','KEY','field'],type:'true'}],pattern:paths=>'^'+paths[0].join('\\/')+'$',leafGate:callback,containerGate:()=> 'false'});assert.equal((r.sisventas.listas_materiales.$record.$other['.write'].match(/!data[.]hasChildren/g)||[]).length,2);}
 assert.throws(()=>G.withScalarSafety(bindings=>{bindings.push('$other');return 'true';})(parts));assert.deepEqual(parts,['sisventas','listas_materiales','$record','field']);
});

test('PlanC conserva exactamente claves ASCII no vacías hasta 160 y los nombres reservados',()=>{
 const vm=require('node:vm'),expression=G.dynamicSafety(['sisventas','$key','$key']);
 const samples=['','A','-','_','a'.repeat(159),'a'.repeat(160),'a'.repeat(161),'constructor','prototype','__proto__','a/b','a.b','a b','ñ','😀','a\n','a\r','a\u0000'];
 for(let code=0;code<128;code++)samples.push(String.fromCharCode(code),'A'+String.fromCharCode(code)+'Z');
 for(const key of samples){const expected=/^[-A-Za-z0-9_]{1,160}$/.test(key)&&!['__proto__','constructor','prototype'].includes(key);assert.equal(vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+expression,{$key:key}),expected,JSON.stringify(key));}
 assert.equal((expression.match(/\.length <= 160/g)||[]).length,1);
 assert(G.technicalPointerOldGuard.includes('{1,160}'));
});

test('borrar URL histórica larga no exige tope del valor anterior pero nunca admite objetos',()=>{
 const vm=require('node:vm');for(const field of ['imagenUrl','proveedorUrl']){
  const r={sisventas:{ordenes:{$record:{$other:{}}}}};G.install({rules:r,fields:[{parts:['sisventas','ordenes','$source','items','$line',field],tokens:['sisventas','ordenes','O','items','0',field],type:'newData.isString() && newData.val().length <= 4096'}],pattern:paths=>'^'+paths[0].join('\\/')+'$',leafGate:()=> 'freshReceipt',containerGate:()=> 'false'});
  const expression=r.sisventas.ordenes.$record.$other.$purchaseField4.$purchaseField5['.write'];
  for(const old of ['x'.repeat(4*1024*1024+65),{}])for(const freshReceipt of [true,false]){
   const context={$record:'O',$other:'items',$purchaseField4:'0',$purchaseField5:field,freshReceipt,data:{hasChildren:()=>typeof old==='object'},newData:{hasChildren:()=>false,exists:()=>false}};
   assert.equal(vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+expression,context),typeof old==='string'&&freshReceipt);
  }
 }
});

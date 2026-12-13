'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),Policy=require('../scripts/lib/purchase-exterior-close-target-policy.cjs');
class Snapshot{constructor(v){this.v=v??null;}child(path){let v=this.v;for(const k of String(path).split('/').filter(Boolean))v=v?.[k];return new Snapshot(v);}val(){return this.v;}exists(){return this.v!==null;}isString(){return typeof this.v==='string';}isNumber(){return typeof this.v==='number'&&Number.isFinite(this.v);}isBoolean(){return typeof this.v==='boolean';}}
const get=(o,p)=>p.split('/').reduce((v,k)=>v?.[k],o),put=(o,p,v)=>{const parts=p.split('/');let n=o;for(const k of parts.slice(0,-1))n=n[k]??={};n[parts.at(-1)]=v;};
function fixture(domain='ventas',summary=false,path='_svReadRevision'){
 const id='fixture_sale',before={_svReadRevision:1,_svReadOperation:'old',_svPurchaseOperation:'old'},after={...before,_svReadRevision:2,_svReadOperation:'operation_fixture',_svPurchaseOperation:'operation_fixture'};
 const root={},post={};put(root,'sisventas/'+domain+'/'+id,before);put(post,'sisventas/'+domain+'/'+id,after);if(summary){put(root,'sisventas/compras_resumen/'+domain+'/'+id,{_svReadRevision:1});put(post,'sisventas/compras_resumen/'+domain+'/'+id,{_svReadRevision:2});}
 const base=summary?'sisventas/compras_resumen/'+domain+'/'+id:'sisventas/'+domain+'/'+id,old=get(root,base+'/'+path),next=get(post,base+'/'+path);
 return{root,post,intent:{operationId:'operation_fixture'},receipt:{},record:{domain,key:id,path:'sisventas/'+domain+'/'+id,beforePresent:true,beforeRevision:1,afterRevision:2},target:{path,summary,oldPresent:old!=null,present:next!=null,...(old!=null?{oldValue:old}:{}),...(next!=null?{value:next}:{})}};
}
const expressions={post:'P',intent:'I',receipt:'R',record:'D',target:'T'};
function evaluate(f,policy=Policy){const code=policy.predicate(expressions).replace(/\.matches\(/g,'.match(');return !!vm.runInNewContext(code,{root:new Snapshot(f.root),P:new Snapshot(f.post),I:new Snapshot(f.intent),R:new Snapshot(f.receipt),D:new Snapshot(f.record),T:new Snapshot(f.target)},{timeout:100});}
test('metadata source and operational mirror require original old leaf, revision and operation',()=>{assert(evaluate(fixture()));assert(evaluate(fixture('inventario_operativo',true)));for(const mutate of [f=>f.target.oldValue=3,f=>f.target.oldPresent=false,f=>f.record.afterRevision=3,f=>f.record.path='sisventas/ventas/foreign',f=>put(f.post,'sisventas/ventas/fixture_sale/_svReadOperation','other')]){const f=fixture();mutate(f);assert.equal(evaluate(f),false);}});
test('unbound financial leaves, parent paths, dangerous segments and other domains fail closed',()=>{for(const path of ['','items','items/0/precio','items/0/qty','items/0/costoTotalCompra','pagos/x/monto','total','iva','comisiones/0/monto','constructor','items/0/__proto__'])assert.equal(evaluate(fixture('ventas',false,path)),false,path);assert.equal(evaluate(fixture('clientes')),false);assert.equal(evaluate(fixture('ventas',true)),false);});
test('inventory compiler cannot authorize enCompra or consumed ledger through wildcard',()=>{const policy=Policy.create({inventory:c=>c.sourceNew+".child('general').val() === "+c.sourceOld+".child('general').val()"});for(const path of ['enCompra','consumido','asignaciones/sale/consumido'])assert.equal(evaluate(fixture('inventario_operativo',false,path),policy),false);});
test('mirror metadata cannot smuggle excluded fields or different values',()=>{const f=fixture('inventario_operativo',true);put(f.post,'sisventas/compras_resumen/inventario_operativo/fixture_sale/_svReadRevision',3);f.target.value=3;assert.equal(evaluate(f),false);for(const path of ['operaciones/id','asignaciones/sale/reservado','items/0/imagen','_svPurchaseOperation'])assert.equal(evaluate(fixture('ordenes',true,path)),false);});
test('compiler ports are build-time explicit and never receipt boolean capabilities',()=>{assert.throws(()=>Policy.create({unknown:()=>''}));assert.throws(()=>Policy.create({saleLine:'true'}));assert.throws(()=>Policy.create({saleLine:()=> 'true'}).predicate(expressions));assert.throws(()=>Policy.predicate({...expressions,record:null}));const text=Policy.predicate(expressions);assert(!text.includes("child('proofs')"));assert(!text.includes('lotCents'));});

test('bound offline line compiler composes historical 8x100 plus received lot600 =1400; PVP and aliases remain denied',()=>{
 const f=fixture('ventas',false,'items/0/costoTotalCompra'),base='sisventas/ventas/fixture_sale';
 put(f.root,base+'/items/0',{costoUnitarioAntesPreparacion:100,qty:10,precio:999});put(f.post,base+'/items/0',{costoUnitarioAntesPreparacion:100,qty:10,precio:999,costoTotalCompra:1400});f.target.present=true;f.target.value=1400;
 f.receipt={closingPrices:{0:{ventaKey:'fixture_sale',lineIndex:0,existing:8,lotCents:60000}}};
 const policy=Policy.create({saleLine:c=>[
 c.relative+" === 'items/' + "+c.receipt+".child('closingPrices/0/lineIndex').val() + '/costoTotalCompra'",
 c.receipt+".child('closingPrices/0/ventaKey').val() === "+c.key,
 c.sourceNew+".child('items/0/costoTotalCompra').val() === "+c.sourceOld+".child('items/0/costoUnitarioAntesPreparacion').val() * "+c.receipt+".child('closingPrices/0/existing').val() + "+c.receipt+".child('closingPrices/0/lotCents').val() / 100"
 ].join(' && ')});
 assert(evaluate(f,policy));f.target.value=600;put(f.post,base+'/items/0/costoTotalCompra',600);assert.equal(evaluate(f,policy),false);
 for(const path of ['items/0/precio','items/0/qty','items/0/PVP','items/0/cantidad']){const other=fixture('ventas',false,path);assert.equal(evaluate(other,policy),false);}
 f.receipt.closingPrices[0].ventaKey='foreign';assert.equal(evaluate(f,policy),false);
});
test('new orders need absent original even for metadata',()=>{assert.equal(evaluate(fixture('ordenes')),false);});

test('new close list metadata mirrors stay bound to actual source and compiler',()=>{const policy=Policy.create({listLinks:c=>c.sourceNew+".child('estado').val() === 'cerrada'"});for(const [field,value]of [['exteriorCloseOperationId','operation_fixture'],['cerradaEn',123],['cerradaPor','fixture_admin']]){const f=fixture('listas_materiales',true,field),base='sisventas/listas_materiales/fixture_sale',mirror='sisventas/compras_resumen/listas_materiales/fixture_sale';put(f.post,base+'/estado','cerrada');put(f.post,base+'/'+field,value);put(f.post,mirror+'/'+field,value);f.target.present=true;f.target.value=value;assert(evaluate(f,policy));f.target.value=field==='cerradaEn'?124:'other';put(f.post,mirror+'/'+field,f.target.value);assert.equal(evaluate(f,policy),false);}});

test('legacy assignment zeros rejected even with bound inventory compiler',()=>{const policy=Policy.create({inventory:c=>c.sourceNew+".child('general').val() === "+c.sourceOld+".child('general').val() - 1 && "+c.sourceNew+".child('reservado').val() === "+c.sourceOld+".child('reservado').val() + 2"});for(const field of ['consumido','liberado']){const f=fixture('inventario_operativo',false,'asignaciones/sale_fixture/'+field),base='sisventas/inventario_operativo/fixture_sale';put(f.root,base+'/general',1);put(f.root,base+'/reservado',0);put(f.post,base+'/general',0);put(f.post,base+'/reservado',2);put(f.post,base+'/asignaciones/sale_fixture/'+field,0);f.record.inventorySlot=0;f.receipt={inventory:[{assignments:[{saleKey:'sale_fixture'}]}]};f.target.assignmentSlot=0;f.target.present=true;f.target.value=0;assert.equal(evaluate(f,policy),false);assert.equal(evaluate(f),false);put(f.root,base+'/asignaciones/sale_fixture/'+field,1);f.target.oldPresent=true;f.target.oldValue=1;assert.equal(evaluate(f,policy),false);}});

test('only preserved before-unit RAW canonical six-place strings pass a source-bound sale-line compiler',()=>{const policy=Policy.create({saleLine:c=>c.sourceNew+".child('items/0/costoUnitarioAntesPreparacion').val() === "+c.sourceOld+".child('items/0/costoUnitarioCompra').val()"});function make(raw){const f=fixture('ventas',false,'items/0/costoUnitarioAntesPreparacion'),base='sisventas/ventas/fixture_sale';put(f.root,base+'/items/0/costoUnitarioCompra',raw);put(f.post,base+'/items/0/costoUnitarioAntesPreparacion',raw);f.target.present=true;f.target.value=raw;return f;}assert(evaluate(make('100.00'),policy));assert(evaluate(make('0.123456'),policy));assert.equal(evaluate(make('100.00')),false,'type alone is not authority');for(const raw of ['1e2','0100.00','100.1234567','NaN',false])assert.equal(evaluate(make(raw),policy),false,String(raw));const changed=make('100.00');changed.target.value='200.00';put(changed.post,'sisventas/ventas/fixture_sale/items/0/costoUnitarioAntesPreparacion','200.00');assert.equal(evaluate(changed,policy),false);});
test('numeric sale identifier is preserved only by bound order ports, never arbitrary fields',()=>{for(const domain of ['ordenes','inventario_operativo']){const rel=domain==='ordenes'?'ventaId':'asignaciones/S/ventaId',f=fixture(domain,false,rel),base='sisventas/'+domain+'/fixture_sale';if(domain==='ordenes'){delete f.root.sisventas.ordenes.fixture_sale;f.record.beforePresent=false;f.record.beforeRevision=0;f.record.afterRevision=1;put(f.post,base+'/_svReadRevision',1);}put(f.root,'sisventas/ventas/S/id',123);put(f.post,base+'/'+rel,123);f.target.present=true;f.target.value=123;const compiler=c=>c.sourceNew+'.child('+JSON.stringify(rel)+").val() === root.child('sisventas/ventas/S/id').val()",policy=Policy.create(domain==='ordenes'?{order:compiler}:{inventory:compiler});assert.equal(evaluate(f,policy),domain==='ordenes');assert.equal(evaluate(f),false);f.target.value=456;put(f.post,base+'/'+rel,456);assert.equal(evaluate(f,policy),false);}});

test('summary source selectors use explicit Boolean comparison and reject truthy nonbooleans',()=>{const code=Policy.predicate(expressions);assert((code.match(/child\("summary"\)\.val\(\) === true \?/g)||[]).length >= 2);assert(!/child\("summary"\)\.val\(\) \?/.test(code));for(const summary of ['true',1,null,{}]){const f=fixture('inventario_operativo',true);f.target.summary=summary;assert.equal(evaluate(f),false);}assert(evaluate(fixture('inventario_operativo',true)));assert(evaluate(fixture('inventario_operativo',false)));});

test('emitted dangerous segment matcher uses whole-path anchors with exact segment equivalence',()=>{
 const code=Policy.predicate(expressions),tokens=require('../scripts/lib/rtdb-rules-expression-compact.cjs').tokens(code);
 const emitted=tokens.find(t=>t.kind==='regex'&&t.text.includes('__proto__')).text;
 assert(emitted.startsWith('/^'));assert(emitted.endsWith('$/'));assert(!emitted.includes('(^|'));
 const matcher=new vm.Script(emitted).runInNewContext(),old=/(^|\/)(__proto__|constructor|prototype)(\/|$)/,valid=/^[-A-Za-z0-9_]+(\/[-A-Za-z0-9_]+)*$/;
 const whole=path=>{const m=matcher.exec(path);return m!==null&&m[0].length===path.length;};
 const segments=['a','0','__proto__','constructor','prototype','xconstructor','constructorx','__proto__x','a-b','_'];
 for(const a of segments)for(const b of segments)for(const c of segments){const path=[a,b,c].join('/');assert(valid.test(path));assert.equal(whole(path),old.test(path),path);}
 for(const bad of ['__proto__','constructor','prototype'])for(const path of [bad,bad+'/x','x/'+bad,'x/'+bad+'/y'])assert(whole(path),path);
 for(const path of ['constructorx','xprototype','a/__proto__x/b','items/0/costoTotalCompra','a/b/c'])assert.equal(whole(path),false,path);
});

test('excluded and numeric emitted matchers preserve exact enums and whole-path segment semantics',()=>{
 const tokens=require('../scripts/lib/rtdb-rules-expression-compact.cjs').tokens(Policy.predicate(expressions));
 const patterns=tokens.filter(t=>t.kind==='regex').map(t=>t.text);
 const blocked=patterns.find(x=>x.includes('(audit|auditoria|')),numeric=patterns.find(x=>x.includes('(costoUnitarioAntesPreparacion|costoTotalCompra|'));
 assert(blocked&&numeric);const whole=(literal,path)=>{const r=new vm.Script(literal).runInNewContext(),m=r.exec(path);return m!==null&&m[0].length===path.length;};
 const originalSource=require('node:fs').readFileSync(require.resolve('../scripts/lib/purchase-exterior-close-target-policy.cjs'),'utf8');
 const names=/const numericFields='([^']+)'/.exec(originalSource)[1].split('|');
 const expectedBlocked='^([-A-Za-z0-9_]+\\/)*('+Policy.excluded.join('|')+')(\\/[-A-Za-z0-9_]+)*$';
 assert.equal(blocked.slice(1,-1),expectedBlocked);assert.equal(numeric.slice(1,-1),'^([-A-Za-z0-9_]+\\/)*('+names.join('|')+')$');
 const oldBlocked=new RegExp('(^|/)('+Policy.excluded.join('|')+')(/|$)'),oldNumeric=new RegExp('(^|/)('+names.join('|')+')$');
 for(const name of [...Policy.excluded,...names,'other','auditx','xcostoTotal','constructor'])for(const path of [name,'a/'+name,name+'/b','a/'+name+'/b','a/0/'+name]){assert.equal(whole(blocked,path),oldBlocked.test(path),'excluded '+path);assert.equal(whole(numeric,path),oldNumeric.test(path),'numeric '+path);}
 assert(!patterns.some(x=>x.includes('(^|')));
});

test('all target Boolean DTO conditions are explicit and fake truthy values fail closed',()=>{
 const code=Policy.predicate(expressions);
 for(const name of ['summary','oldPresent','present']){const val='T.child('+JSON.stringify(name)+').val()';assert(!code.includes('!'+val));assert(!code.includes('('+val+' &&'));assert(!code.includes(' && '+val+' &&'));}
 for(const name of ['oldPresent','present'])assert(code.includes('T.child('+JSON.stringify(name)+').val() === true'));
 for(const name of ['summary','oldPresent','present'])assert(code.includes('T.child('+JSON.stringify(name)+').val() === false'));
 for(const field of ['summary','oldPresent','present'])for(const value of [null,undefined,0,1,'true','false',{},[]]){const f=fixture();if(value===undefined)delete f.target[field];else f.target[field]=value;assert.equal(evaluate(f),false,field+' '+String(value));}
 const absent=fixture('ventas',false,'_svPurchaseOperation');delete absent.root.sisventas.ventas.fixture_sale._svPurchaseOperation;absent.target.oldPresent=false;delete absent.target.oldValue;assert(evaluate(absent));assert(evaluate(fixture()));
});

test('stock revision applies to inventory and its summary only with a matching increment',()=>{
 const policy=Policy.create({inventory:c=>c.sourceNew+".child('stockFlowRevision').val() === "+c.sourceOld+".child('stockFlowRevision').val() + 1"});
 for(const summary of [false,true]){
  const f=fixture('inventario_operativo',summary,'stockFlowRevision');
  for(const prefix of ['sisventas/','sisventas/compras_resumen/']){
   const path=prefix+'inventario_operativo/fixture_sale/stockFlowRevision';
   put(f.root,path,5);put(f.post,path,6);
  }
  Object.assign(f.target,{oldPresent:true,present:true,oldValue:5,value:6});
  assert.equal(evaluate(f,policy),true);
  put(f.post,'sisventas/inventario_operativo/fixture_sale/stockFlowRevision',7);
  assert.equal(evaluate(f,policy),false);
 }
});

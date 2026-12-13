const test=require('node:test'),assert=require('node:assert/strict');
const Writer=require('../js/core/sale-writer.v1.js'),Costs=require('../js/core/sale-costs.v1.js'),V3=require('../js/v3/budget-integration.js');
function writer(){return Writer.create({SVSaleCosts:Costs.create({obtenerProductoPorCodigoVenta:()=>null})});}
for(const price of [undefined,null,'','   ',false,NaN,Infinity])test('real sale writer rejects missing or invalid price '+String(price)+' instead of creating a free sale',()=>{
 const item={desc:'Producto ficticio',qty:1,costoUnitarioCompra:25,costoTotalCompra:25,costoVersion:1};if(price!==undefined)item.punit=price;
 const source={items:[item],conIva:false},before=JSON.stringify(source);
 assert.throws(()=>writer().prepare(source,null),/precio/);assert.equal(JSON.stringify(source),before);
 if(price!==false)assert.equal(V3.build(source).ready,false);
});
test('explicit authorized free line remains a distinct valid economic input',()=>{const result=writer().prepare({items:[{desc:'Sin referencia actual autorizado',qty:1,punit:0,costoUnitarioCompra:0,costoTotalCompra:0,costoVersion:1,costoOrigen:'duplicado_sin_referencia_actual'}],conIva:false},null);assert.equal(result.total,0);assert.equal(result.items[0].costoUnitarioCompra,0);assert.equal(V3.build(result).ready,true);});
for(const alias of ['punit','precio','precioUnitario'])for(const price of [0,'0',100,'100.25'])test('existing price alias '+alias+' retains explicit value '+price,()=>{const result=writer().prepare({items:[{qty:1,[alias]:price,costoUnitarioCompra:25,costoVersion:1}],conIva:false},null);assert.equal(result.items[0].punit,Number(price));assert.equal(result.total,Number(price));});
test('null primary price retains a valid existing alternate alias',()=>{const result=writer().prepare({items:[{qty:1,punit:null,precio:100,costoUnitarioCompra:25,costoVersion:1}],conIva:false},null);assert.equal(result.total,100);});
for(const change of ['db','revision','auth','viewing'])for(const method of ['commit','save'])test('real writer '+method+' stops '+change+' change during held stock load before push or atomic',{timeout:2000},async()=>{let release,started,atomic=0,push=0;const loading=new Promise(resolve=>{started=resolve;});const root={fbApp:{options:{databaseURL:'https://demo-sales.firebaseio.com'}},sessionStorage:{getItem(){return null;},setItem(){assert.fail('unexpected pending sale');},removeItem(){assert.fail('unexpected cleanup');}},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},SVSaleCosts:Costs.create({}),SVStockPurchaseCosts:{load:()=>new Promise(resolve=>{release=resolve;started();})},SVLaborWrites:{atomic:async()=>{atomic++;return {committed:true};}},fbRef:()=>({}),fbPush:()=>{push++;return {key:'ficticio'};}};const api=Writer.create(root),record={items:[{desc:'Ficticio',qty:1,punit:100,costoUnitarioCompra:25}],conIva:false};const pending=method==='commit'?api.commit({record,key:'ficticio'}):api.save(record);await loading;if(change==='db')root.fbDB={};if(change==='revision')root.PERMISOS_ROLES.admin.indiceRevision++;if(change==='auth')root.fbAuth.currentUser={uid:'u'};if(change==='viewing')root._impersonacionOriginal={uid:'other'};release();await assert.rejects(pending,/sesión|contexto/i);assert.equal(push,0);assert.equal(atomic,0);});
test('foreign Auth UID rejects before stock lookup',async()=>{let reads=0;const root={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'other'}},fbDB:{},SVStockPurchaseCosts:{load:async()=>{reads++;}},SVSaleCosts:Costs.create({})};await assert.rejects(Writer.create(root).commit({record:{items:[]},key:'ficticio'}),/sesión|contexto/i);assert.equal(reads,0);});

for(const change of ['account','revision','db','epoch'])test('sale save checks '+change+' before the deferred create',async()=>{
 let io=0;
 const root={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},_svOperacionesSesionEpoch:1,
  fbApp:{options:{databaseURL:'https://demo-sales.firebaseio.com'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},
  sessionStorage:{getItem(){io++;return null;},setItem(){io++;},removeItem(){io++;}},
  SVStockPurchaseCosts:{load(){io++;}},fbPush(){io++;},SVLaborWrites:{atomic(){io++;}}};
 const pending=Writer.create(root).save({items:[]});
 if(change==='account'){root.currentUserUid='other';root.fbAuth.currentUser={uid:'other'};}
 if(change==='revision')root.PERMISOS_ROLES.admin.indiceRevision++;
 if(change==='db')root.fbDB={};
 if(change==='epoch')root._svOperacionesSesionEpoch++;
 await assert.rejects(pending,/sesión|contexto/i);assert.equal(io,0);
});

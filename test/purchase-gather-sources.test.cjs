'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const {create}=require('../js/modules/purchase-gather-sources');
const hash='a'.repeat(64),parentHash='b'.repeat(64);
const candidate=(kind,key='same')=>({source:{kind,key},sourceHash:hash,label:'Ficticio',detail:'Un producto'});
test('un presupuesto prepara una compra sin identificadores de venta ni movimiento de inventario desde el cliente',async()=>{
  const commands=[];
  const session=create({current:()=>true,source:{
    list:async({kind})=>({items:[candidate(kind,'P1')]}),
    async apply(input){commands.push(input);return {committed:true,preparationKey:'draft_stock'};}
  }});
  await assert.rejects(session.apply(),/Elegí al menos un origen/);
  const page=await session.list('budget');
  assert.equal(session.choose(page.items[0],true),true);
  assert.deepEqual(commands,[]);
  assert.equal((await session.apply()).preparationKey,'draft_stock');
  assert.deepEqual(commands,[{preparationKey:null,expectedPreparationHash:null,
    sources:[{kind:'budget',key:'P1',sourceHash:hash}]}]);
});
test('una venta puede abrir una preparación reutilizada y sumar un solo presupuesto al borrador existente',async()=>{
  const source={
    list:async({kind})=>({items:[candidate(kind)],preparationHash:parentHash}),
    async apply(input){return {committed:true,preparationKey:input.preparationKey??'existing',reused:input.preparationKey===null};}
  };
  const single=create({current:()=>true,source});
  single.choose((await single.list('sale')).items[0],true);
  assert.equal((await single.apply()).reused,true);
  const append=create({current:()=>true,source,preparationKey:'existing'});
  append.choose((await append.list('budget')).items[0],true);
  assert.equal((await append.apply()).preparationKey,'existing');
});
test('abrir la ruta anterior tampoco escribe ni libera preparaciones descartadas',async()=>{
  const source=readFileSync(join(__dirname,'../js/modules/purchase-orders.js'),'utf8');
  const start=source.indexOf('  window.ocNuevaCompraConjunta=async function(){');
  const end=source.indexOf('  async function deleteDiscardedPreparation(',start);
  assert.ok(start>=0&&end>start);
  const window={permisoModulo:()=>true,SVOperationalWrites:{multi(){assert.fail('Escritura al abrir');}}};
  const button={},modal={style:{}},body={querySelector:()=>button};
  vm.runInNewContext(source.slice(start,end),{
    window,openGatherSources:()=>false,state:{lists:[{origen:'conjunta',estado:'discarded'}]},cancellationsInFlight:new Set(),
    jointEligible:()=>false,ensureModal:()=>modal,document:{getElementById:id=>id.endsWith('-body')?body:{}},
    restoreDiscardedJointSources(){assert.fail('Restauración al abrir');},deleteDiscardedPreparation(){assert.fail('Borrado al abrir');}
  });
  await window.ocNuevaCompraConjunta();
  assert.equal(modal.style.display,'flex');
  assert.equal(typeof button.onclick,'function');
});
test('mantiene la selección de ambos tipos, envía identidades y hashes, y bloquea el clic doble',async()=>{
  let complete;
  const writes=[];
  const session=create({current:()=>true,source:{
    list:async({kind})=>({items:[candidate(kind)]}),
    apply(input){writes.push(input);return new Promise(resolve=>{complete=resolve;});}
  }});
  const sales=await session.list('sale');
  assert.equal(session.choose(sales.items[0],true),true);
  const budgets=await session.list('budget');
  assert.equal(session.choose(budgets.items[0],true),true);
  assert.equal(session.count(),2);
  const first=session.apply();
  assert.equal(await session.apply(),null);
  assert.deepEqual(writes,[{preparationKey:null,expectedPreparationHash:null,sources:[
    {kind:'sale',key:'same',sourceHash:hash},{kind:'budget',key:'same',sourceHash:hash}
  ]}]);
  complete({committed:true,preparationKey:'joint'});
  assert.equal((await first).preparationKey,'joint');
  assert.equal(await session.apply(),null);
});
test('sumar a una preparación exige el mismo snapshot y no repite un resultado incierto',async()=>{
  let writes=0,reads=0;
  const session=create({preparationKey:'joint',current:()=>true,source:{
    list:async({kind})=>({items:[candidate(kind)],preparationHash:reads++?hash:parentHash}),
    apply(input){writes++;assert.equal(input.expectedPreparationHash,parentHash);return Promise.resolve({committed:false});}
  }});
  const page=await session.list('budget');
  session.choose(page.items[0],true);
  await assert.rejects(session.apply(),{outcome:'unknown'});
  await assert.rejects(session.list('sale'),/cambió/);
  await assert.rejects(session.apply(),{outcome:'unknown'});
  assert.equal(writes,1);
});
test('cambiar de solapa cancela la lectura anterior y cerrar descarta su respuesta',async()=>{
  let release;
  let signal;
  const session=create({current:()=>true,source:{
    list:({kind,signal:currentSignal})=>{
      if(kind==='sale'){signal=currentSignal;return new Promise(resolve=>{release=resolve;});}
      return Promise.resolve({items:[candidate(kind)]});
    },
    apply(){assert.fail('No guardar al navegar');}
  }});
  const sales=session.list('sale');
  const budgets=await session.list('budget');
  assert.equal(signal.aborted,true);
  session.close();release({items:[candidate('sale')]});
  assert.equal(await sales,null);
  assert.equal(session.choose(budgets.items[0],true),false);
});

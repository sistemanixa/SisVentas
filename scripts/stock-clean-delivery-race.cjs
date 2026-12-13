'use strict';
// Run explicitly with a local Rules candidate. The fixture starts its own RTDB emulator.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const native = require('../test/helpers/ot-fields-native-rules-fixture.cjs');
const { create } = require('../js/core/stock-clean-ot-adapter.v1');
const Record = require('../js/core/record-list-model');

function seed(twoOrders) {
  const product = {general:5,stockFlowRevision:2,_svReadRevision:3};
  const orders = {}, summaries = {};
  for (const key of twoOrders ? ['ot','ot2'] : ['ot']) {
    orders[key] = {
      fbKey:key, id:'OT-FICTICIA-'+key, estado:'en_proceso', stockFlowRevision:1,
      materiales:[{productoKey:'p',cod:'P-FIC',vendida:4,entregada:2,instalada:0,
        devueltaPendiente:0,devuelta:0,custodiaActiva:true,costoUnitario:37,
        enTecnico:0,danada:0,faltante:0}]
    };
    summaries[key] = Record.summary('ordenes_trabajo',orders[key]);
  }
  return {
    sv_chat_roles:{uid:{activo:true,rol:'admin'}},
    sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},
      acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}}},
    sisventas:{
      config:{stockFlow:{schema:1,ready:true,cutId:'cut'}}, productos:{p:{unidad:'Unidad'}},
      inventario_operativo:{p:product},compras_resumen:{inventario_operativo:{p:structuredClone(product)}},
      ordenes_trabajo:orders,listados_resumen:{ordenes_trabajo:summaries}
    }
  };
}

async function race(emu, twoOrders) {
  const initial = seed(twoOrders);
  await emu.seed(initial);
  const actor = {uid:'uid',role:'admin',permissionRevision:1,accessVersion:null,name:'Ficticio'};
  const keys = ['ot',twoOrders?'ot2':'ot'];
  const requests = [];
  let release, timer;
  const barrier = new Promise(resolve=>{release=resolve;});
  async function attempt(otKey,index) {
    const store = new Map();
    const client = create({
      databaseId:'demo',pendingStorage:{
        getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)
      },
      capture:()=>actor,current:()=>true,operationId:()=> 'delivery-00'+index,isService:()=>false,
      async readFresh(p) {
        const response = await emu.request(p,'GET',undefined,actor.uid);
        assert.equal(response.status,200);
        return response.json();
      },
      async update(patch) {
        requests.push(index);
        if(requests.length===2) release();
        await barrier;
        const response = await emu.request('','PATCH',patch,actor.uid);
        if(response.status===401) {
          assert.deepEqual(await response.json(),{error:'Permission denied'});
          throw Object.assign(Error('denied'),{code:'PERMISSION_DENIED'});
        }
        assert.equal(response.status,200);
        await response.body.cancel();
      }
    });
    const handle = await client.prepare({otKey,kind:'delivery',expectedRevision:1});
    return client.save(handle,[{rowKey:'0',productKey:'p',quantity:1}]);
  }
  try {
    const outcomes = await Promise.race([
      Promise.allSettled(keys.map(attempt)),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Delivery race timed out')),20000);})
    ]);
    assert.equal(requests.length,2);
    const winner = outcomes.findIndex(x=>x.status==='fulfilled');
    assert.notEqual(winner,-1);
    assert.equal(outcomes[1-winner].reason?.code,'SV_STOCK_WRITE_REJECTED');
    const db = await emu.get('sisventas');
    for(const table of [db.inventario_operativo,db.compras_resumen.inventario_operativo]) {
      assert.equal(table.p.general,4);
      assert.equal(table.p.stockFlowRevision,3);
    }
    for(const key of new Set(keys)) {
      for(const table of [db.ordenes_trabajo,db.listados_resumen.ordenes_trabajo])
        assert.equal(table[key].materiales[0].entregada,key===keys[winner]?3:2);
      assert.equal(db.ordenes_trabajo[key].materiales[0].costoUnitario,37);
      if(key!==keys[winner]) assert.deepEqual(db.ordenes_trabajo[key],initial.sisventas.ordenes_trabajo[key]);
    }
    console.log(twoOrders?'Two orders, one delivery':'Same order, one delivery');
  } finally {clearTimeout(timer);}
}

async function main() {
  const rulesBase = process.argv[2];
  if(!rulesBase || !fs.statSync(rulesBase).isFile()) throw Error('Pass a local RTDB Rules file');
  const bytes = fs.readFileSync(rulesBase);
  if(bytes.length>10485760) throw Error('Rules size exceeds limit');
  console.log('Rules SHA256',createHash('sha256').update(bytes).digest('hex'));
  process.env.SV_OT_FIELDS_RULES_BASE=path.resolve(rulesBase);
  const runtime = {...native.prerequisites(),rulesSetupTimeoutMs:120000};
  if(runtime.missing.length)throw Error('Missing emulator prerequisites');
  const emu = await native.create({runtime,exactRules:true});
  try {
    await race(emu,false);
    await race(emu,true);
  } finally {await emu.close();}
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={race,seed};

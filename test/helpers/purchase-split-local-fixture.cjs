'use strict';

const path=require('node:path');
const fs=require('node:fs');
const {createHash}=require('node:crypto');

const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'../..'));
const source=name=>require(path.join(root,name));
const LIST='sisventas/listas_materiales/';
const SALE='sisventas/ventas/';
const INV='sisventas/inventario_operativo/';
const ORDER='sisventas/ordenes/';
const seller='fixture_admin';
const splitId='split_ficticio_001';
const recoveryId='recover_ficticio_001';

const paths=[
  'test/helpers/purchase-planned-flow.cjs','cotizador/purchase-business-planner.js',
  'cotizador/purchase-preparation-split-plan.js','cotizador/purchase-split-recovery-input.js',
  'cotizador/purchase-legacy-partial-recovery-plan.js','cotizador/purchase-approval-materializer.js',
  'cotizador/purchase-commercial-projections.js','cotizador/purchase-relations-projector.js',
  'cotizador/operational-read-model.js','cotizador/sale-delete-target-index.js',
  'cotizador/commercial-pages-projections.js','cotizador/client-account-projections.js',
  'cotizador/commercial-models/purchase-simulator-dto.v1.js','js/core/operational-writes.js',
  'js/core/purchase-approved-wire.v1.js','js/modules/exterior-preparation.js'
];
function fingerprints(){
  return Object.fromEntries(paths.map(file=>{
    const location=path.join(root,file);
    return [file,fs.existsSync(location)?createHash('sha256').update(fs.readFileSync(location)).digest('hex'):null];
  }));
}
function setPaths(state,patch){
  for(const [path,value] of Object.entries(patch)){
    const keys=path.split('/');
    let node=state;
    for(const key of keys.slice(0,-1))node=node[key]??={};
    if(value===null)delete node[keys.at(-1)];
    else node[keys.at(-1)]=value&&typeof value==='object'&&value['.sv']==='timestamp'?Date.now():structuredClone(value);
  }
}
function getPurchaseSource(data){
  const prep=source('js/modules/exterior-preparation.js');
  const item=(linea,needed)=>({productoKey:'product',codigo:'P1',descripcion:'Producto ficticio',linea,
    proveedorKey:'provider',proveedor:'Proveedor ficticio',incluir:true,cantidadNecesaria:needed,cantidadComprar:needed,usarExistente:0,costoUnitario:20});
  const row=(id,needed,agreed)=>({key:'product|'+id+':0|provider',sourceLine:id+':0',sourceListId:id,
    code:'P1',description:'Producto ficticio',needed,existing:0,baselineUnit:20,qty:needed,agreed,
    method:'exterior',productKey:'product',provider:'Proveedor ficticio',providerKey:'provider',
    reference:{amount:agreed,currency:'USD',providerKey:'provider'}});
  const items=[item(0,2),item(0,3)];
  const sources=['A','B'].map((id,index)=>({listId:id,ventaFbKey:'sale'+id,ventaId:'V-'+id,cliente:'Cliente '+id,revenue:10000,baseline:items[index].cantidadNecesaria*20}));
  const params={usd:1000,payment:'USD',remoteTotalARS:0,revenue:20000,baseline:100};
  const sim=prep.calculateDraft({parameters:params,rows:[row('A',2,1),row('B',3,1.5)],extras:[],chosen:'remote'});
  delete sim.hasForeign;
  if(data==='sin-simulacion')return jointSource({version:5,parameters:{revenue:20000,baseline:100,retained:''},complete:false});
  return jointSource(sim);

  function jointSource(simuladorParaguay){
    return {
      listas_materiales:{
        joint:{numero:'LM-JOINT',estado:'preparacion',origen:'conjunta',sources,simuladorParaguay,
          items:items.map((value,i)=>({...value,linea:sources[i].listId+':0',sourceListId:sources[i].listId}))},
        ...Object.fromEntries(sources.map(({listId,ventaFbKey},index)=>[listId,{
          numero:'LM-'+listId,estado:'preparacion',origen:'venta',compraConjuntaId:'joint',
          ventaFbKey,ventaId:'V-'+listId,items:[items[index]]
        }]))
      },
      ventas:Object.fromEntries(sources.map(({listId,ventaFbKey},index)=>[ventaFbKey,{
        id:'V-'+listId,listaMaterialesId:listId,responsableUid:seller,audit:[{accion:'Original ficticio'}],
        subtotal:10000,iva:2100,total:12100,
        items:[{cod:'P1',productoKey:'product',qty:items[index].cantidadNecesaria,
          punit:10000/items[index].cantidadNecesaria,sub:10000,costoUnitarioCompra:20,costoTotalCompra:items[index].cantidadNecesaria*20}]
      }])),
      inventario_operativo:{product:{general:7,reservado:0,enCompra:0,consumido:0}},
      proveedores:{provider:{nombre:'Proveedor ficticio',activo:true}},
      productos:{product:{codigo:'P1',nombre:'Producto ficticio',activo:true}}
    };
  }
}
function recoveryFixture(){
  const stamp=Date.now()-1000,orderKey='orden_historica',receiptId='r_'+stamp+'_ficticio',admission='compra_'+orderKey;
  const items=['productA','productB'].map(productoKey=>({productoKey,codigo:productoKey,
    descripcion:'Ficticio '+productoKey,cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:9}));
  const originals={
    ordenes:{[orderKey]:{numero:'OC-0101',estado:'enviada',origen:'manual',items,
      recepcionPendiente:{id:receiptId,ts:stamp,fecha:'2026-12-05',usuario:'Operador ficticio',
        movements:items.map((item,index)=>({index,item:structuredClone(item),qty:1,costoUnitarioReal:12,proveedor:'Proveedor ficticio',proveedorKey:'provider'}))}}},
    inventario_operativo:{
      productA:{general:4,reservado:0,enCompra:1,operaciones:{[admission]:stamp-400,[receiptId]:stamp}},
      productB:{general:3,reservado:0,enCompra:2,operaciones:{[admission]:stamp-400}}
    },
    proveedores:{provider:{activo:true,nombre:'Proveedor ficticio'}}
  };
  return {originals,orderKey,receiptId};
}
function draftAfterMaterialization(sim){
  const prep=source('js/modules/exterior-preparation.js');
  const estimated=prep.calculateDraft({...sim,extras:sim.extras||[],chosen:'remote',
    parameters:{...sim.parameters,payment:'USD',remoteTotalARS:0}});
  delete estimated.hasForeign;
  return {...sim,...estimated};
}
module.exports={root,source,fingerprints,setPaths,getPurchaseSource,recoveryFixture,draftAfterMaterialization,
  LIST,SALE,INV,ORDER,seller,splitId,recoveryId};

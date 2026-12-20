'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {digest}=require('../../cotizador/labor-guard');
const {create}=require('../../cotizador/sale-withdrawal-custody-v4');
async function fixture(targeted=false){
 const sale={id:'V-0001',total:100,fecha:'2026-11-01',clienteFbKey:'c',responsableUid:'u',observaciones:'Demo'};
 const other={...sale,id:'V-0002',total:20};
 const f=await createCoordinatedBackend({ventas:{s:sale,t:other},pagos:{},reclamos:{},ordenes_trabajo:{},presupuestos:{}},{purchaseLabWithoutHistory:targeted});
 f.state.sv_chat_roles.u={activo:true,rol:'admin',nombre:'Demo'};
 f.state.sv_permisos={admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true},acciones:{ventas:{eliminar:true}}}};
 require('./sale-delete-financial-evidence.cjs').install(f);
 const {store,guard}=f;store.saleDeleteFenceReady=store.saleDeleteActivityFenceReady=true;
 store.query=async(path,field,value)=>structuredClone(Object.fromEntries(Object.entries(f.get(path)||{}).filter(([,row])=>row[field]===value)));
 const slots=new Map(),context={},session={actor:{uid:'u',claims:{uid:'u'}},revision:1,sessionId:'session',allowed:true,databaseId:'demo',cutId:'cut'};
 const storage={insertOnce(k,v){if(!slots.has(k))slots.set(k,v);return slots.get(k)===v;},lookup:k=>slots.get(k)??null};
 const open=()=>create({guard,store,databaseId:'demo',cutId:'cut',storage:{lookup:k=>storage.lookup(k),insertOnce:(k,v)=>storage.insertOnce(k,v)},authority:async c=>c===context?session:null});
 const input={ventaKey:'s',expectedHash:digest(sale)};
 return {...f,sale,other,storage,context,session,slots,open,preview:()=>open().preview(context,input)};
}
module.exports={fixture};

'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
function viewer(rows){
 const printed=[],buttons=[],box={querySelectorAll(){return buttons;}};
 const window={otData:rows,otActualId:'123',currentUserUid:'user',fbAuth:{currentUser:{uid:'user'}},
  open:()=>({document:{open(){},write(html){printed.push(html);},close(){}}})};
 const document={getElementById:id=>id==='ot-custodia-resumen'?{parentNode:{}}:id==='ot-remitos-entrega'?box:null};
 const source=fs.readFileSync(require.resolve('../js/modules/ot-material-custody'),'utf8');
 vm.runInNewContext(source,{window,document});
 return {window,buttons,printed};
}
const row=()=>({fbKey:'123',id:'OT-1',eliminado:true,remitosEntrega:{op:{id:'op',otId:'OT-1',numero:'RE-ARCHIVO',items:[{index:0,cantidad:1}]}}});
test('clave técnica antes que número de otra OT archivada',()=>{
 const other=row();other.id=other.remitosEntrega.op.otId='123';other.fbKey='1234';other.remitosEntrega.op.numero='AJENO';
 const v=viewer([other,row()]);v.window.otCustodiaVerRemito('op');a.equal(v.printed.length,1);a.match(v.printed[0],/RE-ARCHIVO/);
 v.window.otData=[other];v.window.otCustodiaVerRemito('op');a.equal(v.printed.length,1);
});
for(const [name,change] of Object.entries({duplicada:r=>[r,row()],operacion:r=>{r.remitosEntrega.op.id='x';return [r]},orden:r=>{r.remitosEntrega.op.otId='otra';return [r]}}))
 test('bloquea identidad contradictoria '+name,()=>{const v=viewer(change(row()));v.window.otCustodiaVerRemito('op');a.equal(v.printed.length,0)});
test('botón retenido detecta edición en sitio o retiro de sesión',()=>{
 const r=row(),v=viewer([r]),button={dataset:{deliveryReceipt:'op'}};v.buttons.push(button);v.window.otCustodiaRenderMateriales(r);button.onclick();a.equal(v.printed.length,1);
 r.remitosEntrega.op.items[0].cantidad=2;button.onclick();a.equal(v.printed.length,1);
 v.window.otCustodiaRenderMateriales(r);v.window._svOperacionesSesionEpoch=2;button.onclick();a.equal(v.printed.length,1);
});
test('acuse perdido antes de archivar, reinicio y reintentos sin volver a entregar',async()=>{
 const tree={},slots=new Map(),get=p=>p.split('/').reduce((o,k)=>o?.[k],tree),put=(p,v)=>{const keys=p.split('/'),k=keys.pop();keys.reduce((o,i)=>o[i]??={},tree)[k]=structuredClone(v)};
 const ot='sisventas/ordenes_trabajo/123',stock='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
 for(const p of [stock,mirror])put(p,{general:5,stockFlowRevision:1,_svReadRevision:1});
 put('sisventas/productos/p',{unidad:'Unidad'});put('sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'});
 put(ot,{id:'OT-1',estado:'pendiente',stockFlowRevision:1,materiales:[{productoKey:'p',vendida:1,entregada:0,instalada:0}]});
 let sends=0;
 const create=()=>Adapter.create({pendingStorage:{getItem:k=>slots.get(k)??null,setItem:(k,v)=>slots.set(k,v),removeItem:k=>slots.delete(k)},databaseId:'demo',capture:()=>({uid:'user',role:'admin',permissionRevision:1,accessVersion:null,name:'Ficticio'}),
 current:()=>true,operationId:()=> 'remito-123',isService:()=>false,now:()=>1000,readFresh:async p=>structuredClone(get(p)??null),update:async patch=>{sends++;for(const [p,v] of Object.entries(patch))put(p,v);throw Error('ACK')}});
 const client=create(),req={otKey:'123',kind:'delivery',expectedRevision:1},handle=await client.prepare(req),lines=[{rowKey:'0',productKey:'p',quantity:1}];
 await a.rejects(client.save(handle,lines),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 put(ot+'/eliminado',true);put(ot+'/notasTecnico','edición posterior');
 const before=structuredClone(tree);
 a.equal((await create().resolve({otKey:'1234'})).status,'none');
 a.deepEqual(await create().resolve(req),{status:'committed',operationId:'remito-123'});
 a.equal((await create().resolve(req)).status,'none');
 await a.rejects(client.save(handle,lines));await a.rejects(create().prepare({...req,expectedRevision:2}));
 a.equal(sends,1);a.deepEqual(tree,before);a.equal(get(stock).general,4);a.equal(get(mirror).general,4);a.equal(get(ot).materiales[0].entregada,1);
 const archived=structuredClone(get(ot));archived.fbKey='123';const v=viewer([archived]);
 const open=()=>v.window.otCustodiaVerRemito('remito-123');open();open();a.equal(v.printed.length,2);
 const stored=archived.remitosEntrega['remito-123'];
 archived.stockTransition.otKey='otro';open();a.equal(v.printed.length,2);
 archived.stockTransition.otKey='123';
 stored.stockProof=archived.stockTransition;
 archived.stockTransition={operationId:'posterior',kind:'return'};
 archived.tecnico='Otro';open();a.equal(v.printed.length,3);
 stored.items[0].cantidad=2;open();a.equal(v.printed.length,3);
 a.equal(sends,1);a.deepEqual(tree,before);
});

test('reemplazo concurrente de la misma OT exige reabrir y deja la edición intacta',()=>{
 const original=row(),v=viewer([original]),button={dataset:{deliveryReceipt:'op'}};
 v.buttons.push(button);v.window.otCustodiaRenderMateriales(original);
 const edited=row();edited.remitosEntrega.op.numero='RE-NUEVO';
 const before=structuredClone(edited);v.window.otData=[edited];
 button.onclick();a.equal(v.printed.length,0);
 v.window.otCustodiaRenderMateriales(edited);button.onclick();
 a.equal(v.printed.length,1);a.match(v.printed[0],/RE-NUEVO/);a.deepEqual(edited,before);
});

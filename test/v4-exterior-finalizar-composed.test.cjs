'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Wire=require('../js/core/purchase-exterior-direct-wire.v1');
const Snapshot=require('../js/core/purchase-source-snapshot.v1');
const Direct=require('../js/core/purchase-exterior-direct');
const Operational=require('../js/core/operational-read-model');
const Model=require('../js/core/purchase-exterior-close-plan.v1');

async function fixture(){
 const source=fs.readFileSync(require.resolve('./purchase-exterior-direct-wire.test.cjs'),'utf8');
 const box={require,module:{exports:{}},structuredClone};
 vm.runInNewContext(source.slice(0,source.indexOf('\ntest('))+'\nmodule.exports={fixture};',box);
 const f=await box.module.exports.fixture();
 const a={...structuredClone(f.list),compraConjuntaId:'L'};
 const b={...structuredClone(a),ventaFbKey:'B'};
 f.sale.listaMaterialesId='A';
 const saleB={...structuredClone(f.sale),id:'V-B',listaMaterialesId:'B'};
 Object.assign(f.list,{origen:'conjunta',sources:[{listId:'A',ventaFbKey:'S'},{listId:'B',ventaFbKey:'B'}]});
 delete f.list.ventaFbKey;
 f.inventory.general=16;
 const sim=f.args.input.snapshot,row=sim.rows[0];
 sim.rows=['A','B'].map(sourceListId=>({...row,sourceListId,sourceLine:sourceListId+':0'}));
 sim.extras=[{productKey:'P',code:'P',method:'exterior',providerKey:'pv',provider:'Proveedor',qty:1,agreed:0.3}];
 for(const [p,v]of [['sisventas/listas_materiales/A',a],['sisventas/listas_materiales/B',b],['sisventas/ventas/B',saleB]])f.values.set(p,v);
 for(const [path,value]of [...f.values]){
  if(/^sisventas\/(ventas|listas_materiales)\//.test(path))f.values.set('sv_sale_delete_relations/v1/records/'+await Snapshot.digest(path)+'/sourceHash',await Snapshot.digest(value));
  if(/^sisventas\/(listas_materiales|inventario_operativo)\//.test(path))f.values.set(path.replace('sisventas/','sisventas/compras_resumen/'),Operational.summary(path.split('/')[1],value));
 }
 f.values.set('sv_purchase_protocol/config',{schema:1,ready:true,exteriorDirectSchema:1});
 return f;
}

for(const scenario of ['finalizar','orden previa'])test('Finalizar conjunto con escritor y plan reales: '+scenario,async()=>{
 const f=await fixture(),storage=new Map(),writes=[],reads=[],listeners=new Map(),tree={};
 function put(p,v){const keys=p.split('/');let node=tree;for(const k of keys.slice(0,-1))node=node[k]??={};if(v===null)delete node[keys.at(-1)];else node[keys.at(-1)]=structuredClone(v);}
 const get=p=>p.split('/').reduce((row,key)=>row?.[key],tree)??null;
 for(const [p,v]of f.values)put(p,v);
 if(scenario==='orden previa')put('sisventas/ordenes/old',{listaMaterialesId:'B'});
 const same=structuredClone(tree.sisventas.ventas);
 const user={uid:'admin',getIdTokenResult:async()=>({claims:{svAccessVersion:1}})};
 const app={options:{databaseURL:'https://exterior-demo.invalid/'}};
 const root={currentUserUid:user.uid,currentRole:'admin',fbApp:app,fbAuth:{app,currentUser:user},fbDB:{app},PERMISOS_ROLES:{admin:{indiceRevision:3}},document:new EventTarget(),CustomEvent,
  crypto:{randomUUID:()=> '12345678-1234-1234-1234-123456789abc'},sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
 const api=Direct.create(root,{plan:Wire,snapshot:Snapshot,timeoutMs:250});
 const snap=v=>({val:()=>structuredClone(v)});
 api.install({ref:(_,p='')=>p,query:(path,field,eq)=>({path,field,eq}),orderByChild:x=>x,equalTo:x=>x,limitToFirst:x=>x,
  get:async ref=>{reads.push(ref);return snap(typeof ref==='string'?get(ref):Object.fromEntries(Object.entries(get(ref.path)||{}).filter(([,row])=>row[ref.field]===ref.eq)));},
  onValue:(p,fn)=>{listeners.set(p,fn);queueMicrotask(()=>{if(listeners.has(p))fn(snap(get(p)));});return()=>listeners.delete(p);},
  update:async(_,patch)=>{writes.push(structuredClone(patch));for(const [p,v]of Object.entries(patch))put(p,v);throw Error('acuse de escritura perdido');}});
 const orderSource=fs.readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
 const caller=vm.createContext({window:{currentRole:'admin',permisoModulo:()=>true,SVPurchaseExteriorDirect:api},
  captureReadContext:()=>({}),sameReadContext:()=>true,exteriorDraftView:()=>({draft:get('sv_purchase_exterior_drafts/L')}),
  materialListLocked:()=>false,structuredClone,PATH_LISTS:'sisventas/listas_materiales',
  captureExteriorDraft:()=>api.captureDraft({listKey:'L'}),detail:async(p,k)=>({...get(p+'/'+k),fbKey:k}),
  state:{lists:[{fbKey:'L'}]},renderBalanceCompra(){}});
 vm.runInContext(orderSource.slice(orderSource.indexOf('  async function runExteriorDirect('),orderSource.indexOf('  async function resolveExteriorPending(')),caller);
 const opened={...structuredClone(f.list),fbKey:'L'};
 const ui=fs.readFileSync(require.resolve('../js/modules/exterior-preparation.js'),'utf8');
 const forms=ui.slice(ui.indexOf('    function draftSnapshot('),ui.indexOf('    function close(force)'));
 const review={...f.args.input.snapshot,result:{orderTotal:1500,extraTotal:300}};
 const messages=[],calls=[];
 const context=vm.createContext({ctx:{joint:true,direct:true,reviewClose:snapshot=>Model.countBusinessRecords({listKey:'L',list:f.list,draft:f.draft,simulator:snapshot}),
  closeExteriorPurchase:snapshot=>caller.runExteriorDirect('closeExteriorPurchase',opened,snapshot,1),
  saveDraft:()=>assert.fail('Finalizar no debe guardar un borrador previo'),ungroup:()=>assert.fail('la interfaz no debe separar')},
  root:{svConfirm:async m=>{messages.push(m);return true;}},d:{saved:{}},cleanState:'before',dirty:true,busy:false,gatherPending:false,status:'',readOnly:false,frozen:false,
  current:()=>true,blocked:()=>false,render:()=>review,copy:structuredClone,money:String,num:Number,editState:()=>'edited',
  refreshSaveState(){},close:force=>calls.push(force),frame:{querySelector:()=>null},el:{contains:()=>false},document:{activeElement:null,body:{}}});
 vm.runInContext(forms,context);
 await context.preparationAction('separate');
 assert.equal(writes.length,0);
 const closing=context.save(true);
 if(scenario==='orden previa'){
  await closing;
  assert.match(context.status,/órdenes registradas/);assert.equal(writes.length,0);assert.deepEqual(tree.sisventas.ventas,same);return;
 }
 for(let i=0;i<150&&!listeners.size;i++)await new Promise(resolve=>setTimeout(resolve,1));
 const entry=[...listeners][0];
 assert.ok(entry,'el escritor debe esperar la proyección');assert.equal(writes.length,1);assert.deepEqual(calls,[]);
 assert.equal(get('sisventas/inventario_operativo/P/general'),21);
 assert.equal(get('sisventas/inventario_operativo/P/enCompra'),7);
 assert.equal(get('sisventas/inventario_operativo/P/stockFlowRevision'),2);
 assert.equal(get('sisventas/compras_resumen/inventario_operativo/P/general'),21);
 assert.deepEqual(Object.values(tree.sisventas.ordenes).map(o=>[o.origen,o.items[0].cantidadRecibida]).sort(),[['extra_stock',1],['venta',2],['venta',2]]);
 for(const k of ['S','B'])for(const field of ['subtotal','total','iva','pagos','comisionados'])assert.deepEqual(get('sisventas/ventas/'+k)[field],same[k][field]);
 assert.deepEqual(get('sisventas/listas_materiales/L/sources'),f.list.sources);
 for(const key of ['A','B'])assert.equal(get('sisventas/listas_materiales/'+key+'/compraConjuntaId'),'L');
 assert.match(messages[0],/Finalizar/);
 put(entry[0],null);entry[1](snap(null));await closing;
 assert.deepEqual(calls,[true]);assert.equal(opened.estado,'cerrada');assert.equal(writes.length,1);assert.equal(storage.size,0);
 assert(!reads.some(p=>typeof p==='string'&&/sv_purchase_(requests|approvals)/.test(p)));
});

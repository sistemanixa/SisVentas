'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const Guard=require('../cotizador/labor-guard'),Runtime=require('../cotizador/labor-runtime'),Life=require('../cotizador/ot-lifecycle'),Index=require('../cotizador/record-list-model'),Pages=require('../cotizador/commercial-pages-projections'),Attestation=require('../cotizador/ot-delivery-attestation');
async function fixture(revision={absent:true}){
 const row=cod=>({cod,desc:'Fiction '+cod,vendida:1,entregada:0,instalada:0,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false}),service={...row('FICSERVICE'),esManoDeObra:true},ot={id:'OT-FICTION',ventaFbKey:'sale',ventaId:'V-FICTION',estado:'en_curso',custodiaIniciada:false,custodiaRendida:false,tecnico:'Fiction technician',tecnicoFbKey:'employee',materiales:[row('FICDVR'),row('FICDISK'),service],_svListRevision:1};
 const disk={codigo:'FICDISK',general:1,reservado:0,consumido:0,enCompra:0,asignaciones:{}};if(!revision.absent)disk._svReadRevision=revision.value;
 const keys=crypto.generateKeyPairSync('ed25519'),payload={schema:2,capability:'ot-delivery-v2',activationId:'fiction-delivery',rulesSha256:'a'.repeat(64),configGeneration:'fiction-stock',artifactSha256:'b'.repeat(64),issuedAt:Date.now()-1000,canonicalOT:true,inventory:true},env={OT_DELIVERY_ENABLED:'true',OT_DELIVERY_ATTESTATION_PUBLIC_KEY:keys.publicKey.export({format:'pem',type:'spki'}),OT_DELIVERY_EXPECTED_RULES_SHA256:payload.rulesSha256,OT_DELIVERY_EXPECTED_GENERATION:payload.configGeneration,OT_DELIVERY_EXPECTED_ARTIFACT_SHA256:payload.artifactSha256,OT_DELIVERY_ACTIVATION_ID:payload.activationId};
 let data={sv_labor_config:{schema:1,ready:true,otLifecycleVersion:1,otDeliveryVersion:1},sv_operational_read_config:{schema:1,ready:true,generation:payload.configGeneration},sv_record_list_config:{schema:1,ready:true},sv_commercial_pages_config:{schema:1,ready:true,generation:'fiction-pages'},sv_deployment_attestations:{ot_delivery:{...payload,signature:crypto.sign(null,Buffer.from(Attestation.canonical(payload)),keys.privateKey).toString('base64url')}},sv_chat_roles:{u:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}}},sisventas:{ordenes_trabajo:{ot},ventas:{sale:{id:'V-FICTION',responsableUid:'u',otId:'ot',fecha:'2026-11-01',cliente:'Fiction',clienteFbKey:'client',total:100,subtotal:100,descuento:0,iva:0,conIva:false,estadoInst:'en_instalacion'}},productos:{dvr:{codigo:'FICDVR',nombre:'Fiction DVR',unidad:'Unidad'},disk:{codigo:'FICDISK',nombre:'Fiction disk',unidad:'Unidad'},service:{codigo:'FICSERVICE',nombre:'Fiction service',esManoDeObra:true}},inventario_operativo:{disk},pagos:{},comisiones:{preserved:{monto:7}},listados_resumen:{ordenes_trabajo:{_svCoverage:{schema:1,ready:true,baselineCount:1,sourceHash:'a'.repeat(64)},ot:Index.summary('ordenes_trabajo',ot)}}}};
 
 const role=revision.role||'admin',f=require('./helpers/ot-additional-products-fixture.cjs').fixture(role);
 Object.assign(ot,{origen:'reclamo',reclamoKey:'claim',materiales:[],audit:[]});
 data.sisventas.listados_resumen.ordenes_trabajo.ot=Index.summary('ordenes_trabajo',ot);
 data.sisventas.reclamos={claim:{otKey:'ot',ventaFbKey:'sale'}};
 const sale=data.sisventas.ventas.sale;
 Object.assign(sale,{reclamoKey:'claim',items:f.rows[f.salePath].items,audit:[]});
 data.sv_chat_roles.u.rol=role;
 data.sv_permisos[role]={...f.rows['sv_permisos/'+role]};
 Object.assign(data.sv_permisos[role].acciones.ot,{entregarMateriales:true,rendirMateriales:!revision.deny});
 const get=p=>Guard.child(data,p.split('/')),set=(p,v)=>{data=Guard.put(data,p.split('/'),v);},built=await Pages.prepare({sales:data.sisventas.ventas,payments:{},owner:()=> 'u',generation:'fiction-pages'});for(const[p,v]of Object.entries(built.patch))set(p,v);
 const commits=[],counts=new Map();let onRead=null;
 const fetchImpl=async(url,options)=>{const u=new URL(url),p=decodeURIComponent(u.pathname).replace(/^\//,'').replace(/\.json$/,''),method=options.method;let value;if(method==='GET'){const count=(counts.get(p)||0)+1;counts.set(p,count);onRead?.(p,count);value=get(p);if(u.searchParams.has('equalTo')){const field=JSON.parse(u.searchParams.get('orderBy')),match=JSON.parse(u.searchParams.get('equalTo'));value=Object.fromEntries(Object.entries(value||{}).filter(([,v])=>v?.[field]===match));}}else if(method==='PUT'){set(p,JSON.parse(options.body));value=null;}else if(method==='DELETE'){set(p,null);value=null;}else if(method==='PATCH'){const patch=JSON.parse(options.body);commits.push(patch);for(const[p,v]of Object.entries(patch))set(p,v);value=null;}else throw Error('Unexpected fixture method');return{ok:true,status:200,json:async()=>structuredClone(value),body:{cancel:async()=>{}}};};
 const db={ref:p=>({toString:()=>'https://fixture.invalid/'+p,get:async()=>({val:()=>get(p)})})},runtime=Runtime.createLaborRuntime({db,databaseURL:'https://fixture.invalid',accessToken:async()=>'FICTION',enabled:true,fetchImpl,operationalSummaries:true,commercialPages:true,dashboardBudgets:false,dashboardActivity:false,dashboardPolicyRenewal:false,clientAccounts:false,clientHistory:false,deliveryEnvironment:env}),api=Life.createOTLifecycle({db:runtime.db,store:runtime.store,guard:runtime.guard,enabled:true,commercialPages:true}),body={id:'fiction-legacy-revision-delivery',otKey:'ot',kind:'delivery',expectedOTHash:Guard.digest(ot),changes:{entregas:[{index:0,cantidad:1},{index:1,cantidad:1}]},action:'Fiction delivery'};
 
 const op='sisventas/ordenes_trabajo/ot',sp='sisventas/ventas/sale',v=f.body.value;
 for(const [p,val] of Object.entries(f.rows))if(p.startsWith('sv_labor_indexes/'))set(p,val);
 const lines=[['dvr','FICDVR',1,60892.79],['disk','FICDISK',20,1608.33]],value={};
 value[op+'/materiales']=lines.map(([productoKey,cod,qty,punit])=>({...v[f.otPath+'/materiales'][0],productoKey,cod,qty,vendida:qty,cantidad:qty,punit,sub:Math.round(qty*punit*100)/100,ventaDestinoFbKey:'sale',ventaDestinoId:sale.id}));
 value[sp+'/items']=sale.items.concat(value[op+'/materiales'].map(m=>({...v[f.salePath+'/items'][1],cod:m.cod,qty:m.qty,punit:m.punit,sub:m.sub,origenOTKey:'ot'})));
 value[sp+'/audit']=v[f.salePath+'/audit'];value[op+'/audit']=v[f.otPath+'/audit'];
 Object.assign(value,{[sp+'/subtotal']:93159.39,[sp+'/total']:93159.39,[sp+'/descuento']:0,[sp+'/iva']:0});
 const cmd={kind:'atomic',id:'test_installed_12345',path:'',purpose:'ot-additional-installed',expectedHashes:{[op]:Guard.digest(ot),[sp]:Guard.digest(sale)},value};
 const gateway=require('../cotizador/labor-write-gateway').createLaborWriteGateway({store:runtime.store,guard:runtime.guard,db,enabled:true,installationEnabled:true,installationPages:true});
 return{get,set,commits,api,body,cmd,gateway,op,sp,identity:{uid:'u',claims:{uid:'u'}},runtime,onRead:fn=>{onRead=fn;}};
}
for(const role of ['admin','administrativo'])test(role+' reclamo una confirmación entrega e instalación',async()=>{
 const f=await fixture({role,absent:true});
 const result=await f.gateway.write(f.identity,f.cmd);
 assert.equal(result.committed,true);assert.equal(f.commits.length,1);
 const ot=f.get(f.op);
 assert.deepEqual(ot.materiales.map(m=>[m.entregada,m.instalada]),[[1,1],[20,20]]);
 assert.equal(Object.keys(ot.remitosEntrega).length,1);
 assert.equal(f.get(f.sp).total,93159.39);
 assert.equal(f.get('sisventas/inventario_operativo/disk').consumido,20);
 assert.equal(f.get('sisventas/inventario_operativo/dvr').consumido,1);
 assert.equal((await f.gateway.resolve(f.identity,{id:f.cmd.id,digest:Guard.digest(f.cmd)})).status,'confirmed');
 assert.equal(f.commits.length,1);
});
test('sin permiso de instalación no se modifica la venta ni el stock',async()=>{
 const f=await fixture({deny:true,absent:true});await assert.rejects(f.gateway.write(f.identity,f.cmd),/autorizada/);assert.equal(f.commits.length,0);
});

(function(root,factory){'use strict';const api=typeof module==='object'&&module.exports?factory(require('./session'),require('../ot-firebase-read.v1'),require('../purchase-action-policy.v1'),require('../purchase-canonical-projections.v1'),require('./exterior-preparation-models'),require('../purchase-exterior-prepare-inputs.v1'),require('../purchase-exterior-order-coverage.v1'),require('../purchase-exterior-cancel-projection.v1')):factory(root.SVV4Session,root.SVOTFirebaseRead,root.SVPurchaseActionPolicy,root.SVPurchaseCanonicalProjections,root.SVExteriorPreparationModelsV4,root.SVPurchaseExteriorPrepareInputs,root.SVPurchaseExteriorOrderCoverage,root.SVPurchaseExteriorCancelProjection.create(root.SVPurchasePreparationCancelClean.create(root.SVPurchaseCanonicalProjections.financial),root.SVPurchaseCanonicalProjections.projection,root.SVPurchaseCanonicalProjections.financial));if(typeof module==='object'&&module.exports)module.exports=api;else root.SVExteriorPreparationHostV4=api;})(globalThis,function(Session,Read,Policy,Canonical,Models,Inputs,Coverage,Projection){
 'use strict';const hosts=new WeakMap(),key=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,114}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
 const fail=(code='SV_EXTERIOR_NOT_READY')=>Object.assign(Error('Exterior requiere verificar el corte y la escritura condicional. No se enviaron cambios.'),{code});
 function bind(root){if(hosts.has(root))return hosts.get(root);const session=Session.bind(root);let busy=false,disposed=false;
  async function run(kind,fn){if(busy||disposed)throw fail();busy=true;try{const baseActor=session.capture(),config=root.SVExteriorCancelConfig,db=root.fbDB,app=root.fbApp,user=root.fbAuth?.currentUser,actor=Object.freeze({...baseActor,user});
   const valid=()=>!disposed&&root.fbDB===db&&root.fbApp===app&&root.fbAuth?.currentUser===user&&root.SVExteriorCancelConfig===config&&session.current(baseActor)&&!baseActor.viewing&&Policy.allowed({role:actor.role,permissions:root.PERMISOS_ROLES,kind})===true;
   const check=()=>{if(!valid())throw fail('SV_EXTERIOR_SESSION');};check();if(!key(config?.cutId)||config.databaseURL!==app?.options?.databaseURL)throw fail();
   const reader=Read.createExterior({databaseURL:config.databaseURL,capture:()=>actor,current:valid,fetch:root.fetch.bind(root)});await reader.refreshAccess();check();
   const read=async path=>{check();const value=await reader.readFresh(path);check();return value;};
   async function cut(){const value=await read('sisventas/config/stockFlow');if(value?.schema!==1||value.ready!==true||value.cutId!==config.cutId)throw fail('SV_EXTERIOR_CUT');return Canonical.financial.sourceDigest(value);}
   const beforeCut=await cut(),result=await fn({actor,check,read});check();if(await cut()!==beforeCut)throw fail('SV_EXTERIOR_CUT');check();return Object.freeze(result);
  }finally{busy=false;}}
  async function reviewPreparation({saleKey,operationId,at}={}){if(!key(saleKey)||!key(operationId)||!Number.isSafeInteger(at)||at<1)throw fail();return run('prepare-sale',async({actor,check,read})=>{
   const sale=await read('sisventas/ventas/'+saleKey);if(!sale||sale.listaMaterialesId||sale.compraEstado||sale.eliminado||sale.anulada||sale.anulado||['anulada','anulado','cancelada','cancelado'].includes(String(sale.estado||'').toLowerCase()))throw fail('SV_EXTERIOR_SOURCE');
   const graph=Canonical.graph,config=await read(graph.CONFIG),coverage=await read(graph.ROOT+'/coverage');graph.validateConfig(config,coverage);
   const listKey='venta_'+saleKey;if(await read('sisventas/listas_materiales/'+listKey)!==null)throw fail('SV_EXTERIOR_SOURCE');
   const conditions=[{path:'sisventas/ventas/'+saleKey,expectedHash:Canonical.financial.sourceDigest(sale)},{path:'sisventas/listas_materiales/'+listKey,expectedHash:Canonical.financial.sourceDigest(null)}];
   for(const [field,value]of [['ventaFbKey',saleKey],...Array.from(new Set([sale.id,sale.numero].filter(v=>v!=null&&v!==''))).map(value=>['ventaId',value])]){if(typeof value!=='string')throw fail();const query={path:'sisventas/listas_materiales',orderByChild:field,equalTo:value,limitToFirst:1};if(await read(query)!==null)throw fail('SV_EXTERIOR_SOURCE');conditions.push({...query,expectedHash:Canonical.financial.sourceDigest(null)});}
   // Literal context policy of the existing canonical preparation assembler. This is
   // a plan identifier, not a reserved unique sequence or permission to commit.
   const context={numero:'LM-'+String(at).slice(-7).padStart(7,'0'),fecha:new Date(at).toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'}),ts:at,usuario:actor.uid};
   const input=await Inputs.create({material:Models.material,catalog:Models.catalog,readFresh:read,current:()=>{check();return true;},authorize:async()=>check(),readContext:async()=>context})({saleKey,sale,actor});check();
   const plan=Models.preparation.plan({saleKey,sale,listKey,...input});
   const afterCoverage=await read(graph.ROOT+'/coverage'),afterConfig=await read(graph.CONFIG);graph.validateConfig(afterConfig,afterCoverage);
   if(Canonical.financial.sourceDigest(afterCoverage)!==Canonical.financial.sourceDigest(coverage)||Canonical.financial.sourceDigest(afterConfig)!==Canonical.financial.sourceDigest(config))throw fail('SV_EXTERIOR_SOURCE');
   conditions.push({path:graph.CONFIG,expectedHash:Canonical.financial.sourceDigest(config)},{path:graph.ROOT+'/coverage',expectedHash:Canonical.financial.sourceDigest(coverage)});
   return{plan,conditions,operationId,readyToCommit:false,physicalDelta:0,missing:['atomic-preparation-projections','product-provider-preconditions','conditional-query-revalidation','confirmed-readback']};
  });}
  async function reviewCancellation({listKey,operationId,at}={}){if(typeof listKey!=='string'||!/^[-A-Za-z0-9_]{1,160}$/.test(listKey)||!key(operationId)||!Number.isSafeInteger(at)||at<1)throw fail();return run('cancel-preparation',async({actor,read,check})=>{
   const originals={},summaries={},expectedHashes={};async function load(id){if(typeof id!=='string'||!/^[-A-Za-z0-9_]{1,160}$/.test(id))throw fail();const value=await read('sisventas/listas_materiales/'+id);if(!value)throw fail();originals[id]=value;summaries[id]=await read('sisventas/compras_resumen/listas_materiales/'+id);expectedHashes[id]=Canonical.financial.sourceDigest(value);return value;}
   const list=await load(listKey);if(list.origen==='conjunta'){if(!Array.isArray(list.sources)||list.sources.length<2||list.sources.length>20)throw fail();const seen=new Set();
    for(const child of list.sources){
     if(!child||seen.has(child.listId))throw fail();
     seen.add(child.listId);
     if(child.listId===listKey){
      if(!list.ventaFbKey||list.ventaFbKey!==child.ventaFbKey)throw fail();
      continue;
     }
     await load(child.listId);
    }}
   const listKeys=Object.keys(originals),verifier=Coverage.create({readFresh:read,query:read,capture:()=>actor,current:()=>{check();return true;},digest:Canonical.financial.sourceDigest,validateConfig:Canonical.graph.validateConfig,validateCoverage:Canonical.graph.validateCoverage}),coverage=await verifier.collect({listKeys});check();
   return Projection.build({listKey,operationId,at,actor:actor.uid,originals,summaries,expectedHashes,coverage,verifyCoverage:verifier.verifyCoverage});
  });}
  function blocked(){throw fail('SV_EXTERIOR_CONDITIONAL_REQUIRED');}
  function dispose(){disposed=true;hosts.delete(root);}
  const api=Object.freeze({reviewPreparation,reviewCancellation,prepare:blocked,cancel:blocked,dispose,status:()=>({mode:'review-only',busy,disposed,readyToCommit:false})});hosts.set(root,api);return api;
 }
 return Object.freeze({bind});
});

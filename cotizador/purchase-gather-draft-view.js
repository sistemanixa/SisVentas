(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseGatherDraftView=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
 const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,120}$/.test(v),copy=v=>JSON.parse(JSON.stringify(v));
 const fail=()=>Object.assign(Error('La preparación o su borrador cambió. Volvé a abrirla antes de guardar.'),{code:'SV_PURCHASE_GATHER_DRAFT_REVIEW'});
 function view({list,draft=null}){
  if(!plain(list)||!Number.isSafeInteger(list._svReadRevision)||list._svReadRevision<0)throw fail();
  if(draft!==null&&(!plain(draft)||draft.schema!==1||draft.flow!=='exterior-direct'||draft.status!=='draft'||!Number.isSafeInteger(draft.revision)||!Number.isSafeInteger(draft.sourceReadRevision)||draft.sourceReadRevision>list._svReadRevision))throw fail();
  const baseRevision=draft?.sourceReadRevision??0,all=list.gatherAdditions??[];
  if(!Array.isArray(all)||all.length>20)throw fail();const ops=new Set(),revisions=new Set();
  for(const change of all){if(!plain(change)||Object.keys(change).sort().join(',')!=='baseDraftRevision,operationId,revision,simulator'||!key(change.operationId)||ops.has(change.operationId)||!Number.isSafeInteger(change.revision)||change.revision<1||change.revision>list._svReadRevision||revisions.has(change.revision)||!Number.isSafeInteger(change.baseDraftRevision)||change.baseDraftRevision<0||!plain(change.simulator))throw fail();ops.add(change.operationId);revisions.add(change.revision);}
  const pending=all.filter(x=>x.revision>baseRevision).sort((a,b)=>a.revision-b.revision);
  let simulator=copy(draft?.simulator??list.simuladorParaguay??{version:6,parameters:{},rows:[],extras:[],complete:false});
  if(pending.length){const last=pending.at(-1);if(draft&&last.baseDraftRevision!==draft.revision)throw fail();const importHistory=simulator.importHistory,parameters=copy(simulator.parameters||{});simulator=copy(last.simulator);simulator.parameters={...parameters,...(simulator.parameters||{})};if(importHistory!==undefined)simulator.importHistory=copy(importHistory);simulator.complete=false;delete simulator.result;
   // A stock transfer keeps the recorded transport choice. New sources invalidate it.
   const prior=draft?.simulator;
   if(!prior||!['onsite','remote'].includes(simulator.chosen)||simulator.chosen!==prior.chosen||simulator.previewChoice!==prior.previewChoice){
    delete simulator.chosen;delete simulator.previewChoice;
   }
  }
  const ids=new Set();for(const row of [...simulator.rows||[],...simulator.extras||[]]){if(!plain(row)||typeof row.key!=='string'||ids.has(row.key))throw fail();ids.add(row.key);}
  const self=list.sources?.some(s=>s.listId===list.fbKey),materials=copy(list.items||[]).map(row=>self&&!row.sourceListId?{...row,sourceListId:list.fbKey}:row).concat(copy(list.gatherMaterialItems||[]));
  return{simulator,materials,expectedSourceRevision:list._svReadRevision,expectedDraftRevision:draft?.revision??0,hasAdditions:pending.length>0,message:pending.length?'Orígenes agregados. Revisá y guardá la preparación antes de confirmar.':null};
 }
 return Object.freeze({view});
});

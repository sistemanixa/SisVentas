'use strict';
const Mode=require('./commercial-models/client-account-mode.v1');
const P=require('./client-account-projection'),M=require('./commercial-pages-model'),Directory=require('./client-account-directory'),Ledger=require('./client-account-ledger');
const {isDeepStrictEqual}=require('node:util');
const same=(a,b)=>isDeepStrictEqual(a??null,b??null),fail=message=>Object.assign(Error(message),{code:'SV_CLIENT_ACCOUNTS_INCOMPLETE'}),copy=value=>value==null?null:structuredClone(value);
function overlayEntries(path,value,entries){value=copy(value);for(const[p,v]of entries){if(p===path)value=copy(v);else if(p.startsWith(path+'/')){const parts=p.slice(path.length+1).split('/');let node=value||(value={});for(const k of parts.slice(0,-1))node=node[k]||(node[k]={});if(v===null)delete node[parts.at(-1)];else node[parts.at(-1)]=copy(v);}else if(path.startsWith(p+'/')){value=copy(v);for(const k of path.slice(p.length+1).split('/'))value=value?.[k]??null;}}return value;}
const overlay=(path,value,patch)=>overlayEntries(path,value,Object.entries(patch));
function compiledOverlay(patch){
 const entries=Object.entries(patch),exact=new Map(),descendants=new Map();
 entries.forEach(([path],index)=>{exact.set(path,index);const parts=path.split('/');for(let n=1;n<=parts.length;n++){const prefix=parts.slice(0,n).join('/');if(!descendants.has(prefix))descendants.set(prefix,[]);descendants.get(prefix).push(index);}});
 return(path,value)=>{const indexes=new Set(descendants.get(path)||[]),parts=path.split('/');for(let n=1;n<parts.length;n++){const index=exact.get(parts.slice(0,n).join('/'));if(index!==undefined)indexes.add(index);}return overlayEntries(path,value,[...indexes].sort((a,b)=>a-b).map(index=>entries[index]));};
}
async function rebuildLedgers({patch,raw}){
 // Only ledger destinations are appended below; sources and memberships are
 // fixed during this pass, so index their intersections once, in patch order.
 const project=compiledOverlay(patch);
 for(const[path,account]of Object.entries(patch).filter(([path])=>new RegExp('^'+P.ROOT+'/records/[^/]+/[a-f0-9]{64}$').test(path))){const[,scope,id]=path.slice(P.ROOT.length+1).split('/'),ledgerPath=P.ROOT+'/ledgers/'+scope+'/'+id;if(!account){patch[ledgerPath]=null;continue;}const inputs={account,sales:[],payments:[]};for(const kind of ['sales','payments']){const memberPath=P.ROOT+'/members/'+scope+'/'+id+'/'+kind,members=project(memberPath,await raw(memberPath))||{};
   // Preserve membership order and drain all started reads before leaving the guard.
   const rows=Object.values(members);
   for(let offset=0;offset<rows.length;offset+=4){
    const batch=await Promise.allSettled(rows.slice(offset,offset+4).map(async member=>{
     const sourcePath=P.ROOT+'/sources/'+kind+'/'+member.key;
     const source=project(sourcePath,await raw(sourcePath));
     if(!source||source.accountId!==id||!M.scopes(source.ownerUid).includes(scope))throw fail('El extracto tiene un miembro fuera de su ámbito.');
     return source;
    }));
    for(const result of batch){
     if(result.status==='rejected')throw result.reason;
     inputs[kind].push(result.value);
    }
   }
  }const ledger=Ledger.build(inputs),{movements,...meta}=ledger;meta.days={};for(const row of movements){const day=row.date||'0000-00-00';if(!meta.days[day])meta.days[day]={openingCents:row.openingCents,closingCents:row.balanceCents,count:0};meta.days[day].closingCents=row.balanceCents;meta.days[day].count++;}patch[ledgerPath]={meta,rows:Object.fromEntries(movements.map(row=>[row.sort,row]))};}
}
// Called inside the same financial fence, after commercial summary generation.
// Disabled candidates do not read customer roots or alter an original record.
// A receipt may update cost without changing the account. RTDB omits nulls
// and empty collections. Compare the entire contribution after resolving identity.
function unchangedSale(change){
 if(change.kind!=='sales'||!change.before||!change.after)return false;
 const {normalizeRtdb}=require('./payment-membership-index');
 return require('node:util').isDeepStrictEqual(normalizeRtdb(change.before),normalizeRtdb(change.after));
}
async function augment({patch,raw,get,receipt=false}){
 const relevant=Object.keys(patch).some(p=>p.startsWith(M.ROOT+'/records/')||/^sisventas\/(ventas|pagos|clientes|clientes_unificados|clientes_unificados_indice)(\/|$)/.test(p));if(!relevant)return;
 const {pool}=require('./payment-snapshot');
 const [config,beforeCoverage]=await pool(['sv_client_accounts_config',P.ROOT+'/coverage/all'],raw);let mode;try{mode=Mode.classify(config,{installed:beforeCoverage!=null});}catch(_){throw fail('La configuración de cuentas requiere revisión.');}if(mode.state==='legacy')return;if(mode.state==='paused')throw fail('El guardado de cuentas está temporalmente en actualización.');if(beforeCoverage?.ready!==true||beforeCoverage.schema!==1||beforeCoverage.generation!==config.generation)throw fail('Falta la cobertura completa de cuentas.');const [commercialConfig,commercialBefore]=await pool(['sv_commercial_pages_config',M.ROOT+'/coverage'],raw);if(commercialConfig?.ready!==true||commercialConfig.schema!==1||commercialConfig.nativeCollectionsReady!==true||commercialConfig.nativeCollectionsSchema!==1||commercialBefore?.ready!==true||commercialBefore.schema!==1||commercialBefore.generation!==commercialConfig.generation||commercialBefore.nativeCollectionsSchema!==1||commercialBefore.sales!==beforeCoverage.salesRecords||commercialBefore.payments!==beforeCoverage.paymentRecords)throw fail('Falta una cobertura comercial coherente con las cuentas.');
 const staged={...patch},changedDirectory=await Directory.update({patch:staged,raw,get}),affected={sales:new Set(),payments:new Set()},seenDependencies=new Set();
 for(const path of Object.keys(staged)){const parts=path.slice(M.ROOT.length+1).split('/');if(path.startsWith(M.ROOT+'/records/')&&['sales','payments'].includes(parts[1])&&M.key(parts[2]))affected[parts[1]].add(parts[2]);}
 const queue=[...changedDirectory,...[...affected.sales].map(id=>P.ROOT+'/sources/sales/'+id)];for(const path of queue){if(seenDependencies.has(path))continue;seenDependencies.add(path);const dependents=await raw(P.ROOT+'/dependents/'+P.hash(path))||{};for(const kind of ['sales','payments'])for(const[id,present]of Object.entries(dependents[kind]||{})){if(present!==true||!M.key(id))throw fail('La dependencia de una cuenta requiere revisión.');affected[kind].add(id);if(kind==='sales')queue.push(P.ROOT+'/sources/sales/'+id);}}
 const changes=[],commercialChanges=[],afterSales=new Map(),read=async path=>overlay(path,await raw(path),staged);function synchronize(kind,id,row,{identity,rowLabel}){if(identity.status!=='linked'||!identity.recordKey)return row;const after={...row,client:rowLabel,...(kind==='sales'?{clientKey:identity.sourceKey}:{})};if(!same(row,after))commercialChanges.push({kind,key:id,before:row,after});return after;}
 for(const id of affected.sales){const before=await raw(P.ROOT+'/sources/sales/'+id),originalBefore=await raw('sisventas/ventas/'+id);if(originalBefore&&!before)throw fail('Falta una venta en la cobertura de cuentas.');const source=await get('sisventas/ventas/'+id),commercial=overlay(M.ROOT+'/records/sales/'+id,await raw(M.ROOT+'/records/sales/'+id),staged);let after=null;if(source){if(!commercial||commercial.key!==id)throw fail('Falta la venta en su listado completo.');const resolution=await Directory.resolve(source,{read,previous:before?.identity,preserveUnresolved:before?.identityStamp===Directory.stamp(source)});after=P.saleSummaryContribution(id,synchronize('sales',id,commercial,resolution),resolution.identity,commercial.ownerUid||'',source);const Own=require('./commercial-ownership'),budgetKey=!Object.hasOwn(source,'responsableUid')?Own.linkedBudgetKey(source.presupuestoFbKey):null,budget=budgetKey?await get('sisventas/presupuestos/'+budgetKey):null;after.ownerEvidence=require('./client-account-owner-evidence').fromSaleAndBudgets(source,budgetKey&&budget?{[budgetKey]:budget}:{});Object.assign(after,{identityStamp:Directory.stamp(source),dependencies:resolution.dependencies});Object.assign(after.public,{addressKey:resolution.address.key,addressStatus:resolution.address.status});}afterSales.set(id,after);changes.push({kind:'sales',key:id,before,after});}
 for(const id of affected.payments){const before=await raw(P.ROOT+'/sources/payments/'+id),originalBefore=await raw('sisventas/pagos/'+id);if(originalBefore&&!before)throw fail('Falta un cobro en la cobertura de cuentas.');const source=await get('sisventas/pagos/'+id),commercial=overlay(M.ROOT+'/records/payments/'+id,await raw(M.ROOT+'/records/payments/'+id),staged);let after=null;if(source){if(!commercial||commercial.key!==id||commercial.nativeSchema!==1)throw fail('Falta el cobro nativo en su listado completo.');const parent=commercial.saleKey?(afterSales.has(commercial.saleKey)?afterSales.get(commercial.saleKey):await raw(P.ROOT+'/sources/sales/'+commercial.saleKey)):null;if(commercial.saleKey&&!parent)throw fail('Falta la venta del cobro en las cuentas.');const resolution=parent?{identity:parent.identity,rowLabel:parent.public.client,address:{key:parent.public.addressKey,status:parent.public.addressStatus},dependencies:[...(parent.dependencies||[]),P.ROOT+'/sources/sales/'+commercial.saleKey]}:await Directory.resolve(source,{read,previous:before?.identity,preserveUnresolved:before?.identityStamp===Directory.stamp(source)});after=P.paymentSummaryContribution(id,synchronize('payments',id,commercial,resolution),resolution.identity,parent?.ownerUid||'');Object.assign(after,{identityStamp:Directory.stamp(source),dependencies:[...new Set(resolution.dependencies)].sort()});Object.assign(after.public,{addressKey:resolution.address.key,addressStatus:resolution.address.status});}changes.push({kind:'payments',key:id,before,after});}
 if(commercialChanges.length){const coverage=overlay(M.ROOT+'/coverage',commercialBefore,staged);if(coverage.generation!==commercialBefore.generation||![commercialBefore.revision,commercialBefore.revision+1].includes(coverage.revision))throw fail('La revisión comercial cambió.');const revision=coverage.revision===commercialBefore.revision?coverage.revision+1:coverage.revision;Object.assign(staged,await M.delta(commercialChanges,{read,generation:coverage.generation,revision,nativeCollections:true}));staged[M.ROOT+'/coverage']={...coverage,revision};}
 const actual=changes.filter(change=>!same(change.before,change.after)&&!(receipt&&unchangedSale(change)));if(actual.length){const delta=await P.delta(actual,{read:raw,generation:config.generation,revision:beforeCoverage.revision+1});Object.assign(staged,delta);await rebuildLedgers({patch:staged,raw});}
 Object.assign(patch,staged);
}
async function prepare(input){const built=await P.build(input);await rebuildLedgers({patch:built.patch,raw:async()=>null});return built;}
module.exports={augment,prepare,rebuildLedgers,overlay,compiledOverlay};

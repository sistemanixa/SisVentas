const fs=require('fs'),path=require('path'),a=require('assert/strict');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const src=read('scripts/build-purchase-commercial-raw-candidate.cjs');
const list=JSON.parse(src.match(/const modules=(\[.*?\]);/)[1].replaceAll("'",'"'));
const index=read('cotizador/index.js');
const block=index.slice(index.indexOf('const purchaseCommercialEventsEnabled='),index.indexOf('\n',index.indexOf('const purchaseCommercialApprovalEvent=')));
const files=new Set();
function walk(s,dir=''){
 for(const m of s.matchAll(/require\(['"](\.\.?\/[^'"]+)['"]\)/g)){
 let p=path.posix.join(dir,m[1]);if(!p.endsWith('.js')&&!p.endsWith('.json'))p+='.js';
 if(files.has(p))continue;files.add(p);walk(read('cotizador/'+p),path.posix.dirname(p));
 }}
a(block.includes('purchase-receipt-projection-recovery-v4'));walk(block);a(files.has('purchase-gather-runtime.js'));a.equal(new Set(list).size,list.length);
const missing=[...files].filter(p=>/(^|\/)purchase-/.test(p)&&!list.includes(p));
console.log('dependencies',files.size,'missing',missing);
a.deepEqual(missing,[]);
const {test}=require('node:test');
const vm=require('node:vm'),{createRequire}=require('node:module');
const at=createRequire(path.resolve(__dirname,'../cotizador/index.js'));
for(const [commerce,recovery] of [[false,false],[false,true],[true,false],[true,true]]){
 test('Commercial server bootstrap with commerce='+commerce+' recovery='+recovery,()=>{
  const env={PURCHASE_COMMERCIAL_WRITES_ENABLED:String(commerce),PURCHASE_RECEIPT_RECOVERY_V4:String(recovery)};
  const loaded=new Set();
  const noIO=()=>a.fail('startup must not read or persist business data');
  const state=vm.runInNewContext(block+'\n({purchaseGatherService,purchaseCommercialIssuer,purchaseCommercialProjector,purchaseCommercialApprovalEvent,purchaseCommercialProjectionEvent})',{
   require(id){loaded.add(id);return at(id);},process:{env},businessAuth:{},DATABASE_URL:'https://fixture.invalid',
   laborScopedEnabled:false,purchaseProjectionEventsEnabled:false,laborRuntime:{store:{read:noIO,commit:noIO},guard:{run:noIO}}
  });
  a.equal(state.purchaseGatherService.enabled,false);
  a.equal(!!state.purchaseCommercialIssuer,commerce);
  a.equal(!!state.purchaseCommercialProjector,commerce);
  a.equal(loaded.has('./purchase-receipt-projection-recovery-v4'),commerce&&recovery);
  a.equal(typeof state.purchaseCommercialProjector?.recover,commerce&&recovery?'function':'undefined');
  a.equal(typeof state.purchaseCommercialApprovalEvent.handle,'function');
  a.equal(typeof state.purchaseCommercialProjectionEvent.handle,'function');
 });
}

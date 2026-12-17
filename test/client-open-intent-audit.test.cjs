'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const delay=()=>new Promise(resolve=>setTimeout(resolve,300));
function budgetFixture(){const filename=require.resolve('./client-history-bootstrap.test.cjs'),text=fs.readFileSync(filename,'utf8'),begin=text.indexOf('function fixture()'),end=text.indexOf('\ntest(',begin),context={module:{exports:{}},assert,vm,EventTarget,Event,source:fs.readFileSync('js/modules/client-history-bootstrap.v1.js','utf8')};vm.runInNewContext('module.exports='+text.slice(begin,end),context);return context.module.exports();}
for(const order of ['B-first','A-first'])test('H7 budget opening preserves last selected original with '+order,async()=>{const {root,calls}=budgetFixture(),release={};root.SVCommercialOwnership.request=(_,path)=>new Promise(resolve=>{release[path.split('/').at(-1)]=()=>resolve({record:{id:'PP-'+path.split('/').at(-1),total:10}});});const first=root.options.navigateOriginal('presupuestos','A',{clientId:'c'}),second=root.options.navigateOriginal('presupuestos','B',{clientId:'c'});await delay();release[order==='B-first'?'B':'A']();await new Promise(setImmediate);release[order==='B-first'?'A':'B']();await Promise.all([first,second]);assert.equal(root.pptoActualId,'B',JSON.stringify(calls));});
test('H7 budget opening rejects changed Auth during a 300ms original wait',async()=>{const {root,calls}=budgetFixture();let release;root.SVCommercialOwnership.request=()=>new Promise(resolve=>{release=resolve;});const pending=root.options.navigateOriginal('presupuestos','A',{clientId:'c'});await delay();root.fbAuth.currentUser={uid:'u'};release({record:{id:'PP-A'}});await pending;assert.equal(calls.length,0);assert.equal(root.pptoData.length,1);});
for(const action of ['reset','dispose'])test('H7 budget opening cancels pending original on '+action,async()=>{const {root,calls}=budgetFixture();let release;root.SVCommercialOwnership.request=()=>new Promise(resolve=>{release=resolve;});const pending=root.options.navigateOriginal('presupuestos','A',{clientId:'c'});await delay();if(action==='reset')root.options.onReset();else root.SVClientHistoryBootstrap.install().dispose();release({record:{id:'PP-A'}});await pending;assert.ok(!calls.some(call=>Array.isArray(call)&&call[0]==='budget'));assert.equal(root.pptoData.length,1);});
test('normal navigation reset preserves return origin and reinserts exact original after loader clear',async()=>{const {root,calls}=budgetFixture();root.svNavegarDirecto=(page,open)=>{root.location.hash='#/'+page;root.options.onReset();root.pptoData=[];return open();};await root.options.navigateOriginal('presupuestos','B',{clientId:'c',address:'address',tab:'presupuestos'});assert.equal(root.pptoActualId,'B');assert.equal(root.pptoData[0].fbKey,'B');root.volverListaPpto();assert.deepEqual(Array.from(calls.at(-1)),['history','c']);});
test('Account ledger marks previous detail inert and discards old account response',async()=>{
 const source=fs.readFileSync('js/modules/client-account-host.v1.js','utf8'),extract=name=>{
  const marker=(source.includes('async function '+name+'(')?'async function ':'function ')+name+'(',at=source.indexOf(marker);
  assert.ok(at>=0,'Real helper missing: '+name);
  const tail=source.slice(at),next=/\n (?:async )?function /.exec(tail);return tail.slice(0,next?next.index:undefined);
 },nodes=new Map(),releases={},seen=[],requests=[],el=id=>{
  if(!nodes.has(id))nodes.set(id,{style:{},attributes:{},setAttribute(name,value){this.attributes[name]=value;},removeAttribute(name){delete this.attributes[name];},hasAttribute(name){return Object.hasOwn(this.attributes,name);},replaceChildren(){},querySelectorAll:()=>[],querySelector:()=>el('card'),closest:()=>el('card'),before(){},insertBefore(){},appendChild(){}});
  return nodes.get(id);
 };
 let stopped=0;const errors=[],auth={getIdToken:async()=> 'fixture-token'};
 const context={
  root:{_ccClienteKeyActual:'',SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://statement.fixture.invalid'},notify(message){errors.push(message);},fetch(url,options){
   const target=new URL(url);assert.equal(target.origin,'https://statement.fixture.invalid');assert.equal(target.pathname,'/cuentas/extracto');assert.equal(options.headers.Authorization,'Bearer fixture-token');assert.equal(options.cache,'no-store');
   const id=target.searchParams.get('accountId');requests.push(id);
   return new Promise(resolve=>{releases[id]=()=>resolve({ok:true,status:200,json:async()=>({ok:true,rows:[],revision:1,limit:50,totalMovements:0,openingCents:0,closingCents:100})});});
  }},
  availabilityStatus:'checking',availabilityStop:null,availabilitySequence:0,availabilityRevision:'',suspended:null,
  Availability:require('../js/core/purchase-projection-availability.v1'),
  target:()=>true,allowed:()=>true,withdrawProjection(status){assert.equal(status,'checking');},
  URLSearchParams,AbortSignal,doc:{hidden:false},capture:()=>({uid:auth.uid,db:context.root.fbDB,permissionRevision:1,role:'administrativo',auth}),clientStop:()=>stopped++,clientWatch:{id:'previous'},epoch:1,detailSequence:0,detail:null,preparedSales:null,selectedClient:null,active:()=>true,el,
  reader:{ledger(){assert.fail('The administrative extract must use its protected endpoint');},account:async id=>({account:{id,identity:{label:id},totalCents:100,paidCents:0,balanceCents:100,revision:1}})},
  range:()=>({}),setAccount:account=>seen.push(account.id),text(){},money:String,pager(){},esc:String,movement:row=>row,receiptButtons:()=>''
 };
 vm.createContext(context);
 const metadata=require('./helpers/client-account-mode-metadata.cjs');
 const config={schema:1,generation:'g',ready:true,writerMode:'coordinated-v1'};
 auth.uid='u';
 Object.assign(context.root,{currentUserUid:auth.uid,currentRole:'administrativo',fbAuth:{currentUser:auth},fbDB:{},
  PERMISOS_ROLES:{administrativo:{indiceRevision:1}},document:context.doc,fbRef:(_,path)=>path,
  fbOnValue(path,notify){notify({val:()=>metadata.value(path,config)});return()=>{};}});
 vm.runInContext('let paymentPoint=null;\n'+extract('restorePaymentRow').split(' const returnFromPayment=')[0]+'\n'+extract('sameWriteActor')+'\n'+extract('projectionAvailable')+'\n'+extract('status')+'\n'+extract('stopClient')+'\n'+extract('watchClient')+'\n'+extract('readStatement')+'\n'+extract('loadDetail')+'\n'+extract('openDetail'),context);
 const first=context.openDetail('A');
 assert.equal(stopped,1,'Opening a new account must cancel its previous client listener');
 assert.ok(Object.hasOwn(el('cc-detail').attributes,'inert'));
 const second=context.openDetail('B');await delay();
 assert.deepEqual(requests,['A','B']);releases.B();await second;releases.A();await first;
 assert.deepEqual(seen,['B']);assert.equal(context.detail.id,'B');
 assert.equal(Object.hasOwn(el('cc-detail').attributes,'inert'),false);assert.deepEqual(errors,[]);
 assert.equal(el('cc-movimientos').style.visibility,'');assert.equal(el('cc-native-ledger-pages-status').textContent,'Página 1');
});

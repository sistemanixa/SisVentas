'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {trial}=require('./helpers/joint-etag.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const oc=require('./helpers/v4-oc-demo-authority.cjs'),ot=require('./helpers/ot-history-exact.cjs');
const {open}=require('./helpers/ot-history-sqlite.cjs');
const {seed,intent}=require('./helpers/ot-history-frame.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
for(const phase of ['receipt','annul'])test(phase,async()=>{
 const pair=await capture('linked'),initial=phase==='receipt'?pair.before:pair.after;
 await install(initial);
 const t=trial(phase),db=oc.demo({initial,current:()=>({uid:'actor',svAccessVersion:8}),loseAck:true,inspectWire:t.inspectWire});
 const c=client({drop:true});
 await c.clientFlow({handler:db.handle,databaseURL:oc.databaseURL,orderKey:'order',order:initial.sisventas.ordenes.order,kind:'linked',phase,read:db.read});
 t.check(db.tree());a.equal(db.writes(),1);a.equal(c.posts.length,1)
});
test('OT y reversión',async ctx=>{
 const initial=await seed(2);
 initial.sv_access_resets={u:{required:false,version:'a'.repeat(48)}};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'joint-synthetic-'));
 ctx.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'demo.sqlite');
 open({file,seed:initial}).close();
 const read=()=>{const db=open({file});try{return db.inspect().data}finally{db.close()}};
 for(const kind of ['delivery','undoDelivery']){
  const t=trial(kind),body=await intent(read(),kind);
  const service=ot.demo({file,current:()=>({uid:'u',svAccessVersion:initial.sv_access_resets.u.version}),inspectWire:t.inspectWire});
  await service.execute(body);t.check(read());
 }
});

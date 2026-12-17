'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const cut = require('../scripts/v4-coverage/commercial-writer-cut.cjs');

function snapshot(value) {
  return {
    child: key => snapshot(key.split('/').reduce((v,k)=>v?.[k],value)),
    val: () => value ?? null,
    exists: () => value!=null,
    isString: () => typeof value==='string'
  };
}

test('writer cut rejects unreviewed bytes and mode before processing rules',()=>{
  assert.throws(()=>cut.generate(Buffer.from('{}')),/Unreviewed input/);
  assert.throws(()=>cut.generate(Buffer.from('{}'),'other'),/Unknown laboratory cut/);
});

test('fold only literal segments followed by a bound wildcard',()=>{
  const source="root.child('a/b').child($key).val()===data.child('c').child($key).val()";
  const folded=cut.foldPath(source,['items','$key']);
  assert.equal(folded.count,2);
  assert.equal(folded.saved,source.length-folded.result.length);
  assert.equal(folded.result,"root.child('a/b/'+$key).val()===data.child('c/'+$key).val()");
  for (const key of ['x','123','nombre con espacios','á']) {
    const values={root:snapshot({a:{b:{[key]:true}}}),data:snapshot({c:{[key]:true}}),$key:key};
    assert.equal(vm.runInNewContext(source,values),true);
    assert.equal(vm.runInNewContext(folded.result,values),true);
  }
  for (const text of [
    "root.child('a').child($other).exists()",
    "root.child('a//b').child($key).exists()",
    "root.child('a').child($key+'x').exists()",
    `"root.child('a').child($key)"`,
    "true /* root.child('a').child($key) */"
  ]) assert.deepEqual(cut.foldPath(text,['$key']),{result:text,count:0,saved:0});
});

function fixture() {
  const role='demo',uid='actor';
  const profile={activo:true,rol:role};
  const perm={indiceVersion:2,indiceRevision:4,indiceModulos:{venta:true,presupuesto:true},
    acciones:{ventas:{crear:true,moverPresupuesto:true},presupuestos:{editar:true}}};
  const db={sv_chat_roles:{[uid]:profile},sv_permisos:{[role]:perm},
    sv_labor_guard:{mode:'user',actorUid:uid},sv_client_history_config:{ready:true},
    sv_client_history:{v1:{state:{ready:true}}},sv_sale_financial_dependencies:{v1:{schema:1}}};
  const token={actorUid:uid,svLaborService:true,mode:'commit',svClientHistoryWriterVersion:1,
    svSaleFinancialWriterVersion:1,svFinancialAction:'',svFinancialActorRole:role,svFinancialPermissionRevision:4};
  return {uid,profile,perm,db,token};
}

for (const action of ['','ventas.moverPresupuesto']) {
  test('role gate independently requires effective permissions for '+(action||'conversion'),()=>{
    const rule=new vm.Script(cut.roleGate());
    const allowed=({uid,db,token})=>rule.runInNewContext({auth:{uid,token},root:snapshot(db)});
    const original=fixture();
    original.token.svFinancialAction=action;
    assert.equal(allowed(original),true);
    const remove=[
      x=>x.profile.activo=false, x=>x.profile.rol='otro', x=>x.perm.indiceModulos.venta=false,
      x=>x.perm.indiceModulos.presupuesto=false, x=>x.token.svLaborService=false,
      x=>x.token.actorUid='otro', x=>x.token.mode='other', x=>x.token.svClientHistoryWriterVersion=0,
      x=>x.token.svSaleFinancialWriterVersion=0, x=>x.db.sv_client_history_config.ready=false,
      x=>delete x.db.sv_sale_financial_dependencies
    ];
    if (action) remove.push(x=>x.perm.acciones.ventas.moverPresupuesto=false,x=>x.perm.indiceRevision++);
    else remove.push(x=>x.perm.acciones.ventas.crear=false,x=>x.perm.acciones.presupuestos.editar=false);
    for (const change of remove) {
      const next=structuredClone(original);
      change(next);
      assert.equal(allowed(next),false,String(change));
    }
  });
}

test('source locks apply to wildcard domains only when corresponding index is installed',()=>{
  const expression=new vm.Script(cut.sourceLocks(['sisventas','$domain'],true,true));
  const holder={parent:()=>holder,exists:()=>true};
  const ctx=vm.createContext({newData:holder,auth:{token:{}}});
  for (const [domain,h,f] of [['ventas',true,true],['pagos',true,false],['gastos',false,true],['otro',false,false]]) {
    for (let mask=0;mask<64;mask++) {
      const [history,financial,hc,fc,service,exists]=Array.from({length:6},(_,i)=>!!(mask&(1<<i)));
      ctx.$domain=domain;
      ctx.root=snapshot({sv_client_history_config:{ready:history},sv_sale_financial_dependencies:financial?{v1:true}:null});
      ctx.auth.token={svClientHistoryWriterVersion:+hc,svSaleFinancialWriterVersion:+fc,svLaborService:service,mode:'commit'};
      holder.exists=()=>exists;
      assert.equal(expression.runInContext(ctx),
        (!h||!history||(hc&&service&&exists))&&(!f||!financial||(fc&&service&&exists)));
    }
  }
});

// Optional byte-for-byte reproduction. The normal test suite has no external fixture dependency.
if (process.env.SV_V4_WRITER_CUT_INPUT) {
  test('exact reviewed input reproduces both tested cuts',()=>{
    const bytes=require('node:fs').readFileSync(process.env.SV_V4_WRITER_CUT_INPUT);
    const minimal=cut.generate(bytes,'minimal');
    assert.equal(minimal.report.bytes,10443999);
    const {report,rows,changes}=cut.generate(bytes);
    assert.equal(report.bytes,10470093);
    assert.equal(report.margin,15667);
    assert.equal(new Set(rows.map(row=>row.path)).size,120);
    assert.equal(rows.filter(r=>r.history).length,113);
    assert.equal(rows.filter(r=>r.financial).length,77);
    assert.equal(rows.filter(r=>r.history&&r.financial).length,70);
    assert.equal(changes.length,61);
    assert.equal(changes.reduce((sum,row)=>sum+row.count,0),6934);
  });
}

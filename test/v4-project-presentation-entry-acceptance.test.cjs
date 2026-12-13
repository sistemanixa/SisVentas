'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 let granted=true;const traffic=[],nodes={'dash-dolar-valor':{textContent:'$ 1.500,25'},'dash-dolar-sub':{textContent:'Cotización ficticia'}};
 const c={isAuthenticated:true,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},permisoModulo:m=>granted&&m==='presupuesto',document:{readyState:'loading',getElementById:id=>nodes[id]||null,addEventListener(){}},MutationObserver:class{observe(){}},addEventListener(){},fetch:async()=>{traffic.push('fetch');throw Error('No external traffic permitted');}};c.window=c;
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/project-presentation-trial'),'utf8'),c);
 return {c,traffic,nodes,grant:v=>granted=v,api:c.SVProjectPresentationTrial};
}
test('V4-60 montaje de presentación no trafica y puerta real rechaza actor, rol o permiso retirados',async()=>{
 const f=fixture();assert.equal(f.api.allowed(),true);assert.equal(f.traffic.length,0);
 const changes=[c=>c.currentUserUid='other',c=>c.currentRole='administrativo',c=>c.isAuthenticated=false,c=>c._impersonacionOriginal={uid:'original'},c=>f.grant(false)];
 for(const change of changes){const g=fixture();if(change===changes.at(-1))g.grant(false);else change(g.c);assert.ok(!g.api.allowed());await g.api.open();assert.equal(g.traffic.length,0);}
 const rate=f.api.captureRate();assert.equal(rate.exchangeRate,1500.25);assert.equal(rate.exchangeLabel,'Cotización ficticia');
 f.nodes['dash-dolar-valor'].textContent='Sin cotización';assert.throws(()=>f.api.captureRate(),/cotización/);assert.equal(f.traffic.length,0);
});

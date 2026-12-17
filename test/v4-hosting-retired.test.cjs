'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const hosting=require('../scripts/deploy-secure-hosting.cjs');
const files=hosting.files();
const retired=[
 ['client-history-reader.v1','SVClientHistoryReader'],
 ['dashboard-account-read.v1','SVDashboardAccountRead'],
 ['ot-office-count-model.v1','SVOTOfficeCountModel'],
 ['purchase-exterior-cancel-ui.v1','SVPurchaseExteriorCancelUI'],
 ['purchase-order-actions-adapter.v1','SVPurchaseOrderActionsAdapter']
];
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
test('V4 excluye del manifiesto público sólo los cinco módulos revisados y conserva fuentes',()=>{
 assert.equal(files.length,new Set(files).size);
 for(const [name,api]of retired){
  const file='js/core/'+name+'.js';
  assert.ok(read(file).includes(api),file);
  assert.ok(!files.includes(file),file);
 }
 for(const keep of ['js/core/client-history-service-reader.v1.js','js/core/dashboard-account-source.v1.js','js/modules/ot-office-count.js','js/core/purchase-receipt-annul-model.v1.js','js/modules/purchase-orders.js','js/modules/chat-presence.js','js/core/v4/ot-joint-session.js'])assert.ok(files.includes(keep),keep);
});
function verify(file,text){
 for(const [name,api]of retired)assert.ok(!text.includes(name)&&!text.includes(api),file+' depende de '+name);
}
test('HTML, shell, versiones conservadas, CSS y scripts ofrecidos carecen de referencias directas a los retirados',()=>{
 const candidates=new Set([...files,'propuestas-compartidas.html']);
 for(const file of candidates){
  if(!/\.(?:html|js|mjs|css)$/.test(file)||retired.some(([n])=>file==='js/core/'+n+'.js'))continue;
  verify(file,read(file));
 }
});
test('El control detecta importación diferida y consumo global de cada módulo',()=>{
 for(const [name,api]of retired){
  assert.throws(()=>verify('loader',"import('./"+name+".js')"),/depende/);
  assert.throws(()=>verify('widget','window.'+api+'.create()'),/depende/);
 }
});

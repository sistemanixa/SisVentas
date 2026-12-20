'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {load,functionSource}=require('./helpers/app-functions.cjs');
const fixtureSource=require('node:fs').readFileSync(require.resolve('./pp-edit-from-detail.test.cjs'),'utf8');
const fixture=Function('load','functionSource','vm',fixtureSource.slice(fixtureSource.indexOf('function fixture()'),fixtureSource.indexOf('for(const mode'))+';return fixture')(load,functionSource,vm);
const src=functionSource('verPpto');
for(const mode of ['identical','revision','permission','session','epoch','other','comparison']){
 test('Notificaciones: edición diferida sin ítems · '+mode,()=>{
  const {c,p}=fixture();
  let button,resume;
  c.itemsBody={querySelector:()=>button,contains:b=>b===button,
   set innerHTML(html){
    if(button)button.isConnected=false;
    button=html.includes('editarPptoParaMigrar')?{isConnected:true,closest:()=>({colSpan:5})}:null;
   }};
  c.items=[];c.mostrarComparacion=false;
  const paint=()=>vm.runInContext(src.slice(src.indexOf("      '<th class=\"tr\">Subtotal venta</th>';")+1,src.indexOf('    var puedeVerMargenPpto')),c);
  c.SV_BUDGET_NOTICES_LOCAL=true;
  c._svBudgetNoticeDetailHost={needsFormData:()=>!resume,enterForm:(id,fn)=>{resume=fn;},ownsPointView:()=>false};
  load(c,['editarPptoParaMigrar']);
  paint();const original=button;c.editarPptoParaMigrar(p.fbKey,original);
  assert.equal(typeof resume,'function');
  if(mode==='revision')p._svListRevision++;
  if(mode==='session')c.fbAuth.currentUser={uid:'demo'};
  if(mode==='permission')c.tienePermiso=()=>false;
  if(mode==='epoch')c._svDataEpoch=2;
  if(mode==='other'){c.p={...p,fbKey:'other'};c.pptoData=[c.p];c.pptoActualId='other'}
  if(mode==='comparison')c.mostrarComparacion=true;
  paint();resume();
  assert.equal(original.isConnected,mode==='identical');
  assert.equal(c.opened,Number(mode==='identical'));
  if(mode==='permission')assert.equal(button,null);
 });
}

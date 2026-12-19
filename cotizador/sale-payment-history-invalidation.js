'use strict';
const I=require('./payment-membership-index');
const ROOT='sv_sale_payment_history/v1';
const check=value=>{if(!value)throw Object.assign(Error('Revisá la cobertura de cobros.'),{code:'SV_HISTORY_REVIEW'});};
function key(k){I.recordKey(k);check(!['__proto__','constructor','prototype'].includes(k));return k;}
function indexPath(p){return p==='sv_labor_indexes'||p===I.INDEX_ROOT||p.startsWith(I.INDEX_ROOT+'/');}
// Include this delta in the same write as the source. A changed payment can
// move between sales through a historical alias, so invalidate global coverage.
function invalidate(changes){
 const patch={};
 for(const path of Object.keys(changes)){
  const p=path.replace(/^\/+|\/+$/g,'');
  if(!p||['sisventas','sisventas/ventas'].includes(p)||/^sisventas\/pagos(?:\/|$)/.test(p)||
    indexPath(p))patch[ROOT+'/coverage/ready']=false;
  else if(p.startsWith('sisventas/ventas/'))patch[ROOT+'/current/'+key(p.split('/')[2])+'/complete']=false;
 }
 return patch;
}
module.exports={ROOT,check,key,indexPath,invalidate};

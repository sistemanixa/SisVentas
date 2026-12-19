'use strict';
// Internal demo contract. A session comes from the trusted host, never the request.
// The caller must bind every read (including null) to the same write transaction.
const I=require('./payment-membership-index');
const B=require('./sale-payment-history-invalidation');
const F=require('./sale-financial-dependencies-model');
function check(ok){
 if(!ok)throw Object.assign(Error('La coordinación de la compra cambió. Volvé a verificar la operación.'),{statusCode:409,code:'OC_REVIEW'});
}
function requireCut(read,sessionId){
 check(typeof sessionId==='string'&&/^demo-[-\w]{8,80}$/.test(sessionId));
 const cfg=read('sv_purchase_protocol/config');
 check(cfg?.schema===2&&cfg.approvalSchema===2&&cfg.ready===true&&cfg.paymentHistorySession===sessionId);
 const idx=I.validateCoverage(read(I.COVERAGE_PATH)),cov=read(B.ROOT+'/coverage');
 check(cov?.schema===1&&cov.ready===true&&cov.sequence===idx.sequence&&cov.generation===idx.generation&&
  cov.matcherHash===idx.matcherHash&&Number.isSafeInteger(cov.revision)&&cov.revision>0&&Number.isSafeInteger(cov.saleCount)&&cov.saleCount>=0);
 const history=read('sv_client_history_config'),state=read('sv_client_history/v1/state');
 check(history?.ready===true&&history.writerSchema===1&&state?.ready===true&&state.generation===history.generation);
 check(F.validateCoverage(read(F.ROOT+'/coverage')).unresolved===0);
 for(const p of ['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'])check(read(p)?.ready===true);
 for(const p of ['sv_purchase_commercial_active','sv_purchase_pending'])check(read(p)===null);
}
function requireFreeId(read,id){
 check(typeof id==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id));
 for(const root of ['requests','approvals','approval_sources','receipts','changes'])check(read('sv_purchase_'+root+'/'+id)===null);
}
module.exports=Object.freeze({requireCut,requireFreeId});

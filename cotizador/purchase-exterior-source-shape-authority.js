'use strict';
const Shape=require('./purchase-exterior-source-shape'),F=require('./sale-financial-dependencies-model');
const capabilities=new WeakMap();
const fail=()=>Object.assign(Error('La actualización de la referencia de compra no está autorizada.'),{code:'SV_EXTERIOR_SHAPE_CAPABILITY',statusCode:403});
function entries(patch){const result={};for(const [path,value]of Object.entries(patch)){if(path===Shape.ROOT)throw fail();if(path.startsWith(Shape.ROOT+'/')){if(!Shape.isProjectionEntry(path,value))throw fail();result[path]=structuredClone(value);}}return result;}
function prepare(expected,patch,lease){
 const actual=entries(patch);if(!Object.keys(actual).length){if(Object.keys(expected).length)throw fail();return null;}
 if(F.digest(entries(expected))!==F.digest(actual)||!lease?.fence||!lease.opId||!lease.digest)throw fail();
 const proof={};capabilities.set(proof,{fence:lease.fence,opId:lease.opId,digest:lease.digest,shapeDigest:F.digest(actual)});return proof;
}
function claims(proof,actor,lease,patch){
 const actual=entries(patch);if(!proof&&!Object.keys(actual).length)return{};
 const bound=capabilities.get(proof);
 if(!bound||actor?.saleDeleteRelationsWriterVersion!==1||actor.uid!==lease.actorUid||bound.fence!==lease.fence||bound.opId!==lease.opId||bound.digest!==lease.digest||bound.shapeDigest!==F.digest(actual))throw fail();
 capabilities.delete(proof);return{svPurchaseCommercialSourceShapeWriterVersion:1};
}
module.exports=Object.freeze({entries,prepare,claims});

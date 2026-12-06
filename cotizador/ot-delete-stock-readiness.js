'use strict';
// New held-only deletion authority. No writer, signer, activation or fallback.
const crypto=require('node:crypto'),{digest,canonical}=require('./labor-guard');
const PATH='sv_deployment_attestations/ot_delete_stock',CAPABILITY='ot-delete-stock-held-v1';
const pinFields=['schema','activationId','sourceSha256','rulesSha256','artifactSha256','manifestSha256','writerCohortSha256'];
const markerFields=[...pinFields,'capability','pinsSha256','issuedAt','signature'];
const exact=(v,fields)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...fields].sort().join('|');
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const fail=()=>Object.assign(Error('Falta verificar la activación de reversión de stock de la OT.'),{code:'SV_OT_DELETE_STOCK_NOT_READY',statusCode:503});
function validPins(p){return exact(p,pinFields)&&p.schema===1&&key(p.activationId)&&pinFields.filter(k=>k.endsWith('Sha256')).every(k=>hash(p[k]));}
function create({publicKey,pins,read,existingOperational,now=Date.now}={}){
 let verificationKey=null;try{verificationKey=crypto.createPublicKey(publicKey);if(verificationKey.asymmetricKeyType!=='ed25519')verificationKey=null;}catch{}
 const expected=validPins(pins)?structuredClone(pins):null,proofs=new WeakMap();
 const configured=!!verificationKey&&!!expected&&typeof read==='function'&&existingOperational?.configured===true&&['capture','assertCurrent','available'].every(k=>typeof existingOperational[k]==='function');
 function valid(marker){if(!exact(marker,markerFields)||marker.capability!==CAPABILITY||marker.schema!==1||marker.pinsSha256!==digest(expected)||!Number.isSafeInteger(marker.issuedAt)||marker.issuedAt<0||marker.issuedAt>now()||typeof marker.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(marker.signature))return false;
  if(pinFields.some(k=>marker[k]!==expected[k]))return false;const signed=structuredClone(marker);delete signed.signature;
  return crypto.verify(null,Buffer.from(canonical(signed)),verificationKey,Buffer.from(marker.signature,'base64url'));
 }
 function sameCohort(operational,marker){if(!hash(operational?.cohortSha256)||operational.cohortSha256!==expected.writerCohortSha256||operational.cohortSha256!==marker.writerCohortSha256)throw fail();}
 function assertPair(stockProof,operationalProof){const bound=proofs.get(stockProof);if(!configured||!bound||bound.operational!==operationalProof)throw fail();}
 async function capturePair(){if(!configured)throw fail();const operational=await existingOperational.capture(),marker=structuredClone(await read(PATH));if(!valid(marker))throw fail();const fresh=await existingOperational.assertCurrent(operational,read);sameCohort(fresh,marker);if(digest(await read(PATH))!==digest(marker))throw fail();const stockProof=Object.freeze({});proofs.set(stockProof,{operational,marker});return Object.freeze({stockProof,operationalProof:operational});}
 async function capture(){return (await capturePair()).stockProof;}
 async function assertCurrent(proof,reader=read){if(!configured||typeof reader!=='function')throw fail();const bound=proofs.get(proof);if(!bound)throw fail();const fresh=await existingOperational.assertCurrent(bound.operational,reader);const marker=structuredClone(await reader(PATH));if(!valid(marker)||digest(marker)!==digest(bound.marker))throw fail();sameCohort(fresh,marker);return Object.freeze(structuredClone(marker));}
 async function available(){try{await capture();return true;}catch{return false;}}
 return Object.freeze({configured,capture,capturePair,assertPair,assertCurrent,available});
}
module.exports=Object.freeze({PATH,CAPABILITY,pinFields,markerFields,validPins,create});

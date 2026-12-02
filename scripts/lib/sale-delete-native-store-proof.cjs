'use strict';
// Add the existing, independently verified sale reversal proof to the native
// Store's commit path. No other writer, configuration or core byte is changed.
const crypto=require('node:crypto');
const BEFORE="if(actor?.otLifecycle)Object.assign(override.token,await require('./ot-delivery-commit-protocol').claims(";
const AFTER="if(actor?.otLifecycle||actor?.operation==='sale-delete')Object.assign(override.token,await require('./ot-delivery-commit-protocol').claims(";
function derive(raw,{expectedSha256}={}){
 if(!Buffer.isBuffer(raw)||!expectedSha256||crypto.createHash('sha256').update(raw).digest('hex')!==expectedSha256)throw Error('Native Store baseline mismatch');
 const source=raw.toString('utf8');
 if(source.split(BEFORE).length!==2||source.includes(AFTER))throw Error('Native Store proof hook mismatch');
 const output=Buffer.from(source.replace(BEFORE,AFTER));
 if(!Buffer.from(output.toString().replace(AFTER,BEFORE)).equals(raw))throw Error('Native Store scope mismatch');
 return output;
}
module.exports={derive};

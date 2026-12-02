'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const {derive}=require('../scripts/lib/sale-delete-native-store-proof.cjs');
const hook="if(actor?.otLifecycle)Object.assign(override.token,await require('./ot-delivery-commit-protocol').claims(";
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
for(const ending of ['\n','\r\n'])test('native Store adds sale proof preserving every other byte '+JSON.stringify(ending),()=>{
 const raw=Buffer.from('// native Employee/OT claims preserved'+ending+hook+'args));'+ending+'// final PATCH'),out=derive(raw,{expectedSha256:hash(raw)});
 a.equal(out.toString(),raw.toString().replace('actor?.otLifecycle)','actor?.otLifecycle||actor?.operation===\'sale-delete\')'));
 a.throws(()=>derive(out,{expectedSha256:hash(out)}));
});
test('native Store refuses a different baseline or ambiguous hook',()=>{
 const raw=Buffer.from(hook);a.throws(()=>derive(raw,{expectedSha256:'0'.repeat(64)}));
 const duplicate=Buffer.from(hook+hook);a.throws(()=>derive(duplicate,{expectedSha256:hash(duplicate)}));
});

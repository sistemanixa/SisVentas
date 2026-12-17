'use strict';
const a=require('assert/strict');
function apply(full){
 const inv=full.sisventas.inventario_operativo.$a;
 for(const [node,key,path] of [[inv,'.validate','newData'],[inv.general,'.write','newData.parent()'],[inv.stockFlowRevision,'.write','newData.parent()']]){
 const s=node[key],needle='root.child("sisventas/ordenes_trabajo/"+',i=s.indexOf(needle);
 a.ok(i>0&&s[i-1]==='(');
 const ref=path+".child('stockTransition/otKey')";
 const guard=ref+'.exists()&&'+ref+'.isString()&&'+ref+".val().matches(/^[-A-Za-z0-9_]{1,160}$/)&&";
 node[key]=s.slice(0,i)+guard+s.slice(i);
 a.equal(node[key].replace(guard,''),s);
 }
 for(const key of ['_svReadRevision','_svReadOperation']){
 const node=full.sisventas.ventas.$a[key],s=node['.write'];
 const root='newData.parent().parent().parent().parent()';
 const op=root+".child('sv_purchase_commercial_active')";
 const receipt=root+".child('sv_purchase_exterior_receipts').child("+op+".val())";
 const target=receipt+".child('targetsByPath').child("+s.split(receipt+".child('targetsByPath').child(")[1].split(").child('recordSlot')")[0]+")";
 const i=s.indexOf("!root.child('sv_purchase_exterior_receipts')");
 a.ok(i>0&&s[i-1]==='('&&s.includes(target+".child('recordSlot').val()")&&s.includes(target+".child('targetSlot').val()"));
 const guard=op+'.isString()&&'+receipt+'.exists()&&'+target+".child('recordSlot').exists()&&"+target+".child('targetSlot').exists()&&";
 node['.write']=s.slice(0,i)+guard+s.slice(i);
 a.equal(node['.write'].replace(guard,''),s);
 }
};
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const hash=data=>createHash('sha256').update(data).digest('hex');
// Offline reproduction only. Never deploy rules or modify the source snapshot.
function candidate(source){
 a.equal(hash(source),'3755e7b99ffff3e09440434670ab242075c6df22ef09013ae6965dae460e8554','Unexpected source rules snapshot');
 const tree=JSON.parse(source);
 apply(tree.rules);
 const bytes=Buffer.from(JSON.stringify(tree));
 a.equal(hash(bytes),'17becd456aabb53dbf6dd339644ffa055670ebff70fb9e9fde2f26433e7748a6','Unexpected candidate');
 return bytes;
}
module.exports={candidate};
if(require.main===module){
 const [, ,input,output]=process.argv;
 const data=candidate(fs.readFileSync(input));
 if(output)fs.writeFileSync(output,data,{flag:'wx',mode:0o600});
 console.log(JSON.stringify({bytes:data.length,sha256:hash(data)}));
}

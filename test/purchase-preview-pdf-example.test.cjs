'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {data,install}=require('./helpers/purchase-preview-pdf-example.cjs');

test('la demostración admite sólo bytes del ejemplo y el SKU P1 del proveedor local',async()=>{
 const example=data(),header={appendChild(link){this.download=link;}},routed=[];
 const doc={querySelector:selector=>{assert.equal(selector,'header');return header;},createElement:()=>({})};
 const root={fetch:(url)=>{routed.push(url);return Promise.reject(Error('bloqueado por el fixture'));}};
 install(example,root,doc);
 assert.match(header.textContent,/Datos ficticios · PDF de ejemplo, sin IA/);
 assert.equal(header.download.download,example.name);
 assert.equal(header.download.href,'data:application/pdf;base64,'+example.base64);
 const request=(base64,candidates)=>root.fetch(root.SV_IA_ENDPOINT+'/purchase-import',{method:'POST',body:JSON.stringify({
  messages:[{role:'user',content:[
   {type:'document',source:{media_type:'application/pdf',data:base64}},
   {type:'text',text:'Candidatos para buscar: '+JSON.stringify(candidates)}
  ]}]
 })});
 const match={id:0,code:'P1',provider:example.provider};
 const response=await request(example.base64,[match]),body=await response.json();
 const [item]=JSON.parse(body.content[0].text).items;
 assert.deepEqual([item.id,item.unit,item.currency],[0,12,'ARS']);
 await assert.rejects(request('ZmFrZQ==',[match]),/sólo admite el PDF ficticio/);
 await assert.rejects(request(example.base64,[{...match,code:'P2'}]),/producto P1/);
 await assert.rejects(request(example.base64,[{...match,provider:'Proveedor exterior ficticio'}]),/producto P1/);
 await assert.rejects(root.fetch('https://externo.invalid'),/bloqueado por el fixture/);
 assert.deepEqual(routed,['https://externo.invalid']);
});

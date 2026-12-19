'use strict';
// Sólo Seguridad con dos puertos de solicitud y namespace demo-joint vacío.
const {test}=require('node:test'),a=require('node:assert/strict');
const {endpoint}=require('./helpers/shared-rtdb-lab.cjs');
const {run}=require('./helpers/f8-clients-chain.cjs');
test('F8 · F2 y baja de grupo en el mismo árbol demo',async t=>{
 const target=endpoint(),calls=[0,0];
 const port=i=>async(url,init)=>{
  a.equal(new URL(url).href,target);
  calls[i]++;
  return fetch(target,{...init,redirect:'error'});
 };
 await run(t,port(0),port(1));
 a.ok(calls.every(n=>n>0));
});

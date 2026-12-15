'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
function fixture(){
 const file=require.resolve('./cash-confirmation.test.cjs'),code=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=code.indexOf("\ntest('closing cash waits");assert(end>0);
 const box={require:createRequire(file),module:{exports:{}},structuredClone};
 vm.runInNewContext(code.slice(0,end)+'\nmodule.exports={fixture};',box,{filename:file});return box.module.exports.fixture;
}
function storage(){const values=new Map();return{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key),key:i=>[...values.keys()][i]??null,get length(){return values.size;}};}
test('V4-24/58 recreating cash after committed movement ACK loss must not debit or credit the same unresolved intent twice',async()=>{
 const make=fixture(),session=storage(),local=storage();let lost=true;
 const first=make({afterTransaction:()=>{if(lost){lost=false;throw Error('ACK perdido después del commit RAM');}}});
 for(const f of [first]){f.c.sessionStorage=session;f.c.localStorage=local;f.c.fbDB.app={options:{databaseURL:'https://demo-cash-reload.invalid'}};}
 assert.equal(await first.c.registrarMovCaja(),false);assert.equal(first.writes.length,1);
 const intent=first.c._cajaIntentos.movimiento,id=intent.id,confirmed=structuredClone(first.state);
 assert.equal(Object.keys(confirmed.Ficticio_movs).length,1);assert.equal(confirmed.Ficticio_movs[id].monto,10.15);assert.equal(confirmed.Ficticio.ingresos,10.35);
 // Same persisted synthetic DB snapshot and browser storage, fresh VM globals:
 // no pending object is copied from the retired window to manufacture recovery.
 const reopened=make();Object.assign(reopened.state,structuredClone(confirmed));
 reopened.c.sessionStorage=session;reopened.c.localStorage=local;reopened.c.fbDB.app={options:{databaseURL:'https://demo-cash-reload.invalid'}};
 const priorScope={uid:first.c.currentUserUid,role:first.c.currentRole,revision:first.c.PERMISOS_ROLES.admin.indiceRevision};
 assert.deepEqual({uid:reopened.c.currentUserUid,role:reopened.c.currentRole,revision:reopened.c.PERMISOS_ROLES.admin.indiceRevision},priorScope);
 await reopened.c.registrarMovCaja();
 assert.deepEqual(structuredClone(reopened.state),confirmed,'Reabrir y consultar el intento de acuse incierto debe conservar el único movimiento confirmado');
 assert.equal(first.writes.length+reopened.writes.length,1);
 assert.equal(Object.keys(reopened.state.Ficticio_movs).length,1);assert.equal(reopened.state.Ficticio.ingresos,10.35);
 assert(reopened.reads.includes('sisventas/caja/2026-11-30/Ficticio_movs/'+id),'La recuperación debe consultar el identificador confirmado original');
});

'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {statementPage} = require('../cotizador/client-account-statement');

const admin = {uid:'a',role:'admin',canReadAccounts:true};
const employee = {uid:'b',role:'administrativo',canReadAccounts:true};
const now = Date.parse('2027-01-01T01:00:00Z');
const ledger = {schema:1,movements:[
  {sort:'1',date:'2025-10-01',balanceCents:5000,debitCents:5000},
  {sort:'2',date:'2026-04-14',balanceCents:11000,debitCents:6000,saleKey:'other-sale'},
  {sort:'3',date:'2026-11-26',balanceCents:8000,creditCents:3000,saleKey:'other-sale',paymentKeys:['private-payment']}
]};

test('administrative receives the same current-year rows and opening balance as admin for the period',()=>{
  const own=statementPage(ledger,{actor:employee,now});
  const all=statementPage(ledger,{actor:admin,from:'2026-01-01',to:'2026-12-31',now});
  assert.equal(own.from,'2026-01-01');
  assert.equal(own.openingCents,5000);
  assert.equal(own.closingCents,8000);
  assert.equal(own.rows.length,2);
  assert.equal(own.rows[0].saleKey,'other-sale');
  assert.deepEqual(own.rows,all.rows);
  assert.equal(Object.hasOwn(own.rows[1],'paymentKeys'),false);
});

test('history requires its role grant and never substitutes the module permission',()=>{
  assert.throws(()=>statementPage(ledger,{actor:employee,from:'2025-01-01',now}),{statusCode:403});
  assert.equal(statementPage(ledger,{actor:employee,allowHistory:true,now}).rows.length,3);
  assert.throws(()=>statementPage(ledger,{actor:{...employee,canReadAccounts:false},allowHistory:true,now}),{statusCode:403});
  assert.throws(()=>statementPage(ledger,{actor:{...employee,viewing:true},allowHistory:true,now}),{statusCode:403});
});
test('the protected route exposes only the ledger of a client already visible to the actor',async()=>{
  const id='a'.repeat(64), prefix='sv_client_accounts/v1', generation='g';
  const dbRows={
    'sv_chat_roles/b':{activo:true,rol:'administrativo'},
    'sv_client_accounts_config':{ready:true,schema:1,generation},
    [prefix+'/coverage/all']:{ready:true,generation},
    [prefix+'/records/u_b/'+id]:{generation},
    [prefix+'/ledgers/all/'+id+'/meta']:{generation,accountId:id,revision:2,balanceCents:8000,
      days:{'2025-10-01':{count:1},'2026-04-14':{count:1},'2026-11-26':{count:1}}},
    [prefix+'/ledgers/all/'+id+'/rows']:Object.fromEntries(ledger.movements.map((row,index)=>[row.sort,{
      kind:index===2?'payment':'sale',saleNumber:'V-ficticia',openingCents:[0,5000,11000][index],
      debitCents:0,creditCents:0,...row,receiptPaymentKeys:['do-not-return']
    }]))
  };
  const db={ref:path=>({get:async()=>({val:()=>dbRows[path]??null})})};
  const attempts = new Map();
  const auth={verifyIdToken:async(token,revoked)=>{
    attempts.set(token, (attempts.get(token) || 0) + 1);
    assert.equal(revoked,true);
    if (token === 'expired') throw Object.assign(Error('expired'), {code:'auth/id-token-expired'});
    if (token === 'revoked') throw Object.assign(Error('revoked'), {code:'auth/id-token-revoked'});
    if (token === 'unavailable' || (token === 'recoverable' && attempts.get(token) === 1)) throw Error('Firebase lookup unavailable');
    return {uid:'b'};
  }};
  const handler=require('../cotizador/client-account-statement').create({auth,db,enabled:true});
  const req={method:'GET',url:'/cuentas/extracto',headers:{authorization:'Bearer fixture'}};
  for (const [token, statusCode, message] of [
    ['expired', 401, 'La sesión venció. Volvé a iniciar sesión.'],
    ['revoked', 401, 'La sesión ya no es válida. Volvé a iniciar sesión.'],
    ['unavailable', 503, 'No se pudo validar la sesión en este momento. Volvé a intentar.']
  ]) {
    await assert.rejects(handler.load({...req,headers:{authorization:'Bearer '+token}},{accountId:id}),{statusCode,message});
  }
  assert.equal(attempts.get('expired'), 1);
  assert.equal(attempts.get('revoked'), 1);
  assert.equal(attempts.get('unavailable'), 2);
  const recovered = await handler.load({...req,headers:{authorization:'Bearer recoverable'}},{accountId:id,from:'2026-01-01',to:'2026-12-31'});
  // Successful requests also recheck access just before returning the statement.
  assert.equal(attempts.get('recoverable'), 3);
  const result=await handler.load(req,{accountId:id,from:'2026-01-01',to:'2026-12-31'});
  assert.deepEqual(recovered, result);
  assert.equal(attempts.get('fixture'), 2);
  assert.equal(result.openingCents,5000);
  assert.equal(result.rows[0].kind,'payment');
  assert.equal(Object.hasOwn(result.rows[0],'receiptPaymentKeys'),false);
  await assert.rejects(handler.load({...req,headers:{}},{accountId:id}),{statusCode:401});
  await assert.rejects(handler.load(req,{accountId:'b'.repeat(64)}),{statusCode:403});
  await assert.rejects(handler.load(req,{accountId:id,revision:'1'}),{statusCode:409});
});

test('extracto comprueba perfil y bloqueo juntos, también al salir si se revoca el acceso',async()=>{
 const id='a'.repeat(64), prefix='sv_client_accounts/v1', events=[], generation='g';
 let checks=0;
 const rows={
  'sv_chat_roles/b':{activo:true,rol:'administrativo'},
  'sv_client_accounts_config':{ready:true,schema:1,generation},
  [prefix+'/coverage/all']:{ready:true,generation},
  [prefix+'/records/u_b/'+id]:{generation},
  [prefix+'/ledgers/all/'+id+'/meta']:{generation,accountId:id,revision:2,balanceCents:0,days:{}}
 };
 const db={ref:path=>({get:async()=>{
  events.push(path);
  if(path==='sv_access_resets/b'){
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(events.at(-1),'sv_chat_roles/b');
   const revoked=++checks===2;
   return {val:()=>revoked?{required:true}:null};
  }
  return {val:()=>rows[path]??null};
 }})};
 const api=require('../cotizador/client-account-statement').create({auth:{verifyIdToken:async()=>({uid:'b'})},db,enabled:true});
 await assert.rejects(api.load({method:'GET',url:'/cuentas/extracto',headers:{authorization:'Bearer demo'}},{accountId:id}),{statusCode:403});
 assert.equal(checks,2);
 assert.equal(events.filter(k=>k==='sv_chat_roles/b').length,2);
});

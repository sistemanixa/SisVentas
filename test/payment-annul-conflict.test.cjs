const test=require('node:test'),a=require('node:assert/strict');
const Recovery=require('../js/core/labor-write-recovery'),Financial=require('../js/core/financial-commands');
const code='SV_PAYMENT_ALREADY_ANNULLED',exact={ok:false,code,mensaje:'El cobro ya está anulado.'};
for(const [label,status,data] of [
 ['exact',409,exact],['otro',409,{ok:false,code:'SV_OTHER'}],['ambiguo',409,{code}],['committed',409,{...exact,committed:true}],['campo extra',409,{...exact,committed:false}],['503',503,exact],['registro',409,exact],['excepcion',409,exact],['hidratacion',409,exact]
])test(label,async()=>{
 const mem=new Map(),events=[],wait=Promise.withResolvers(),after=Promise.withResolvers();
 let sent=0;
 const c={crypto:require('node:crypto').webcrypto,fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',fbDB:{app:{options:{databaseURL:'https://demo.invalid/'}}},
 sessionStorage:{getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)},
 document:{addEventListener(){},dispatchEvent(e){if(e.detail?.status==='unknown'){events.push(e.detail);if(sent===1)wait.resolve('pending');else after.resolve('pending')}}},
 CustomEvent:class{constructor(name,opt){this.detail=opt?.detail}},
 SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://demo.invalid'},SVServiceAuth:{headers:async()=>({})},
 fetch:async(url,options)=>{
 const path=new URL(url).pathname;
 if(path==='/laboral/capacidades')return Response.json({ok:true,payments:{enabled:true,version:1},adminExpense:{enabled:false,version:1}});
 if(path==='/laboral/operacion')return Response.json({ok:true,status:'confirmed'});
 a.equal(path,'/cobranzas/operacion');sent++;
 if(label==='excepcion')throw Object.assign(Error('transport'),{statusCode:409,code,svPaymentAlreadyAnnulled:true});
 if(label==='hidratacion'&&sent===1)throw Error('ack');
 return Response.json(data,{status})
 }};
 const r=c.SVLaborWriteRecovery=Recovery.create(c,label==='hidratacion'?{}:{readPaymentProof:async()=>null});
 const api=Financial.create(c);
 const task=(label==='registro'?api.register({grupoPago:'g'}):api.annul('p','s')).catch(e=>e);
 const result=await Promise.race([task,wait.promise]);
 if(label==='exact'){a.equal(result.code,code);a.equal(result.svFinancialRejected,true);a.equal(r.state(),null);a.equal(mem.size,0);a.equal(sent,1);return}
 a.equal(result,'pending');
 if(label==='hidratacion'){await r.check();a.equal(await Promise.race([task,after.promise]),'pending')}
 a.equal(sent,label==='hidratacion'?2:1);a.equal(r.state().status,'unknown');a.equal(mem.size,1);r.clear();await task;
});

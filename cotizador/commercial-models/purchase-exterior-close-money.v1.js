(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./commercial-money.v1'));
  else root.SVPurchaseExteriorCloseMoney = factory(root.SVCommercialMoney);
})(typeof window === 'object' ? window : globalThis, function (Money) {
  'use strict';
  const limit=BigInt(Number.MAX_SAFE_INTEGER), zero={n:0n,d:1n}, cent={n:100n,d:1n};
  const fail=()=>Object.assign(Error('Revisá la precisión de los importes o cantidades antes de cerrar la compra.'),{code:'SV_EXTERIOR_CLOSE_MONEY'});
  const check=ok=>{if(!ok)throw fail();};
  const abs=n=>n<0n?-n:n;
  function exact(n){check(abs(n)<=limit);return n;}
  function gcd(a,b){for(a=abs(a);b!==0n;[a,b]=[b,a%b]){}return a||1n;}
  function fraction(n,d){check(d>0n);const g=gcd(n,d);return {n:exact(n/g),d:exact(d/g)};}
  function decimal(value) {
    check(typeof value==='number'&&Number.isFinite(value)||typeof value==='string'&&/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value));
    let x;try{x=Money.decimal(value);}catch(_){throw fail();}
    let {n,d}=x;
    while(d>1n&&n%10n===0n){n/=10n;d/=10n;}
    // At this bound distinct six-place fraction values cannot round to the same double.
    check(n>=0n&&d<=1000000n&&n<4294967296n*d);
    return {n:exact(n),d:exact(d)};
  }
  const optional=v=>v===undefined||v===null||v===''?zero:decimal(v);
  const positive=x=>{check(x.n>0n);return x;};
  const encode=x=>({n:Number(x.n),d:Number(x.d)});
  const decoded=x=>Number(x.n)/Number(x.d);
  function mul(a,b){const g=gcd(a.n,b.d),h=gcd(b.n,a.d);return fraction(exact((a.n/g)*(b.n/h)),exact((a.d/h)*(b.d/g)));}
  function div(a,b){positive(b);return mul(a,{n:b.d,d:b.n});}
  function add(a,b){const g=gcd(a.d,b.d),l=a.d/g,r=b.d/g;return fraction(exact(exact(a.n*r)+exact(b.n*l)),exact(a.d*r));}
  const sub=(a,b)=>add(a,{n:-b.n,d:b.d});
  const sum=values=>values.reduce(add,zero);
  const small=(a,b)=>sub(a,b).n<=0n?a:b;
  function rounded(a){const x=mul(a,cent);check(x.n>=0n);return exact(x.n/x.d+(x.n%x.d>=x.d/2n+x.d%2n?1n:0n));}
  function allocate(total,weighted){
    if(!weighted.length){check(total===0n);return {totalCents:0,weightTotal:0,weightDenominator:1,residual:0,threshold:null,rows:[]};}
    const wd=weighted.reduce((d,r)=>exact((d/gcd(d,r.weight.d))*r.weight.d),1n);
    const parts=weighted.map(r=>({slot:r.slot,weight:exact(r.weight.n*(wd/r.weight.d))}));
    const w=parts.reduce((s,r)=>exact(s+r.weight),0n);check(w>0n);
    for(const p of parts){const n=exact(total*p.weight);p.floor=n/w;p.remainder=n%w;}
    const residual=total-parts.reduce((s,r)=>exact(s+r.floor),0n);
    check(residual>=0n&&residual<BigInt(parts.length));
    const ranked=[...parts].sort((a,b)=>a.remainder===b.remainder?a.slot-b.slot:a.remainder>b.remainder?-1:1);
    const limitRow=residual?ranked[Number(residual)-1]:null;
    let pw=0n,pf=0n,pb=0n;
    const rows=parts.map(r=>{
      const bonus=limitRow&&(r.remainder>limitRow.remainder||r.remainder===limitRow.remainder&&r.slot<=limitRow.slot)?1n:0n;
      pw=exact(pw+r.weight);pf=exact(pf+r.floor);pb=exact(pb+bonus);
      return {slot:r.slot,weight:Number(r.weight),floorCents:Number(r.floor),remainder:Number(r.remainder),bonus:Number(bonus),
        cents:Number(exact(r.floor+bonus)),prefixWeight:Number(pw),prefixFloor:Number(pf),prefixBonus:Number(pb)};
    });
    check(pb===residual&&pf+pb===total);
    return {totalCents:Number(total),weightTotal:Number(w),weightDenominator:Number(wd),residual:Number(residual),
      threshold:limitRow?{remainder:Number(limitRow.remainder),slot:limitRow.slot}:null,rows};
  }
  function exchange(p,goods) {
    check(['USD','USDT'].includes(p.payment));
    const usd=positive(decimal(p.usd));
    if(p.payment==='USD')return {fx:usd,usd,feeARS:zero,proof:null};
    const ratio=positive(decimal(p.usdtPerUsd)), rate=positive(decimal(p.usdt)), fee=optional(p.fee),balance=optional(p.balance);
    const tokens=positive(add(mul(goods,ratio),fee)), used=small(balance,tokens);
    check(['current','historic'].includes(p.valuation));
    const held=p.valuation==='historic'&&used.n>0n?positive(decimal(p.historic)):rate;
    const cost=add(mul(sub(tokens,used),rate),mul(used,held)), effective=div(cost,tokens);
    return {fx:mul(effective,ratio),usd,feeARS:mul(fee,effective),proof:{ratio:encode(ratio),rate:encode(rate),held:encode(held),balance:encode(balance),fee:encode(fee),tokens:encode(tokens),used:encode(used),cost:encode(cost),effective:encode(effective)}};
  }
  function shipping(p,mode,usd){
    if(mode==='onsite')return decimal(p.tripTotalARS);
    const components=['logisticsARS','transportARS','courierARS'];
    if(components.some(key=>Object.hasOwn(p,key)))return fraction(rounded(sum(components.map(key=>optional(p[key])))),100n);
    if(Object.hasOwn(p,'remoteTotalARS'))return decimal(p.remoteTotalARS);
    return add(mul(decimal(p.shippingInsuredUSD),usd),optional(p.remoteOther));
  }
  function quote({rows,extras,parameters:p,chosen}){
    check(Array.isArray(rows)&&Array.isArray(extras)&&p&&['remote','onsite'].includes(chosen));
    const slots=[];
    for(const [source,list]of [['sale',rows],['stock',extras]]){
      check(Object.keys(list).length===list.length);
      for(const [index,row]of list.entries()){
        check(row&&['local','stock','exterior'].includes(row.method)&&!(source==='stock'&&row.method==='stock'));
        if(row.purchaseExcluded===true||row.method==='stock')continue;
        const qty=decimal(row.qty);
        if(qty.n===0n){check(source==='sale');continue;}
        const price=positive(decimal(row.agreed));
        slots.push({slot:slots.length,source,index,method:row.method,qty,price,weight:mul(qty,price)});
      }
    }
    const foreign=slots.filter(r=>r.method==='exterior'), extStock=foreign.filter(r=>r.source==='stock');
    const fx=foreign.length?exchange(p,sum(foreign.map(r=>r.weight))):{fx:zero,usd:zero,feeARS:zero,proof:null};
    const mainShipping=foreign.length?shipping(p,chosen,fx.usd):zero;
    const general=allocate(rounded(add(mainShipping,fx.feeARS)),foreign);
    const extraInput=optional(p.extraLogisticsUSD);
    const extrasAllocation=allocate(extraInput.n?rounded(mul(extraInput,positive(decimal(p.usd)))):0n,extStock);
    const normal=new Map(general.rows.map(r=>[r.slot,r.cents])),extra=new Map(extrasAllocation.rows.map(r=>[r.slot,r.cents]));
    const lines=slots.map(r=>{
      const converted=r.method==='exterior'?mul(r.weight,fx.fx):r.weight,base=rounded(converted),
        logisticsCents=normal.get(r.slot)||0,extraLogisticsCents=extra.get(r.slot)||0;
      return {slot:r.slot,source:r.source,index:r.index,method:r.method,units:encode(r.qty),unitPriceBase:encode(r.price),
        converted:encode(converted),baseCents:Number(base),logisticsCents,extraLogisticsCents,landedCents:Number(exact(base+BigInt(logisticsCents)+BigInt(extraLogisticsCents)))};
    });
    return {fx:encode(fx.fx),exchange:fx.proof,shipping:encode(mainShipping),feeARS:encode(fx.feeARS),general,extras:extrasAllocation,rows:lines};
  }
  function survivingAtCost(quantity,unit){
    return Number(rounded(mul(decimal(quantity),decimal(unit))));
  }
  return Object.freeze({quote,decimal,encode,decoded,survivingAtCost});
});

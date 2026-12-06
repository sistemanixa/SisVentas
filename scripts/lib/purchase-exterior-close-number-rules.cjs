'use strict';
// Bounded quantities, preserved historical stock cost and declared received lot.
// No FX/GCD verification and no write grants. Semantic bindings are mandatory.
const MAX=9007199254740991,and=xs=>'('+xs.map(x=>'('+x+')').join(' && ')+')',or=xs=>'('+xs.map(x=>'('+x+')').join(' || ')+')';
const c=(node,name)=>node+".child('"+name+"')",v=(node,name)=>c(node,name)+'.val()';
const integer=(node,min=0,max=MAX)=>and([node+'.isNumber()',node+'.val() % 1 === 0',node+'.val() >= '+min,node+'.val() <= '+max]);
function decimal(pair){const n=v(pair,'n'),d=v(pair,'d');return and([integer(c(pair,'n')),integer(c(pair,'d'),1,1000000),or([1,10,100,1000,10000,100000,1000000].map(x=>d+' === '+x)),n+' < 4294967296 * '+d,or([d+' === 1',n+' % 10 !== 0']),or([n+' !== 0',d+' === 1'])]);}
function numericText(source,text,isInteger){
 // Every removable prefix contains the only decimal point in a validated
 // source string. RTDB replace-all therefore removes exactly one occurrence.
 const raw=source+'.val()',integerPrefix='('+text+" + '.')";
 return and([source+'.isString()',raw+'.matches(/^(0|[1-9][0-9]*)([.][0-9]{1,6})?$/)',or([
  raw+' === '+text,
  and([isInteger,raw+'.beginsWith('+integerPrefix+')',raw+'.replace('+integerPrefix+", '').matches(/^0{1,6}$/)"]),
  and(['!('+isInteger+')',raw+'.beginsWith('+text+')',raw+'.replace('+text+", '').matches(/^0{1,5}$/)"])
 ])]);
}
function microFractionText(source,micro){
 // Native numeric concatenation may use scientific notation below 0.001.
 // Compare two fixed six-place strings instead; retain all existing bounds.
 const raw=source+'.val()',left=[10,100,1000,10000,100000].reduceRight((rest,p)=>'('+micro+' < '+p+' ? '+JSON.stringify('0'.repeat(6-Math.log10(p)))+' : '+rest+')',"''");
 const right=[3,4,5,6,7].reduceRight((rest,length)=>'('+raw+'.length === '+length+' ? '+JSON.stringify('0'.repeat(8-length))+' : '+rest+')',"''");
 return and([micro+' > 0',micro+' < 1000000',micro+' % 1 === 0',source+'.isString()',raw+'.matches(/^0[.][0-9]{1,6}$/)',
  '('+raw+' + '+right+") === ('0.' + "+left+' + '+micro+')']);
}
function sourceValue(pair,source,{optional=false}={}){
 const n=v(pair,'n'),d=v(pair,'d'),text='('+n+' / '+d+" + '')";
 return or([and([source+'.isNumber()',source+'.val() === '+n+' / '+d]),numericText(source,text,n+' % '+d+' === 0'),microFractionText(source,'('+n+' * (1000000 / '+d+'))'),...(optional?[and([or(['!'+source+'.exists()',source+".val() === ''"]),n+' === 0',d+' === 1'])]:[])]);
}
function fromSource(pair,source,options){return and([decimal(pair),sourceValue(pair,source,options)]);}

const micro=pair=>'('+v(pair,'n')+' * (1000000 / '+v(pair,'d')+'))';
function complete(needed,existing,received){return and([decimal(needed),decimal(existing),decimal(received),v(needed,'n')+' > 0',micro(existing)+' <= '+MAX+' - '+micro(received),micro(needed)+' === '+micro(existing)+' + '+micro(received)]);}
function roundedRatio(n,d){const remainder='('+n+' % '+d+')',quotient='(('+n+' - '+remainder+') / '+d+')',half='(('+d+' - ('+d+' % 2)) / 2 + ('+d+' % 2))';return '('+quotient+' + ('+remainder+' >= '+half+' ? 1 : 0))';}
function historicalStockCost(existing,unit,cents){
 const a=v(existing,'n'),b=v(unit,'n'),D='('+v(existing,'d')+' * '+v(unit,'d')+')',G='('+D+' >= 100 ? 100 : '+D+')',F='(100 / '+G+')',den='('+D+' / '+G+')',N='('+a+' * '+b+' * '+F+')';
 return and([decimal(existing),decimal(unit),integer(cents),or([b+' === 0',a+' <= '+MAX+' / '+b+' / '+F]),N+' <= '+MAX,cents+'.val() === '+roundedRatio(N,den)]);
}
function historicalStockMicro(quantity,unit,microValue){
 // The placeholder is a trusted compiler token, never supplied by a client.
 const token='__SV_CLOSE_CENTS__',compiled=historicalStockCost(quantity,unit,token);
 return and([integer(microValue),microValue+'.val() % 10000 === 0',compiled.replaceAll(token+'.isNumber()',microValue+'.isNumber()').replaceAll(token+'.val()','('+microValue+'.val() / 10000)')]);
}
function declaredLot(lot,received){
 const step='(100000000000000 / '+v(received,'d')+')',threshold='(('+MAX+' - ('+MAX+' % '+step+')) / '+step+')';
 return and([integer(lot,1),decimal(received),v(received,'n')+' > 0',or([v(received,'n')+' > '+threshold,lot+'.val() <= '+step+' * '+v(received,'n')])]);
}
function combinedLineCost(stockCents,lotCents,afterTotal){return and([integer(stockCents),integer(lotCents,1),stockCents+'.val() <= '+MAX+' - '+lotCents+'.val()',afterTotal+'.isNumber()',afterTotal+'.val() === ('+stockCents+'.val() + '+lotCents+'.val()) / 100']);}
function amountSumRounded(microTotal,total){return and([integer(microTotal),total+'.isNumber()',total+'.val() === '+roundedRatio(microTotal+'.val()','10000')+' / 100']);}
function deltaTotal(baselineMicro,oldTouchedMicro,newTouchedCents,newMicro,total){
 const b=baselineMicro+'.val()',o=oldTouchedMicro+'.val()',n=newTouchedCents+'.val()',m=newMicro+'.val()';
 return and([integer(baselineMicro),integer(oldTouchedMicro),integer(newTouchedCents,0,900719925474),integer(newMicro),o+' <= '+b,n+' * 10000 <= '+MAX+' - ('+b+' - '+o+')',m+' === ('+b+' - '+o+') + '+n+' * 10000',amountSumRounded(newMicro,total)]);
}
function inventoryDelta({beforeGeneral,beforeReserved,used,extra,held,afterGeneral,afterReserved}){
 const val=n=>n+'.val()';
 return and([...[beforeGeneral,beforeReserved,used,extra,held,afterGeneral,afterReserved].map(n=>integer(n)),val(used)+' <= '+val(beforeGeneral),val(extra)+' <= '+MAX+' - ('+val(beforeGeneral)+' - '+val(used)+')',val(held)+' <= '+MAX+' - '+val(beforeReserved),val(afterGeneral)+' === ('+val(beforeGeneral)+' - '+val(used)+') + '+val(extra),val(afterReserved)+' === '+val(beforeReserved)+' + '+val(held)]);
}
function prefixSum({slot,term,prefix,entries,termName,prefixName,max=MAX}){
 if(!/^[A-Za-z][A-Za-z0-9]*$/.test(termName)||!/^[A-Za-z][A-Za-z0-9]*$/.test(prefixName))throw new TypeError('Invalid compiler field');
 const previous=entries+'.child(('+slot+'.val() - 1) + '+JSON.stringify('')+')',prevPrefix=c(previous,prefixName);
 return and([integer(slot,0,4095),integer(term,0,max),integer(prefix,0,max),or([and([slot+'.val() === 0',prefix+'.val() === '+term+'.val()']),and([slot+'.val() > 0',previous+'.exists()',integer(prevPrefix,0,max),term+'.val() <= '+max+' - '+prevPrefix+'.val()',prefix+'.val() === '+prevPrefix+'.val() + '+term+'.val()'])])]);
}
function microFromSource(microValue,source,{optional=false}={}){
 const amount='('+microValue+'.val() / 1000000)',text='('+amount+" + '')";
 return and([integer(microValue),microValue+'.val() < 4294967296 * 1000000',or([and([source+'.isNumber()',source+'.val() === '+amount]),numericText(source,text,microValue+'.val() % 1000000 === 0'),microFractionText(source,microValue+'.val()'),...(optional?[and(['!'+source+'.exists()',microValue+'.val() === 0'])]:[])])]);
}
module.exports=Object.freeze({MAX,integer,decimal,fromSource,sourceValue,micro,complete,historicalStockCost,historicalStockMicro,declaredLot,combinedLineCost,amountSumRounded,deltaTotal,inventoryDelta,prefixSum,microFromSource,numericText});

(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVPurchaseSimulatorDTO=api;
})(typeof window==='object'?window:globalThis,function(){
  'use strict';

  function object(fields,required=[]){return {type:'object',fields,required};}
  function array(items){return {type:'array',items};}
  function union(...options){return {type:'union',options};}
  function choice(...values){return {type:'enum',values};}
  function fields(names,spec){return Object.fromEntries(names.split(' ').map(key=>[key,spec]));}

  const text={type:'string'},number={type:'number'},level={type:'integer',minimum:0};
  const bool={type:'boolean'},nil={type:'null'};
  const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const numberInput=union(number,{type:'decimal-string',pattern:decimal.source,allowEmpty:true});
  const currency=choice('ARS','USD');
  const mode=choice('remote','onsite');
  const travelAmounts='bus busOutbound busReturn tolls flight border cargo packARS night airport airportOutbound airportReturn food foodTotal parking other';
  const parameters=object({
    ...fields(travelAmounts+' nights days usd usdt usdtPerUsd shippingInsuredUSD shippingUninsuredUSD shipping shippingPct insurance fee remoteOther logisticsARS transportARS courierARS balance historic retained extraLogisticsUSD tripTotalARS remoteTotalARS pack revenue baseline',numberInput),
    payment:choice('USD','USDT'),shippingMode:choice('insured','uninsured'),
    valuation:choice('current','historic'),allocation:choice('value','manual'),
    expensesInitialized:bool,expensesCopiedFrom:text,tripDetailsVersion:level,goodsRate:number,
    usdMode:text,usdtExchange:text,usdtSource:text,usdUpdatedAt:level,usdtTime:number,usdtManualAt:level,
    travelOverrides:object(fields('bus tolls flight border cargo packARS night airport food other',bool))
  });
  const reference=object({
    amount:numberInput,currency,provider:text,providerKey:text,date:text,converted:bool
  });
  const localReference=object({
    amount:number,currency:choice('ARS'),basis:choice('current'),capturedAt:level,capturedBy:text,
    providerKey:text,provider:text,priceDate:text
  });
  // Existing snapshots can include fields from the earlier planner. The
  // current preparer merges them into each row before taking a v6 snapshot.
  const row=object({
    ...fields('key productKey description provider providerKey referenceDate sourceListId saleLabel',text),
    offerKey:{type:'string',max:160},offerLink:union({type:'string',max:2048},nil),offerCode:union({type:'string',max:160},nil),
    code:union(text,number),sourceLine:union(text,level),
    ...fields('needed existing sourceQty localUnitARS qty requestedQty usd originalUsd agreed weight maxQty',numberInput),
    baselinePart:union(number,nil),baselineUnit:number,unitCostARS:number,
    ...fields('include expenseExcluded providerOverride manualPrice purchaseExcluded',bool),
    method:choice('local','exterior','stock'),destination:choice('stock'),
    reference:union(reference,nil),localReference:union(localReference,nil)
  });
  const breakdown=object({
    productKey:text,code:union(text,number),description:text,currency,
    initial:union(number,nil),...fields('quantity agreed expenses unitCost total',number)
  });
  const result=object({
    ...fields('goods remote onsite localCostAdjustment travel remoteExtra onsiteExtra extraTotal orderTotal retained profit allGoods logistics usedUSDT freshUSDT',number),
    margin:union(number,nil),remoteAllocation:array(number),onsiteAllocation:array(number),
    purchaseBreakdown:array(breakdown)
  });
  // The PDF itself travels in comprobantesCompra. Only the typed review
  // evidence belongs to the simulator, including the parser's original units.
  const pdfSource=object({
    id:level,unit:union(number,nil),quantity:union(number,nil),currency:text,description:text,note:text
  },['id','currency','description','note']);
  const priceChange=object({
    key:text,before:union(numberInput,nil),after:number,currency,code:union(text,number),source:pdfSource
  },['key','after','currency','source']);
  const importEntry=object({
    documentId:{type:'pattern-string',pattern:'^[a-f0-9]{64}$'},name:text,at:level,by:text,changes:array(priceChange)
  },['documentId','name','at','by']);
  const shape=object({
    version:choice(6),parameters,complete:bool,rows:array(row),extras:array(row),
    chosen:mode,previewChoice:mode,choiceMode:choice('manual','auto'),result,pending:array(text),hasForeign:bool,
    updatedAt:level,updatedBy:text,exteriorAppliedAt:level,exteriorAppliedBy:text,importHistory:array(importEntry),
    materializedSplitBaseId:{type:'pattern-string',pattern:'^[A-Za-z0-9_-]{8,120}$'},
    materializedSplitBaseRevision:{type:'integer',minimum:2}
  },['version','parameters','complete']);

  function freeze(value){
    if(value&&typeof value==='object'&&!Object.isFrozen(value)){
      Object.values(value).forEach(freeze);Object.freeze(value);
    }
    return value;
  }
  function mismatch(path){
    return Object.assign(new Error('Revisá el formato de la preparación de compra.'),{
      code:'SV_PURCHASE_SIMULATOR_DTO',path
    });
  }
  function ownData(value,key,path){
    const field=Object.getOwnPropertyDescriptor(value,key);
    if(!field||!field.enumerable||!Object.hasOwn(field,'value'))throw mismatch(path);
    return field.value;
  }
  function check(value,spec,path){
    switch(spec.type){
      case 'object': {
        if(value===null||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw mismatch(path);
        for(const key of spec.required)if(!Object.hasOwn(value,key))throw mismatch(path+'.'+key);
        for(const key of Reflect.ownKeys(value)){
          if(typeof key!=='string'||!Object.hasOwn(spec.fields,key))throw mismatch(path+'.'+String(key));
          check(ownData(value,key,path+'.'+key),spec.fields[key],path+'.'+key);
        }
        return;
      }
      case 'array': {
        if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||Reflect.ownKeys(value).length!==value.length+1)throw mismatch(path);
        for(let index=0;index<value.length;index++){
          const itemPath=path+'['+index+']';
          check(ownData(value,String(index),itemPath),spec.items,itemPath);
        }
        return;
      }
      case 'union': {
        // Objects and arrays in unions are explicit nullable leaves. Keep the
        // nested error path rather than hiding a malformed field behind null.
        const tree=spec.options.find(item=>item.type==='object'||item.type==='array');
        if(tree&&value!==null&&typeof value==='object')return check(value,tree,path);
        for(const option of spec.options){
          try{check(value,option,path);return;}catch(error){if(error.code!=='SV_PURCHASE_SIMULATOR_DTO')throw error;}
        }
        break;
      }
      case 'number': if(typeof value==='number'&&Number.isFinite(value))return;break;
      case 'integer': if(Number.isSafeInteger(value)&&value>=spec.minimum)return;break;
      case 'string': if(typeof value==='string'&&(spec.max===undefined||value.length<=spec.max))return;break;
      case 'decimal-string': if(typeof value==='string'&&((spec.allowEmpty&&value==='')||(decimal.test(value)&&Number.isFinite(Number(value)))))return;break;
      case 'pattern-string': if(typeof value==='string'&&new RegExp(spec.pattern).test(value))return;break;
      case 'boolean': if(typeof value==='boolean')return;break;
      case 'enum': if(spec.values.includes(value))return;break;
      case 'null': if(value===null)return;break;
    }
    throw mismatch(path);
  }
  function validate(sim){
    check(sim,shape,'simuladorParaguay');
    return sim;
  }

  return Object.freeze({validate,shape:freeze(shape)});
});

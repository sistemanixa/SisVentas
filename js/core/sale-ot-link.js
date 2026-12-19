(function(root,factory){
  'use strict';
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVSaleOTLink=api;
})(typeof window==='object'?window:globalThis,function(){
  'use strict';
  var referenceFields=['otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey','otId','ordenTrabajoId','ot','otNumero'];
  var identityFields=['fbKey','id','otId','numero'];
  function text(value){return typeof value==='string'?value.trim():typeof value==='number'&&Number.isFinite(value)?String(value):'';}
  function object(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
  function primaryOrigin(row){
    return ![row.reclamoKey,row.reclamoFbKey,row.reclamoId].some(function(value){return !!text(value);})&&
      !/reclamo|postventa|revisita|garant[ií]a/i.test([row.origen,row.tipoVisita].map(text).join(' '));
  }
  function inspect(sale,records,options){
    options=options||{};
    if(typeof options.belongs!=='function'||typeof options.owner!=='function')throw new TypeError('Falta el resolvedor canónico de vínculos.');
    var rows=Array.isArray(records)?records.filter(object).filter(function(row,index,list){return list.indexOf(row)===index;}):[];
    var references=[],invalid=false;
    referenceFields.forEach(function(field){
      var value=sale&&sale[field];
      if(value===undefined||value===null||value==='')return;
      var ref=text(value);if(!ref){invalid=true;return;}
      if(references.indexOf(ref)<0)references.push(ref);
    });
    var linked=object(sale)?rows.filter(function(row){return primaryOrigin(row)&&options.belongs(row,sale)===true;}):[];
    var matches=references.map(function(ref){return rows.filter(function(row){return identityFields.some(function(field){return text(row[field])===ref;});});});
    var direct=[];
    matches.forEach(function(list){list.forEach(function(row){if(direct.indexOf(row)<0)direct.push(row);});});
    var issues=[];
    if(invalid)issues.push('invalid-reference');
    if(matches.some(function(list){return list.length===0;}))issues.push('explicit-reference-missing');
    if(matches.some(function(list){return list.length>1;}))issues.push('explicit-reference-ambiguous');
    if(direct.length>1)issues.push('explicit-references-disagree');
    var primary=direct.length===1&&matches.every(function(list){return list.length===1;})&&!invalid?direct[0]:null;
    function foreign(row){
      var technical=[row.ventaFbKey,row.ventaKey,row.ventaGeneradaFbKey,row.ventaOrigenFbKey].map(text).filter(Boolean);
      var saleKeys=[sale&&sale.fbKey,sale&&sale.ventaFbKey,sale&&sale.ventaKey].map(text).filter(Boolean);
      if(technical.length&&saleKeys.length&&technical.some(function(ref){return saleKeys.indexOf(ref)<0;}))return true;
      var owner=options.owner(row);return !!owner&&owner!==sale&&options.belongs(row,sale)!==true;
    }
    if(direct.some(foreign))issues.push('foreign-owner');
    if(primary&&foreign(primary))primary=null;
    if(references.length||invalid){
      if(primary&&linked.some(function(row){return row!==primary;}))issues.push('duplicate-backlink');
      return result(issues.length?(primary?'conflict':direct.length||invalid?'conflict':'missing'):'linked',primary,'explicit',references.length>0||invalid,linked,direct,issues);
    }
    if(linked.length>1)return result('ambiguous',null,'backlink',false,linked,[],['multiple-backlinks']);
    if(linked.length===1){
      if(foreign(linked[0]))return result('conflict',null,'backlink',false,linked,[],['foreign-owner']);
      return result('linked',linked[0],'backlink',false,linked,[],[]);
    }
    return result('missing',null,null,false,[],[],[]);
  }
  function result(status,ot,source,hasExplicit,linked,direct,issues){
    var candidates=direct.concat(linked).filter(function(row,index,list){return list.indexOf(row)===index;});
    return Object.freeze({status:status,ot:ot,source:source,hasExplicit:hasExplicit,candidates:Object.freeze(candidates),issues:Object.freeze(issues)});
  }
  function exact(values,expected){
    const refs=values.filter(v=>v!=null&&v!=='');
    return !!expected&&refs.length>0&&refs.every(v=>v===expected);
  }
  function matchesClaim(sale,row,key){
    const claim=sale.reclamoKey||sale.reclamoFbKey;
    return !!row&&(!row.fbKey||row.fbKey===key)&&exact([sale.reclamoKey,sale.reclamoFbKey],claim)&&
      exact([row.reclamoKey,row.reclamoFbKey],claim)&&exact([row.ventaKey,row.ventaFbKey],sale.fbKey)&&
      (!row.ventaId||row.ventaId===sale.id);
  }
  async function claimLink(sale,read){
    const claim=sale.reclamoKey||sale.reclamoFbKey;
    const safe=k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
    const invalid=()=>{throw Error('Vínculo de reclamo sin confirmar');};
    if(!safe(claim)||!safe(sale.fbKey)||!exact([sale.reclamoKey,sale.reclamoFbKey],claim))invalid();
    const fields=async(path,names)=>Object.fromEntries(await Promise.all(names.map(async name=>[name,await read(path+'/'+name)])));
    const c=await fields('reclamos/'+claim,['otKey','otId','ventaKey','ventaFbKey','ventaId']);
    if(!safe(c.otKey)||!exact([c.ventaKey,c.ventaFbKey],sale.fbKey)||c.ventaId&&c.ventaId!==sale.id)invalid();
    const ot=await fields('ordenes_trabajo/'+c.otKey,['id','ventaKey','ventaFbKey','ventaId','reclamoKey','reclamoFbKey']);
    if(!matchesClaim(sale,ot,c.otKey)||!text(ot.id)||c.otId&&c.otId!==ot.id)invalid();
    return {key:c.otKey,id:ot.id};
  }
  return Object.freeze({inspect,claimLink,matchesClaim});
});

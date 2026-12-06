'use strict';
// Offline metadata namespace only. No client read or source business grants.
const GraphWriter=require('./sale-delete-targeted-writer-rules.cjs');
const N=require('./purchase-exterior-close-number-rules.cjs');
const ROOT='sv_purchase_exterior_source_shapes';
const and=xs=>'('+xs.map(x=>'('+x+')').join(' && ')+')',or=xs=>'('+xs.map(x=>'('+x+')').join(' || ')+')';
const c=(s,k)=>s+".child('"+k+"')",v=(s,k)=>c(s,k)+'.val()';
const post='newData.parent().parent()',beforeGraph="root.child('sv_sale_delete_relations/v1/records').child($shapeKey)",afterGraph=post+".child('sv_sale_delete_relations/v1/records').child($shapeKey)";
const key=s=>and([s+'.isString()',s+'.val().length >= 1',s+'.val().length <= 160',s+'.val().matches(/^[A-Za-z0-9_-]+$/)',...['__proto__','constructor','prototype'].map(x=>s+'.val() !== '+JSON.stringify(x))]);
function coordinate(shape,graph){return and([key(c(shape,'key')),or([v(shape,'domain')+" === 'ventas'",v(shape,'domain')+" === 'listas_materiales'"]),v(shape,'path')+" === 'sisventas/' + "+v(shape,'domain')+" + '/' + "+v(shape,'key'),v(graph,'schema')+' === 2',v(graph,'path')+' === '+v(shape,'path'),v(graph,'domain')+' === '+v(shape,'domain'),v(graph,'key')+' === '+v(shape,'key')]);}
function build(input,{projectionGate}={}){
 if(!input?.rules||Object.hasOwn(input.rules,ROOT))throw new Error('Expected a reviewed rules tree without shape grants');
 if(projectionGate!==undefined&&typeof projectionGate!=='function')throw new TypeError('Expected an offline projection compiler');
 const extra=projectionGate?projectionGate({post,operationId:"root.child('sv_purchase_commercial_active').val()"}):'false';
 if(typeof extra!=='string'||!extra.length||extra.trim()==='true')throw new TypeError('Unbound projection gate');
 // Older generic gateways can mint Graph version1 but do not reserve this new
 // namespace. Only the new trusted producer may mint the additional version.
 const authority=and(['auth != null','auth.token.svPurchaseCommercialSourceShapeWriterVersion === 1',or([GraphWriter.maintained(2),extra])]);
 const source=post+'.child('+v('newData','path')+')',oldSource="root.child("+v('data','path')+')';
 const sourceRevision='('+c(source,'_svReadRevision')+'.exists() ? '+v(source,'_svReadRevision')+' : 0)';
 const common=and([coordinate('newData',afterGraph),v('newData','sourceHash')+' === '+v(afterGraph,'sourceHash'),v('newData','sourceRevision')+' === '+sourceRevision,source+'.exists()']);
 const deleteGate=and(['data.exists()',coordinate('data',beforeGraph),or(['!'+afterGraph+'.exists()',v(afterGraph,'path')+' === '+v('data','path')]),oldSource+'.exists()']);
 const sales=and([v('newData','domain')+" === 'ventas'",N.integer(c('newData','itemsCount'),1,1000),v('newData','costPolicy')+" === 'sale-cost-micro-v1'",N.integer(c('newData','canonicalCostMicro')),'!'+c('newData','sourcesCount')+'.exists()','!'+c('newData','sourcesDense')+'.exists()']);
 const lists=and([v('newData','domain')+" === 'listas_materiales'",N.integer(c('newData','itemsCount'),0,1000),or([v(source,'origen')+" === 'stock_paraguay'",v('newData','itemsCount')+' > 0']),'!'+c('newData','costPolicy')+'.exists()','!'+c('newData','canonicalCostMicro')+'.exists()',v('newData','sourcesDense')+' === true',or([and([v(source,'origen')+" === 'conjunta'",N.integer(c('newData','sourcesCount'),1,20)]),and([v(source,'origen')+" !== 'conjunta'",v('newData','sourcesCount')+' === 0'])])]);
 const node={'.read':false,'.write':and(['$shapeKey.matches(/^[a-f0-9]{64}$/)',authority,or([and(['newData.exists()',common]),and(['!newData.exists()',or(['!data.exists()',deleteGate])])])]),
  '.validate':and(["newData.hasChildren(['schema','domain','key','path','sourceHash','sourceRevision','dense','itemsCount'])",v('newData','schema')+' === 1',v('newData','dense')+' === true',or([sales,lists])]),
  schema:{'.validate':'newData.val() === 1'},domain:{'.validate':"newData.val() === 'ventas' || newData.val() === 'listas_materiales'"},key:{'.validate':key('newData')},path:{'.validate':'newData.isString()'},
  sourceHash:{'.validate':'newData.isString() && newData.val().matches(/^[a-f0-9]{64}$/)'},sourceRevision:{'.validate':N.integer('newData')},dense:{'.validate':'newData.val() === true'},itemsCount:{'.validate':N.integer('newData',0,1000)},
  costPolicy:{'.validate':"newData.val() === 'sale-cost-micro-v1'"},canonicalCostMicro:{'.validate':N.integer('newData')},sourcesDense:{'.validate':'newData.val() === true'},sourcesCount:{'.validate':N.integer('newData',0,20)},'$other':{'.validate':false}};
 const output=structuredClone(input);output.rules[ROOT]={'.read':false,'.write':false,$shapeKey:node};return output;
}
module.exports=Object.freeze({ROOT,build,coordinate});

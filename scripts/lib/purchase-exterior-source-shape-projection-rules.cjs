'use strict';
// Offline composition only. The namespace separately requires the private
// SourceShape writer flag on every branch, including no-op deletions.
function create({sdk1,commercial,schema4}){
 for(const compiler of [sdk1,commercial,schema4])if(typeof compiler!=='function')throw new TypeError('Expected all reviewed projection compilers');
 return ({post,depth=2})=>{
  if(typeof post!=='string'||!post.length||!Number.isInteger(depth)||depth<1)throw new TypeError('Invalid snapshot context');
  const clauses=[sdk1({post,operationId:'auth.token.svPurchaseProjectionOperationId',depth}),commercial({post,operationId:'auth.token.svPurchaseCommercialProjectionOperationId',depth}),schema4({post,operationId:'auth.token.svPurchaseCommercialProjectionOperationId',depth})];
  for(const clause of clauses)if(typeof clause!=='string'||!clause.length||clause.trim()==='true')throw new TypeError('Unbound projection compiler');
  return '('+clauses.map(x=>'('+x+')').join(' || ')+')';
 };
}
module.exports={create};

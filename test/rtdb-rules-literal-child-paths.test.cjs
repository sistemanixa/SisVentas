'use strict';const test=require('node:test'),a=require('node:assert/strict'),Fold=require('../scripts/lib/rtdb-rules-literal-child-paths.cjs');
test('only literal child paths join; dynamic children, regexes and conditions are preserved',()=>{
 const input="auth.uid === 'u' && root.child('a').child('b/c').child('d').val() === 3 && root.child(key).child('x').val() === 'ok' && value.matches(/child\\('a'\\)/)";
 const r=Fold.expression(input);a.equal(r.chains,1);a.equal(r.expression,input.replace(".child('a').child('b/c').child('d')",".child('a/b/c/d')"));
 for(const s of ["root.child('').child('a')","root.child('/a').child('b')","root.child('a//b').child('c')","root.child('a').child(dynamic)","root.child('.priority').child('a')"])a.equal(Fold.expression(s).expression,s);
});
test('joined paths resolve identically through objects, missing nodes, null and scalar parents',()=>{
 const snap=value=>({child:p=>snap(p.split('/').reduce((n,k)=>n&&typeof n==='object'&&Object.hasOwn(n,k)?n[k]:null,value)),val:()=>value??null,exists:()=>value!==null&&value!==undefined});
 for(const value of [null,0,false,'scalar',{}, {a:null},{a:{b:0}},{a:{b:false}},{a:{b:{c:3}}}])for(const p of ['a','a/b'])for(const q of ['b','c','c/d']){const r=snap(value);a.deepEqual(r.child(p).child(q).val(),r.child(p+'/'+q).val());a.equal(r.child(p).child(q).exists(),r.child(p+'/'+q).exists());}
});
test('non-expression data and non-string rules remain byte-identical; folding is idempotent',()=>{
 const input={rules:{'.read':false,x:{'.write':"root.child('a').child('b').exists()",'.validate':true}},metadata:{value:"root.child('a').child('b')"}},r=Fold.build(input);a.deepEqual(r.rules.metadata,input.metadata);a.equal(r.rules.rules['.read'],false);a.equal(r.rules.rules.x['.validate'],true);a.equal(r.report.chains,1);a.deepEqual(Fold.build(r.rules).rules,r.rules);a.equal(input.rules.x['.write'],"root.child('a').child('b').exists()");
});

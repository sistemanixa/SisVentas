'use strict';
// RTDB child('a').child('b') and child('a/b') address the same snapshot.
// Only literal, non-empty, ordinary path components are joined. No expressions,
// grants, operators, conditions, wildcards, regexes or non-expression nodes change.
const Compact=require('./rtdb-rules-expression-compact.cjs');
function expression(source){
 const t=Compact.tokens(source,true),edits=[];
 const literal=token=>token?.kind==='string'&&/^['"][A-Za-z0-9_/-]+['"]$/.test(token.text)&&token.text[0]===token.text.at(-1)&&!token.text.slice(1,-1).split('/').some(s=>!s);
 for(let i=0;i<t.length;i++){
  if(t[i]?.text!=='.'||t[i+1]?.text!=='child'||t[i+2]?.text!=='('||!literal(t[i+3])||t[i+4]?.text!==')')continue;
  const paths=[t[i+3].text.slice(1,-1)];let end=i+5;
  while(t[end]?.text==='.'&&t[end+1]?.text==='child'&&t[end+2]?.text==='('&&literal(t[end+3])&&t[end+4]?.text===')'){paths.push(t[end+3].text.slice(1,-1));end+=5;}
  if(paths.length>1){edits.push({start:t[i].start,end:t[end-1].end,text:".child('"+paths.join('/')+"')"});i=end-1;}
 }
 let result=source;for(const e of edits.reverse())result=result.slice(0,e.start)+e.text+result.slice(e.end);
 return{expression:result,chains:edits.length};
}
function build(input){const out=structuredClone(input);let expressions=0,chains=0;const rows=[];function walk(n,p=[]){for(const[k,v]of Object.entries(n)){if(['.read','.write','.validate'].includes(k)&&typeof v==='string'){const r=expression(v);if(r.chains){n[k]=r.expression;expressions++;chains+=r.chains;rows.push(p.concat(k).join('/'));}}else if(v&&typeof v==='object')walk(v,p.concat(k));}}walk(out.rules);return{rules:out,report:{expressions,chains,paths:rows}};}
module.exports=Object.freeze({expression,build});

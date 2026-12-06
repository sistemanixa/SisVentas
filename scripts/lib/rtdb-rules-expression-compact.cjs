'use strict';
// Final artifact formatting only. Never changes a generator, source pin or rule.
const {rebaseSnapshots}=require('./purchase-exterior-closed-legacy-invariant-rules.cjs');
const fields=new Set(['.read','.write','.validate']);
const operators=['===','!==','>>>','<<=','>>=','**=','...','==','!=','<=','>=','&&','||','??','++','--','+=','-=','*=','/=','%=','<<','>>','&=','|=','^=','=>','?.','**'];
const opSet=new Set(operators),wordChar=c=>!!c&&/[A-Za-z0-9_$]/.test(c);
function tokens(source,positions=false){
 if(typeof source!=='string')throw Error('Rules expression must be a string');
 const out=[];let i=0,regexAllowed=true;
 const emit=(kind,start)=>out.push(positions?{kind,text:source.slice(start,i),start,end:i}:{kind,text:source.slice(start,i)});
 while(i<source.length){
  const ch=source[i],next=source[i+1];if(/\s/.test(ch)){i++;continue;}const start=i;
  if(ch==='"'||ch==="'"){const quote=ch;i++;let ended=false;while(i<source.length){if(source[i]==='\\'){i+=2;continue;}if(source[i++]===quote){ended=true;break;}}if(!ended)throw Error('Unclosed string');emit('string',start);regexAllowed=false;continue;}
  if(ch==='/'&&next==='/'){i=source.indexOf('\n',i+2);if(i<0)i=source.length;emit('line-comment',start);continue;}
  if(ch==='/'&&next==='*'){const end=source.indexOf('*/',i+2);if(end<0)throw Error('Unclosed comment');i=end+2;emit('block-comment',start);continue;}
  if(ch==='/'&&regexAllowed){i++;let bracket=false,ended=false;while(i<source.length){const value=source[i++];if(value==='\\'){i++;continue;}if(value==='[')bracket=true;else if(value===']')bracket=false;else if(value==='/'&&!bracket){ended=true;break;}}if(!ended)throw Error('Unclosed regex');while(i<source.length&&/[A-Za-z]/.test(source[i]))i++;emit('regex',start);regexAllowed=false;continue;}
  if(/[A-Za-z_$]/.test(ch)){i++;while(i<source.length&&/[A-Za-z0-9_$]/.test(source[i]))i++;const text=source.slice(start,i);if(['return','throw','break','continue','yield','await'].includes(text))throw Error('Statement keyword is not a Rules expression');emit('word',start);regexAllowed=['typeof','void','delete','in','instanceof','new'].includes(text);continue;}
  if(/[0-9]/.test(ch)||ch==='.'&&/[0-9]/.test(next||'')){const number=/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/.exec(source.slice(i));i+=number[0].length;emit('number',start);regexAllowed=false;continue;}
  if(ch.charCodeAt(0)===96||ch===';')throw Error('Unsupported statement or template in Rules expression');
  const op=operators.find(op=>source.startsWith(op,i));if(op){i+=op.length;emit('punct',start);regexAllowed=true;continue;}
  if(!/[(){}\[\].,?:+\-*/%!=<>&|^~]/.test(ch))throw Error('Unsupported character in Rules expression');i++;emit('punct',start);regexAllowed=![')',']','.'].includes(ch);
 }
 return out;
}
function separator(previous,next){
 if(!previous)return '';if(previous.kind==='line-comment')return '\n';
 const left=previous.text.at(-1),right=next.text[0];
 if(wordChar(left)&&wordChar(right))return ' ';
 if(previous.kind==='regex'&&next.kind==='word')return ' ';
 if(previous.kind==='number'&&right==='.'||left==='.'&&next.kind==='number')return ' ';
 if(left==='/'&&(right==='/'||right==='*'))return ' ';
 if(previous.kind==='punct'&&next.kind==='punct'&&(opSet.has(previous.text+next.text)||opSet.has(left+right)))return ' ';
 return '';
}
function compactExpression(source){
 if(rebaseSnapshots(source,0)!==source)throw Error('Source lexer identity failed');
 const before=tokens(source,true);if(!before.length)throw Error('Empty Rules expression');const pieces=[];let previous;
 for(const token of before){const gap=previous?source.slice(previous.end,token.start):source.slice(0,token.start);if(!/^\s*$/.test(gap))throw Error('Lexer skipped non-whitespace');pieces.push(previous&&gap.length?separator(previous,token):'',token.text);previous=token;}
 const expression=pieces.join(''),after=tokens(expression);
 if(before.length!==after.length||before.some((token,index)=>token.kind!==after[index].kind||token.text!==after[index].text))throw Error('Compaction changed token stream');
 return{expression,tokenCount:before.length,beforeBytes:Buffer.byteLength(source),afterBytes:Buffer.byteLength(expression)};
}
function sameRemainder(before,after){
 if(!before||!after||typeof before!=='object'||typeof after!=='object'||Array.isArray(before)!==Array.isArray(after))throw Error('Rules structure changed');
 const a=Object.keys(before),b=Object.keys(after);if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Rules keys changed');
 for(const key of a){const old=before[key],next=after[key];if(fields.has(key)&&typeof old==='string'){if(typeof next!=='string')throw Error('Expression type changed');continue;}
  if(!key.startsWith('.')&&old&&typeof old==='object')sameRemainder(old,next);else if(JSON.stringify(old)!==JSON.stringify(next))throw Error('Non-expression content changed');
 }
}
function compactRules(input,{onProgress}={}){
 if(!input?.rules||typeof input.rules!=='object'||Array.isArray(input.rules))throw Error('Parsed Rules document required');
 const output=structuredClone(input),cache=new Map(),started=Date.now();let count=0,unique=0,beforeBytes=0,afterBytes=0,tokenCount=0;
 function walk(node){for(const [name,value]of Object.entries(node)){
  if(fields.has(name)){if(typeof value==='boolean')continue;if(typeof value!=='string')throw Error('Unexpected Rules expression type');let result=cache.get(value);if(!result){result=compactExpression(value);cache.set(value,result);unique++;}node[name]=result.expression;count++;beforeBytes+=result.beforeBytes;afterBytes+=result.afterBytes;tokenCount+=result.tokenCount;if(count%500===0&&onProgress)onProgress({expressions:count,unique,elapsedMs:Date.now()-started});}
  else if(!name.startsWith('.')&&value&&typeof value==='object')walk(value);
 }}
 walk(output.rules);sameRemainder(input.rules,output.rules);
 for(const key of new Set([...Object.keys(input),...Object.keys(output)]))if(key!=='rules'&&JSON.stringify(input[key])!==JSON.stringify(output[key]))throw Error('Outside Rules document changed');
 return{rules:output,report:{expressions:count,uniqueExpressions:unique,tokensVerified:tokenCount,expressionBytesBefore:beforeBytes,expressionBytesAfter:afterBytes,savedExpressionBytes:beforeBytes-afterBytes,canonicalBytesBefore:Buffer.byteLength(JSON.stringify(input)),canonicalBytesAfter:Buffer.byteLength(JSON.stringify(output)),tokenStreamsIdentical:true,nonExpressionTreeIdentical:true,elapsedMs:Date.now()-started}};
}
if(require.main===module){const fs=require('node:fs'),crypto=require('node:crypto'),[inputFile,outputFile]=process.argv.slice(2);if(!inputFile||!outputFile)throw Error('Explicit input and NEW output paths required');const bytes=fs.readFileSync(inputFile),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),before=sha(bytes);if(fs.existsSync(outputFile))throw Error('Refuse overwrite');const result=compactRules(JSON.parse(bytes),{onProgress:p=>console.log(JSON.stringify({event:'rules_compaction_progress',...p}))}),encoded=JSON.stringify(result.rules);if(sha(fs.readFileSync(inputFile))!==before)throw Error('Input changed');fs.writeFileSync(outputFile,encoded,{flag:'wx'});console.log(JSON.stringify({event:'rules_compaction_complete',...result.report,inputFileBytes:bytes.length,outputFileBytes:Buffer.byteLength(encoded),inputSHA256:before,outputSHA256:sha(encoded),inputUnchanged:true}));}
module.exports=Object.freeze({tokens,compactExpression,compactRules,sameRemainder});

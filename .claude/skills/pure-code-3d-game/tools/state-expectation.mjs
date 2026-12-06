const blocked = new Set(['__proto__','constructor','prototype']);
const numeric = new Set(['gt','gte','lt','lte']);
export function readPointer(obj,pointer){
 if(typeof pointer!=='string'||pointer.length>256||!pointer.startsWith('/')||/~(?![01])/.test(pointer))throw Error('invalid state pointer');
 const keys=pointer.slice(1).split('/').map(x=>x.replaceAll('~1','/').replaceAll('~0','~'));
 if(keys.some(key=>blocked.has(key)))throw Error('unsafe state pointer');
 for(const key of keys){
  if(obj===null||typeof obj!=='object'||!Object.hasOwn(obj,key))return {found:false};
  obj=obj[key];
 }
 return {found:true,value:obj};
}
export function validateStateExpectation(test){
 if(!test||typeof test!=='object'||Array.isArray(test))throw Error('invalid expectation');
 readPointer(null,test.pointer);
 if(!['eq','ne',...numeric].includes(test.op)||!Object.hasOwn(test,'value')||
    !(test.value===null||['boolean','string'].includes(typeof test.value)||Number.isFinite(test.value)))throw Error('invalid comparison');
 if(numeric.has(test.op)&&!Number.isFinite(test.value))throw Error('numeric expectation requires a finite number');
 if(test.changed!==undefined&&typeof test.changed!=='boolean')throw Error('invalid changed flag');
 return test;
}
export function checkState(test,state,prior){
 const current=readPointer(state,test.pointer), before=readPointer(prior,test.pointer);
 const n=current.value, expected=test.value; let match=false;
 if(current.found){
  if(test.op==='eq')match=n===expected;
  else if(test.op==='ne')match=(n===null||['number','string','boolean'].includes(typeof n))&&n!==expected;
  else if(Number.isFinite(n)&&Number.isFinite(expected)){
   match={gt:n>expected,gte:n>=expected,lt:n<expected,lte:n<=expected}[test.op]===true;
  }
 }
 const changed=before.found&&current.found&&!Object.is(before.value,n)&&
   (n===null||['number','string','boolean'].includes(typeof n))&&
   (before.value===null||['number','string','boolean'].includes(typeof before.value));
 return {pointer:test.pointer,op:test.op,expected,before:before.value??null,actual:n??null,found:current.found,changed,pass:match&&(!test.changed||changed)};
}


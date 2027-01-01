const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const code=fs.readFileSync("providers/arcana.js","utf8");
const primary="https://www.goodshort.com",alias="https://goodshort.com",path="/drama/sample";
function run(responses){
  const calls=[];
  let now=1;
  const context={module:{exports:{}},Date:{now:()=>now},fetch:async(url,opt)=>{
    assert.equal(opt.redirect,"manual");
    assert.equal(opt.credentials,"omit");
    assert.equal(opt.headers,undefined);
    calls.push(url);
    const [status,loc]=responses.shift();
    return new Response("",{status,headers:loc?{location:loc}:{}});
  }};
  vm.runInNewContext(code,context);
  return {get:context.publisherPage,calls,tick:()=>{now+=600001}};
}
test("same path on approved publisher alias is reused for ten minutes",async()=>{
  const {get,calls,tick}=run([[301,alias+path],[200],[200],[200]]);
  await get(primary+path);
  await get(primary+"/drama/b");
  tick();
  await get(primary+path);
  assert.deepEqual(calls,[primary+path,alias+path,alias+"/drama/b",primary+path]);
});
test("never forward a denied, untrusted, temporary, rewritten or credential-bearing request",async()=>{
  for(const [status,dest] of [[403],[429],[302,alias+path],[301,alias+"/other"],[308,"https://goodshort.com.example"+path],[301,"http://goodshort.com"+path],[301,alias+path+"?x=1"]]){
    const {get,calls}=run([[status,dest]]);
    await assert.rejects(get(primary+path));
    assert.equal(calls.length,1);
  }
  const {get,calls}=run([]);
  await assert.rejects(get(primary+path+"?session=not-real"));
  await assert.rejects(get("https://other.invalid"+path));
  assert.equal(calls.length,0);
});
test("redirect loops and failed destinations never become preferred",async()=>{
  const {get,calls}=run([[308,alias+path],[301,primary+path],[301,alias+path],[503],[200]]);
  await assert.rejects(get(primary+path));
  await assert.rejects(get(primary+path));
  await get(primary+path);
  assert.deepEqual(calls,[primary+path,alias+path,primary+path,alias+path,primary+path]);
});

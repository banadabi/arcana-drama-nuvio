import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,mkdir,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {json,readShelf,publishPages,pageFile,PAGE_SIZE} from "../tools/pages.mjs";
import {crawl,makeMeta} from "../tools/crawl.mjs";
import js from "../providers/arcana.js";

async function temp(t) {
  const dir=await mkdtemp(join(tmpdir(),"arcana-pages-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,"meta/series"),{recursive:true});
  return dir;
}
const id="adn-example";
const cards=n=>Array.from({length:n},(_,i)=>({id:id+"-"+i,name:"Title "+i}));
test("Nuvio offsets include partial last page and an explicit empty end",async t=>{
  const dir=await temp(t);
  for (const total of [1,24,25,48,251,1001]) {
    await publishPages(dir,id,cards(total));
    assert.deepEqual(await readShelf(dir,id),cards(total));
    assert.deepEqual(await json(pageFile(dir,id,total)),{metas:[]});
    if(total>PAGE_SIZE)assert.equal((await json(pageFile(dir,id,PAGE_SIZE))).metas[0].id,id+"-24");
  }
});
function mock() {
  return {
    LABELS:{example:"Example"},validKey:js.validKey,
    catalogPage:async (_source,page)=>({
      items:[1,2,3].map(i=>({key:String((page-1)*3+i),title:"T"+page+i})),
      more:page<15
    }),
    catalogDetail:async (_source,item)=>({...item,rows:[{s:1,e:1},{s:1,e:3}]})
  };
}
test("refresh resumes after a time slice, rotates old episodes and keeps existing ids",async t=>{
  const dir=await temp(t),provider=mock();
  await publishPages(dir,id,cards(1));
  const run=opts=>crawl({provider,source:"example",dir,...opts});
  let clock=0;
  await run({budget:12,now:()=>clock++});
  const state=await json(join(dir,"progress",id+".json"));
  assert.ok(state.page>1 || state.index>0);
  await run();
  assert.equal((await readShelf(dir,id)).length,46);
  provider.catalogDetail=async (_,v)=>({...v,rows:[{s:1,e:1},{s:1,e:5}]});
  await run();
  const meta=(await json(join(dir,"meta/series",id+"-23.json"))).meta;
  assert.deepEqual(meta.videos.map(x=>x.id),[id+"-23:1:1",id+"-23:1:5"]);
  const prior=await readShelf(dir,id);
  provider.catalogPage=async()=>{throw Error("offline")};
  await run();
  assert.deepEqual(await readShelf(dir,id),prior);
});
test("a duplicate page or repeated cursor stops without persisting opaque data",async t=>{
  const dir=await temp(t),provider=mock();
  await publishPages(dir,id,cards(1));
  let calls=0;
  provider.catalogPage=async()=>({items:[{key:String(++calls),title:"T"}],more:true,cursor:"temporary"});
  await crawl({provider,dir,source:"example"});
  assert.equal(calls,2);
  assert.ok(!(await readFile(join(dir,"progress",id+".json"),"utf8")).includes("temporary"));
  provider.catalogPage=async()=>{calls++;return {items:[{key:"1",title:"T"}],more:true}};
  await crawl({provider,dir,source:"example"});
  assert.equal(calls,4);
});
test("old cards survive a hold and publisher retry timing is respected",async t=>{
  const dir=await temp(t),provider=mock();
  await publishPages(dir,id,cards(3));
  let calls=0;
  provider.catalogPage=async()=>{calls++;throw Object.assign(Error(),{stop:true,retryAt:500})};
  for(let i=0;i<2;i++)await crawl({provider,dir,source:"example",now:()=>1});
  assert.equal(calls,1);
  assert.deepEqual(await readShelf(dir,id),cards(3));
});
test("episode count has no fixed upper bound and sparse numbers are preserved",()=>{
  const v=makeMeta(id,"Example",{title:"Example",key:"sample",rows:[1,10001,10001].map(e=>({s:1,e}))});
  assert.deepEqual(v.meta.videos.map(x=>x.episode),[1,10001]);
  assert.equal(js.parseId("adn-any-51:1:10001").e,10001);
});
test("Firestore continues beyond 300 episodes and rejects a repeated token",async()=>{
  const original=global.fetch;
  try {
    let calls=0;
    global.fetch=async url=>{
      const i=++calls;
      assert.equal(url.includes("pageToken=next"),i%2===0);
      return Response.json({documents:[{fields:{isFree:{booleanValue:true},isFreeWeb:{booleanValue:true},position:{integerValue:String(i)},videoUrl:{stringValue:"https://cdn.my-muse.ai/sample"}}}],nextPageToken:i===2?undefined:"next"});
    };
    assert.deepEqual((await js.episodes("muse","valid")).map(r=>r.e),[1,2]);
    await assert.rejects(js.episodes("muse","valid"),/Repeated/);
  } finally {global.fetch=original}
});
test("published summary counts every card and every season across skip pages",async()=>{
  const {summary}=await import("../tools/summary.mjs");
  const addon=await json("catalog/manifest.json");
  const totals=await summary("catalog",addon);
  assert.deepEqual(totals,await json("catalog/summary.json"));
  for (const {id} of addon.catalogs) {
    let skip=0;
    while(true) {
      const {metas}=await json(pageFile("catalog",id,skip));
      assert(metas.length<=PAGE_SIZE);
      if(!metas.length)break;
      skip+=metas.length;
    }
    assert(skip>0);
  }
});
test("AnyShort follows the next episode page beyond ten requests",async()=>{
  const original=global.fetch;
  const api=(await import('node:module')).createRequire(import.meta.url);
  delete api.cache[api.resolve('../providers/arcana.js')];
  const fresh=api('../providers/arcana.js');
  try {
    global.fetch=async url=>{
      if(url.endsWith('/auth/session'))return Response.json({data:{access_token:'fixture'}});
      const offset=Number(new URL(url).searchParams.get('offset'));
      return Response.json({page:{offset,has_more:offset<12},data:[{locked:false,has_streams:true,episode_no:offset+1,episode_id:offset+1}]});
    };
    assert.equal((await fresh.episodes('any','123')).length,13);
  } finally {global.fetch=original}
});

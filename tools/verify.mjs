import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import vm from "node:vm";
import {sourceIds} from "./rails.mjs";
import {readShelf} from "./pages.mjs";
const origin="https://raw.githubusercontent.com/banadabi/arcana-drama-nuvio/main/";
async function verified(file) {
  const res=await fetch(origin+file,{signal:AbortSignal.timeout(20000)});
  assert.equal(res.status,200,file);
  const text=await res.text();
  assert.equal(createHash("sha256").update(text).digest("hex"),createHash("sha256").update(await readFile(file)).digest("hex"),file);
  return file.endsWith(".json")?JSON.parse(text):text;
}
const repo=await verified("manifest.json"), addon=await verified("catalog/manifest.json");
assert.equal(repo.version,addon.version);
const source=await verified("providers/arcana.js");
const context={module:{exports:{}},fetch:(u,o)=>fetch(u,{...o,signal:AbortSignal.timeout(20000)})};
vm.runInNewContext(source,context,{timeout:1000});
const {getStreams}=context.module.exports;
const ids=new Set();
let count=0;
for (const row of addon.catalogs) {
  assert(row.extra.some(e=>e.name==="skip" && !e.isRequired));
  const metas=await readShelf("catalog",row.id,verified);
  assert(metas.length);
  if(!sourceIds.has(row.id)) {console.log(row.id,metas.length);continue;}
  let firstEpisode;
  const sample=process.argv.includes("--all")?metas:metas.filter((m,i)=>i===0 || i===metas.length-1 || i===24);
  for (let i=0;i<sample.length;i+=3) {
    await Promise.all(sample.slice(i,i+3).map(async card=>{
      assert(!ids.has(card.id));
      ids.add(card.id);
      const {meta}=await verified("catalog/meta/series/"+card.id+".json");
      assert.equal(meta.id,card.id);assert(meta.videos.length>0);
      if(card.id===metas[0].id)firstEpisode=meta.videos[0];
      count+=meta.videos.length;
    }));
  }
  if(process.argv.includes("--playback")){
    const [item]=await getStreams(firstEpisode.id,"tv",firstEpisode.season,firstEpisode.episode);
    assert(item,row.id);
    const res=await fetch(item.url,{headers:{...item.headers,Range:"bytes=0-1023"},signal:AbortSignal.timeout(18000)});
    assert(res.ok,row.id+" HTTP "+res.status);
    const reader=res.body.getReader();
    const bytes=Buffer.from((await reader.read()).value);
    await reader.cancel();
    assert(bytes.subarray(0,7).toString()==="#EXTM3U" || bytes.subarray(4,8).toString()==="ftyp",row.id);
  }
  console.log(row.id,metas.length);
}
console.log(repo.version,ids.size,"verified series",count,"verified episodes");

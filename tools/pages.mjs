import {mkdir, readFile, writeFile, readdir, unlink} from "node:fs/promises";
import {join} from "node:path";
import assert from "node:assert/strict";

export const PAGE_SIZE=24;
export const json=async path=>JSON.parse(await readFile(path,"utf8"));
export async function write(path,data,pretty=true) {
  const text=JSON.stringify(data,null,pretty?2:0)+"\n";
  try { if(await readFile(path,"utf8")===text) return; }
  catch(e) { if(e.code!=="ENOENT") throw e; }
  await writeFile(path,text);
}
export function pageFile(dir,id,skip=0) {
  assert(/^adn-[a-z]+(?:-[a-z]+)*$/.test(id) && Number.isSafeInteger(skip) && skip>=0);
  return join(dir,"catalog/series",skip?id+"/skip="+skip+".json":id+".json");
}
export async function readShelf(dir,id,load=json) {
  const cards=[], ids=new Set();
  while(true) {
    const {metas}=await load(pageFile(dir,id,cards.length));
    assert(Array.isArray(metas));
    if(!metas.length)break;
    for(const card of metas){
      assert(/^adn-[a-z]+-/.test(card.id) && /^[A-Za-z0-9_-]+$/.test(card.id) && !ids.has(card.id),"Invalid or duplicate card");
      ids.add(card.id);
      cards.push(card);
    }
  }
  return cards;
}
export async function publishPages(dir,id,cards) {
  assert(cards.length>0 && new Set(cards.map(c=>c.id)).size===cards.length);
  const folder=join(dir,"catalog/series",id);
  await mkdir(folder,{recursive:true});
  const keep=new Set();
  // A smaller page keeps the first request light on the MiniDiziİzle shelf.
  const size=id==="adn-mini"?12:PAGE_SIZE;
  for(let skip=0;skip<cards.length;skip+=size) {
    await write(pageFile(dir,id,skip),{metas:cards.slice(skip,skip+size)});
    keep.add(skip);
  }
  // Nuvio increments the offset by the number of records actually returned.
  await write(pageFile(dir,id,cards.length),{metas:[]});
  keep.add(cards.length);
  for(const name of await readdir(folder)) {
    const offset=/^skip=(\d+)\.json$/.exec(name);
    if(offset && !keep.has(+offset[1]))await unlink(join(folder,name));
  }
}

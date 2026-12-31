import fs from "node:fs/promises";
import assert from "node:assert/strict";
import provider from "../providers/arcana.js";
const {NAME,LABELS,discover,episodes,validKey}=provider;
const root="https://raw.githubusercontent.com/banadabi/arcana-drama-nuvio/main/";
const version="1.3.0";
const repository={id:"arcanaDramaNuvio",name:NAME,description:"Kısa diziler için bölüm kaynakları. Arcana Drama Nuvio kataloğu ile kullanın.",version,author:"ArcanaDrama",
  scrapers:[{id:"arcanaDramaNuvio",name:NAME,description:"Kısa dizi bölümleri",version,author:"ArcanaDrama",filename:root+"providers/arcana.js",supportedTypes:["series","tv"],formats:["mp4","hls"],enabled:true}]};
const addon={id:"org.banadabi.arcanadramanuvio",name:NAME,version,description:"Kısa dizi rafları. Video için Arcana Drama Nuvio JavaScript eklentisini de kurun.",
  resources:["catalog","meta"],types:["series"],idPrefixes:["adn-"],catalogs:[]};
const file=async (name,data)=>fs.writeFile(name,JSON.stringify(data,null,2)+"\n");
const output="catalog";
await fs.mkdir(output+"/catalog/series",{recursive:true});
await fs.mkdir(output+"/meta/series",{recursive:true});
// Keep previously installed metadata routes intact for favourites and watch history.
const active=new Set();
const results=await Promise.all(Object.entries(LABELS).map(async ([source,label])=>{
  const id="adn-"+source;
  const metas=[];
  if (process.argv.includes("--only-new")) {
    try {
      const old=JSON.parse(await fs.readFile(output+"/catalog/series/"+id+".json","utf8"));
      if (old.metas?.length) {
        for (const card of old.metas) active.add(card.id);
        return {type:"series",id,name:"(Arcana Drama) "+label};
      }
    } catch (err) { if (err.code!=="ENOENT") throw err; }
  }
  const listed=await discover(source);
  for (const item of listed) {
    if (!validKey(item.key)|| !item.title || active.has(id+"-"+item.key)) continue;
    const uid=id+"-"+item.key;
    const rows=item.rows || await episodes(source,item.key);
    if (!rows.length || rows[0].e!==1) continue;
    if (["full","vakti","mini","any"].includes(source) && !(await provider.getStreams(uid,"series",1,1)).length) continue;
    const card={id:uid,type:"series",name:item.title.trim(),genres:[label],posterShape:"poster"};
    if (/^https:\/\/[a-z0-9.-]+\/[^?#\s]+$/i.test(item.poster||"")) card.poster=item.poster;
    const videos=rows.map(r=>({id:uid+":"+r.s+":"+r.e,season:r.s,episode:r.e,number:r.e,
      title:r.e+". Bölüm"}));
    active.add(uid);
    console.log(source,uid.slice(0,17),videos.length);
    await file(output+"/meta/series/"+uid+".json",{meta:{...card,videos}});
    metas.push(card);
    if (metas.length===12) break;
    await new Promise(resolve=>setTimeout(resolve,280));
  }
  assert(metas.length>0,source+" has no playable rows");
  await file(output+"/catalog/series/"+id+".json",{metas});
  return {type:"series",id,name:"(Arcana Drama) "+label};
}));
addon.catalogs=results;
await file("manifest.json",repository);
await file("catalog/manifest.json",addon);
console.log("series",active.size);

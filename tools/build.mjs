import fs from "node:fs/promises";
import assert from "node:assert/strict";
import provider from "../providers/arcana.js";
import {AsyncLocalStorage} from "node:async_hooks";
import {setTimeout as pause} from "node:timers/promises";
import {generateRails} from "./rails.mjs";
import {crawl} from "./crawl.mjs";
import {write} from "./pages.mjs";
import {saveSummary} from "./summary.mjs";

const {NAME,LABELS}=provider;
const root="https://raw.githubusercontent.com/banadabi/arcana-drama-nuvio/main/";
const version="1.10.0";
const repository={id:"arcanaDramaNuvio",name:NAME,description:"Kısa diziler için bölüm kaynakları. Arcana Drama Nuvio kataloğu ile kullanın.",version,author:"ArcanaDrama",
  scrapers:[{id:"arcanaDramaNuvio",name:NAME,description:"Kısa dizi bölümleri",version,author:"ArcanaDrama",filename:root+"providers/arcana.js",supportedTypes:["series","tv"],formats:["mp4","hls"],enabled:true}]};
const addon={id:"org.banadabi.arcanadramanuvio",name:NAME,version,description:"Kısa dizi rafları. Video için Arcana Drama Nuvio JavaScript eklentisini de kurun.",
  resources:["catalog","meta"],types:["series"],idPrefixes:["adn-"],catalogs:[]};

const seconds=Number(process.env.REFRESH_SECONDS || Infinity);
assert(seconds>0);
const limit=new AsyncLocalStorage(), nativeFetch=globalThis.fetch;
globalThis.fetch=async (url,options)=>{
  const job=limit.getStore();
  if(!job)throw Error("Missing source scope");
  if(job.hold)throw job.hold;
  await pause(Math.max(0,job.next-Date.now()));
  job.next=Date.now()+job.interval;
  const res=await nativeFetch(url,{...options,signal:AbortSignal.timeout(18000)});
  if([401,403,429].includes(res.status)){
    const after=res.headers.get("retry-after") || "";
    const retryAt=/^\d+$/.test(after)?Date.now()+Number(after)*1000:Date.parse(after);
    job.hold=Object.assign(new Error("Publisher access restricted"),{stop:true,
      retryAt:Math.max(Date.now()+3600000,Number.isFinite(retryAt)?retryAt:0)});
    throw job.hold;
  }
  return res;
};
const output="catalog";
await fs.mkdir(output+"/meta/series",{recursive:true});
const selected=process.argv.find(arg=>arg.startsWith("--source="))?.slice(9);
if (selected)assert(Object.hasOwn(LABELS,selected));
const targets=selected?[selected]:Object.keys(LABELS);
const results=process.argv.includes("--views-only")?[]:await Promise.all(targets.map(async source=>{
  const stats=await limit.run({interval:source==="mini"?3100:source==="bamcle"?1600:950,next:0},()=>
    crawl({provider,source,dir:output,budget:seconds*1000}));
  console.log(JSON.stringify(stats));
  return stats;
}));
addon.catalogs=await generateRails(output);
await saveSummary(output,addon);
await write("manifest.json",repository);
await write(output+"/manifest.json",addon);
console.log("Published shelves",addon.catalogs.length);
if(results.length)assert(results.some(x=>x.updated>0),"No publisher could refresh any title");

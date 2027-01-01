import {classify} from "./rails.mjs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {mkdir} from "node:fs/promises";
import {json,write,readShelf,publishPages} from "./pages.mjs";

const poster=u=>typeof u==="string" && /^https:\/\/[a-z0-9.-]+\/[^?#&\s]+$/i.test(u)?u:undefined;
export function makeMeta(id,label,item) {
  if(!item?.title?.trim() || !item.rows?.length) return null;
  const uid=id+"-"+item.key;
  const card={id:uid,type:"series",name:item.title.trim(),genres:[label],posterShape:"poster"};
  if(poster(item.poster))card.poster=item.poster;
  const seen=new Set(), videos=[];
  for(const {s,e} of item.rows) {
    if(!Number.isSafeInteger(s)||!Number.isSafeInteger(e)||s<1||e<1)continue;
    const vid=uid+":"+s+":"+e;
    if(seen.has(vid)) continue;
    seen.add(vid);
    videos.push({id:vid,season:s,episode:e,number:e,title:e+". Bölüm"});
  }
  videos.sort((a,b)=>a.season-b.season||a.episode-b.episode);
  if(!videos.length) return null;
  return {card,meta:{...card,videos}};
}
export async function crawl({provider,source,dir="catalog",budget=Infinity,now=Date.now}) {
  const label=provider.LABELS[source], id="adn-"+source;
  const stateFile=join(dir,"progress",id+".json");
  const old=await readShelf(dir,id);
  const stored=new Map(old.map(c=>[c.id,c]));
  const previous=new Set(stored.keys());
  let state={page:1,index:0};
  try {state=await json(stateFile);}catch(e){if(e.code!=="ENOENT")throw e;}
  if(!Number.isSafeInteger(state.page)||state.page<1||!Number.isSafeInteger(state.index)||state.index<0)throw Error("Bad checkpoint");
  if (state.retryAt>now())return {source,count:old.length,updated:0,reason:"publisher hold"};
  let refresh=state.refresh || 0;
  // Only numeric catalogue IDs and public episode ordinals, never media URLs.
  const pending=new Map(source==="any" ? (state.missingEpisodes || []).filter(
    pair=>Array.isArray(pair) && pair.length===2 && Number.isSafeInteger(pair[0]) &&
      pair[0]>0 && Array.isArray(pair[1]) && pair[1].every(n=>Number.isSafeInteger(n)&&n>0)
  ) : []);
  const resuming=state.page>1 || state.index>0;
  // Keep the front and old episodes moving during the initial archive scan.
  const frontBudget=resuming?budget/10:budget/5;
  const rotateBudget=resuming?budget/16:budget/8;
  const start=now(), seen=new Set(), cursors=new Set(), pages=new Set();
  let processed=0, updated=0, errors=0, complete=false, reason="budget";
  async function processOne(item) {
    if(!provider.validKey(item.key) || item.excluded || seen.has(item.key)) return;
    seen.add(item.key);processed++;
    try {
      const data=await provider.catalogDetail(source,item);
      if(!data || !provider.validKey(data.key))return;
      const result=makeMeta(id,label,data);
      if(!result)return;
      const {meta}=result;
      const probe=["full","mini","any","vakti"].includes(source);
      const first=meta.videos[0];
      let streams=[];
      if(probe){
        streams=first.season===1 && first.episode===1
          ? await provider.probeFirst(source,data)
          : await provider.getStreams(first.id,"series",first.season,first.episode);
      }
      if(probe && !streams.length)return;
      const oldCard=stored.get(result.card.id);
      if(source==="any" && oldCard && /^[1-9]\d{0,15}$/.test(data.key) && Number.isSafeInteger(+data.key)){
        const prior=await json(join(dir,"meta/series",result.card.id+".json"));
        const open=new Set(meta.videos.map(v=>v.episode));
        const missing=new Set(pending.get(+data.key)||[]);
        for(const v of prior.meta.videos)if(!open.has(v.episode))missing.add(v.episode);
        for(const n of open)missing.delete(n);
        pending.delete(+data.key);
        if(missing.size)pending.set(+data.key,[...missing].sort((a,b)=>a-b));
      }
      const card=classify(source,{...result.card,genres:oldCard?.genres || result.card.genres},data,streams);
      meta.genres=card.genres;
      await write(join(dir,"meta/series",card.id+".json"),{meta},false);
      stored.set(card.id,card);
      updated++;
    } catch(e) {
      if(e.path || e.code==="ERR_ASSERTION")throw e;
      errors++;
      if(e.stop || (errors>=5 && !updated)) throw e;
    }
  }
  try {
    const firestore=source==="muse" || source==="my";
    if (firestore) {
      for(const item of await provider.recentSeries(source)) {
        if(now()-start>=frontBudget)break;
        await processOne(item);
      }
    }
    let page=1,cursor;
    while(now()-start<budget) {
      let result;
      try { result=await provider.catalogPage(source,page,cursor); }
      catch(e) {
        if (page>1 && e.status===404) { complete=true; reason="end"; break; }
        throw e;
      }
      if(!Array.isArray(result.items))throw Error("Invalid page");
      const signature=createHash("sha256").update(JSON.stringify(result.items.map(i=>i.key))).digest("hex");
      if(!result.items.length || pages.has(signature) || (result.cursor && cursors.has(result.cursor))) {
        if(page===1)throw Error("Empty first page");
        complete=true;reason="end or repeated page";break;
      }
      pages.add(signature);
      if(result.cursor)cursors.add(result.cursor);
      // Refresh the front on every pass. Reserve the rest of this run for the archive.
      if(!firestore && page===1 && (state.page>1 || state.index>0)) {
        for (const item of result.items) {
          if(now()-start>=frontBudget)break;
          await processOne(item);
        }
      }
      // A separate rotating pass finds new episodes even on shows far back in the archive.
      if(page===1 && Number.isFinite(budget) && old.length) {
        const deadline=now()+rotateBudget;
        // Use a portion of the normal refresh window. Never request unknown
        // media IDs directly or synthesize an episode omitted by the publisher.
        if(source==="any" && pending.size){
          const retryDeadline=now()+rotateBudget/4;
          for(const [number,episodes] of [...pending]){
            if(now()>=retryDeadline || now()>=deadline)break;
            const key=String(number), card=stored.get(id+"-"+key);
            if(!card || seen.has(key))continue;
            pending.delete(number);
            pending.set(number,episodes);
            await processOne({key,title:card.name,poster:card.poster});
          }
        }
        const sorted=[...old].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
        for (let n=0;n<sorted.length && now()<deadline && now()-start<budget/3;n++) {
          const card=sorted[refresh%sorted.length];
          let key=card.id.slice(id.length+1);
          if (source==="mini")key=key.replace(/^\d+_(?:dublaj|altyazi)_/,"");
          await processOne({key,slug:key,title:card.name,poster:card.poster});
          refresh=(refresh+1)%sorted.length;
        }
      }
      if(page>=state.page) {
        for(let i=page===state.page?state.index:0;i<result.items.length;i++){
          state={page,index:i};
          if(now()-start>=budget)break;
          await processOne(result.items[i]);
          state={page,index:i+1};
        }
        if(state.index<result.items.length)break;
        state={page:page+1,index:0};
      }
      if(!result.more){complete=true;reason="end";break;}
      // Opaque publisher cursors stay in memory. Only numeric progress is persisted.
      cursor=result.cursor;
      page=cursor?page+1:Math.max(page+1,state.page);
    }
  } catch(e) {
    if(e.path || e.code==="ERR_ASSERTION")throw e;
    reason=e.stop?"publisher hold":"source error";
    if(e.retryAt)state.retryAt=e.retryAt;
    errors++;
  }
  // A truncated page, repeated cursor or publisher hold is not proof of a full archive.
  const reachedEnd=reason==="end" && errors===0;
  if(complete) state={page:1,index:0};
  state.reachedEnd=reachedEnd;
  state.refresh=refresh;
  if(source==="any"){
    if(pending.size)state.missingEpisodes=[...pending];
    else delete state.missingEpisodes;
  }
  const added=[...stored].filter(([key])=>!previous.has(key));
  const cards=[...new Map([...added,...stored]).values()];
  await publishPages(dir,id,cards);
  await mkdir(join(dir,"progress"),{recursive:true});
  await write(stateFile,state);
  return {source,count:cards.length,added:cards.length-old.length,processed,updated,errors,reason,...state};
}

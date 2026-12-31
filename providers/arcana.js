// Arcana Drama Nuvio. Shared by Nuvio's on-device JS runtime and the catalogue builder.
const NAME = "Arcana Drama Nuvio";
const LABELS = {bamcle:"Bamcle", great:"GreatDrama", muse:"MuseDrama", my:"MyDrama",net:"NetShort",full:"FullDrama"};
const FIREBASE = {muse:"books-340e5", my:"dashdramas"};
const BAM = "https://api.bamcle.com";
const GREAT = "https://www.goodshort.com";
const validKey = key => typeof key === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,189}$/.test(key);

function publicMedia(url, hosts) {
  if (typeof url !== "string" || /[\s\\]/.test(url)) return false;
  const match = /^https:\/\/([a-z0-9.-]+)\//i.exec(url);
  return !!match && hosts.some(h => match[1].toLowerCase() === h);
}

async function request(url, options) {
  const response = await fetch(url, Object.assign({redirect:"manual"}, options || {}));
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response;
}

async function json(url) { return (await request(url)).json(); }
function goodState(html) {
  const start = "window.__INITIAL_STATE__=";
  const idx = html.indexOf(start);
  if (idx < 0) throw new Error("Missing catalogue");
  return JSON.parse(html.slice(idx+start.length).split(";(function()")[0].split("</script>")[0].trim().replace(/;$/, ""));
}
function seriesEndpoint(source) {
  if (!Object.prototype.hasOwnProperty.call(FIREBASE,source)) throw new Error("Unknown publisher");
  return "https://firestore.googleapis.com/v1/projects/"+FIREBASE[source]+"/databases/(default)/documents/series";
}
function str(fields, key) { return (fields[key] && fields[key].stringValue) || ""; }
const FULL = "https://fulldrama.xyz";
function fullUrl(value) {
  if (typeof value!=="string" || !value || /[\\\s]/.test(value)) throw new Error("Invalid publisher URL");
  const absolute=value.startsWith("/") && !value.startsWith("//") ? FULL+value : value;
  if (!absolute.startsWith(FULL+"/")) throw new Error("Unexpected publisher origin");
  return absolute;
}
async function fullList() {
  const shows=await json(FULL+"/api/series?page=1");
  const items=[];
  for(const show of shows) {
    if (show.type!=="series" || show.is_premium!==0 || !validKey(show.slug)) continue;
    const html=await (await request(FULL+"/dizi/"+show.slug)).text();
    const rows=[],seen=new Set();
    const pattern=/<a\b[^>]*href="([^"]+)"[^>]*class="dp-ecard"[^>]*>/g;
    let link;
    while ((link=pattern.exec(html))) {
      const route=link[1].replace(/&amp;/g,"&");
      const m=/^(?:https:\/\/fulldrama\.xyz)?\/izle\/([a-z0-9_-]+)\?s=([1-9]\d{0,3})&e=([1-9]\d{0,3})$/.exec(route);
      if (!m || m[1]!==show.slug || seen.has(m[2]+":"+m[3])) continue;
      seen.add(m[2]+":"+m[3]);
      rows.push({s:Number(m[2]),e:Number(m[3])});
    }
    if (!seen.has("1:1")) continue;
    const poster=show.poster?.startsWith("/") ? FULL+show.poster : show.poster;
    items.push({key:show.slug,title:show.title,poster,rows:rows.sort((a,b)=>a.s-b.s || a.e-b.e)});
    if (items.length===12) break;
    await new Promise(resolve=>setTimeout(resolve,350));
  }
  return items;
}
async function fullEpisode(key,s,e) {
  const episode=await json(FULL+"/api/episode?slug="+key+"&s="+s+"&e="+e);
  if (!episode.success || episode.error || episode.status==="processing") return null;
  const embed=fullUrl(episode.playerUrl);
  const form=/^(https:\/\/fulldrama\.xyz\/(?:[a-zA-Z0-9_-]+\/)*)embed\.php\?([^#]+)$/.exec(embed);
  if (!form) return null;
  const value=form[2].split("&").find(p=>p.startsWith("token="));
  if (!value || value.length<7) return null;
  const page=await (await request(embed)).text();
  if (!page.includes("ajax_token.php")) return null;
  const player=await json(form[1]+"ajax_token.php?"+value);
  if (!player.success) return null;
  const ref=/^(https:\/\/fulldrama\.xyz(?:\/[a-zA-Z0-9_-]+)*)\/secure-view\/([a-zA-Z0-9_.-]+)$/.exec(fullUrl(player.streamUrl));
  if (!ref) return null;
  const media=await json(ref[1]+"/ajax/resolve_stream.php?token="+encodeURIComponent(ref[2]));
  if (!media.success || !publicMedia(media.url,["hwztakavideoto.dramaboxdb.com","txvideo.netshort.com","cdn.fulldrama.xyz"])) return null;
  return {s,e,url:media.url,subs:[]};
}

const NET = "https://netshort.com/tr";
function netModel(html,key) {
  const id=key.split("-").pop();
  function pick(node,depth) {
    if (!node || typeof node!=="object" || depth>22) return null;
    if (String(node.shortPlayDetailVo?.shortPlayId)===id && node.initialCurrentEpisodeInfo) return node;
    for (const child of Object.values(node)) {
      const found=pick(child,depth+1);
      if (found) return found;
    }
    return null;
  }
  const chunks=/<script[^>]*>self\.__next_f\.push\((.*?)\)<\/script>/gs;
  let match;
  while ((match=chunks.exec(html))!==null) {
    if (!match[1].includes("videoEpisodeInfos")) continue;
    try {
      const payload=JSON.parse(match[1])[1];
      const result=pick(JSON.parse(payload.slice(payload.indexOf(":")+1)),0);
      if (result) return result;
    } catch (_) { /* Ignore unrelated non-JSON render chunks. */ }
  }
  return null;
}
async function netPage(key,e) {
  if (!validKey(key) || !/-[0-9]{10,25}$/.test(key)) return null;
  // Nuvio identifiers are ASCII. Decode only canonical Turkish slug characters.
  let slug;
  try { slug=decodeURIComponent(key.replace(/_/g,"%")); } catch (_) { return null; }
  if (!/^[a-zA-Z0-9çğıöşüÇĞİÖŞÜ-]+$/.test(slug)) return null;
  const url=NET+"/episode/"+encodeURIComponent(slug)+(e===1?"":"-ep-"+e);
  const model=netModel(await (await request(url)).text(),key);
  if (!model) return null;
  const info=model.shortPlayDetailVo, item=model.initialCurrentEpisodeInfo;
  const open=(info.videoEpisodeInfos||[]).filter(c=>c.isLock===false && Number.isInteger(c.episodeNo) && c.episodeNo>0);
  const ep=open.find(c=>c.episodeNo===e);
  if (!ep || item.episodeNo!==e || item.isLock!==false || !ep.episodeId || ep.episodeId!==item.episodeId) return null;
  const hosts=["cfcdn.netshort.com","txvideo.netshort.com"];
  if (!publicMedia(item.playVoucher,hosts)) return null;
  const subs=(item.subtitleList||[]).filter(t=>publicMedia(t.url,hosts) && typeof t.subtitleLanguage==="string")
    .map(t=>({url:t.url,lang:t.subtitleLanguage}));
  return {title:info.shortPlayName,poster:info.shortPlayCover,open,episode:{s:1,e,url:item.playVoucher,subs}};
}
async function netList() {
  const html=await (await request(NET+"/drama/all-plots")).text();
  const ids=new Set(), pattern=/href="\/tr\/episode\/([A-Za-z0-9çğıöşüÇĞİÖŞÜ-]+-\d{10,25})"/g;
  let link;
  while ((link=pattern.exec(html))) ids.add(encodeURIComponent(link[1]).replace(/%/g,"_"));
  const items=[];
  for (const key of ids) {
    const detail=await netPage(key,1);
    if (!detail) continue;
    const numbers=[...new Set(detail.open.map(c=>c.episodeNo))].sort((a,b)=>a-b);
    items.push({key,title:detail.title,poster:detail.poster,rows:numbers.map(e=>({s:1,e}))});
    if (items.length===12) break;
    await new Promise(resolve=>setTimeout(resolve,300));
  }
  return items;
}

async function discover(source) {
  if (source==="full") return fullList();
  if (source==="net") return netList();
  if (source === "bamcle") {
    const home = await json(BAM+"/home");
    return [...home.top10, ...home.popular].filter(x => x.type === "series").map(x => ({key:x.slug,title:x.title,poster:x.poster_vertical}));
  }
  if (source === "great") {
    const state = goodState(await (await request(GREAT+"/dramas/playlets")).text());
    return state.Browse.bookList.map(b => ({key:b.bookResourceUrl,title:b.bookName,poster:b.cover}));
  }
  const data = await json(seriesEndpoint(source)+"?pageSize=24");
  return data.documents.map(d => ({key:d.name.split("/").pop(),title:str(d.fields,"name"),poster:str(d.fields,"coverUrl") || str(d.fields,"clearCover")}));
}
function normalize(rows) {
  const unique = new Set();
  return rows.filter(row => {
    if (![row.s,row.e].every(x => Number.isInteger(x) && x>0 && x<=10000)) return false;
    const key = row.s+":"+row.e;
    if (!row.url || unique.has(key)) return false;
    unique.add(key);
    return true;
  }).sort((a,b)=>a.s-b.s || a.e-b.e);
}
function firestoreRows(data, source) {
  const hosts=source==="muse"?["cdn.my-muse.ai","files.my-muse.ai"]:["dj0vkl2i4vsbo.cloudfront.net"];
  const rows=[];
  for (const doc of data.documents || []) {
    const f=doc.fields || {};
    if (f.isFree?.booleanValue !== true || f.isFreeWeb?.booleanValue !== true) continue;
    const urls=f.videoUrls?.mapValue?.fields || {};
    const url=[str(f,"videoUrl"),...Object.keys(urls).map(k=>str(urls,k))].find(u=>publicMedia(u,hosts));
    const tracks=f.subs?.mapValue?.fields || {};
    const subs=Object.keys(tracks).map(lang=>({lang,url:str(tracks,lang)})).filter(t=>publicMedia(t.url,hosts));
    rows.push({s:Number(f.seasonNum?.integerValue || 1),e:Number(f.position?.integerValue),title:str(f,"title"),url,subs});
  }
  return normalize(rows);
}

async function episodes(source,key) {
  if (!validKey(key)) return [];
  if (source==="net") {
    const page=await netPage(key,1);
    return page?[page.episode]:[];
  }
  if (source==="bamcle") {
    const c=(await json(BAM+"/content/slug/"+key)).content;
    if (!c || (c.slug && c.slug!==key)) return [];
    const rows=[];
    for (const season of c.seasons || []) {
      for (const ep of season.episodes || []) {
        const hosts=["api.bamcle.com","cdn.bamcle.com"];
        if (!publicMedia(ep.stream_url,hosts) || ep.is_locked || ep.is_premium) continue;
        const subs=(ep.subtitles||[]).filter(t=>publicMedia(t.url,hosts)).map(t=>({lang:t.language || "und",url:t.url}));
        rows.push({s:Number(season.number),e:Number(ep.number),title:ep.title,url:ep.stream_url,subs});
      }
    }
    return normalize(rows);
  }
  if (source==="great") {
    const html=await (await request(GREAT+"/drama/"+key)).text();
    const info=goodState(html).BookInfoModule;
    if (info.book?.bookResourceUrl && info.book.bookResourceUrl!==key) return [];
    return normalize((info.chapterVoList||[]).filter(c=>Number(c.price)===0 && publicMedia(c.m3u8Path,["v3.goodshort.com","v2.goodshort.com","v1.goodshort.com"]))
      .map(c=>({s:1,e:Number(c.index)+1,title:c.chapterName,url:c.m3u8Path,subs:[]})));
  }
  return firestoreRows(await json(seriesEndpoint(source)+"/"+key+"/episodes?pageSize=300"),source);
}
function parseId(raw, season, episode) {
  const match=/^adn-(bamcle|great|muse|my|net|full)-([A-Za-z0-9][A-Za-z0-9_-]{0,189})(?::([1-9]\d*):([1-9]\d*))?$/.exec(String(raw));
  if (!match) return null;
  const s=Number(season || match[3] || 1), e=Number(episode || match[4]);
  if (![s,e].every(n=>Number.isInteger(n) && n>=1 && n<=10000)) return null;
  if (match[3] && (Number(match[3])!==s || Number(match[4])!==e)) return null;
  return {source:match[1],key:match[2],s,e};
}
async function getStreams(id, mediaType, season, episode) {
  const req=parseId(id,season,episode);
  if (!req || !["series","tv","show"].includes(String(mediaType).toLowerCase())) return [];
  try {
    if (req.source==="net" && req.s!==1) return [];
    const row=req.source==="full" ? await fullEpisode(req.key,req.s,req.e) : req.source==="net" ? (await netPage(req.key,req.e))?.episode : (await episodes(req.source,req.key)).find(r=>r.s===req.s && r.e===req.e);
    if (!row) return [];
    const headers={};
    let url=row.url;
    if (req.source==="bamcle") {
      headers.Referer="https://bamcle.com/";
      headers.Origin="https://bamcle.com";
      if (url.startsWith(BAM+"/stream/")) {
        const res=await fetch(url,{method:"HEAD",redirect:"manual",headers});
        const target=res.headers?.get("location");
        if (res.status>=300 && res.status<400 && publicMedia(target,["cdn.bamcle.com"])) url=target;
        else if (!res.ok) return [];
      }
    }
    if (req.source==="net") headers.Referer="https://netshort.com/";
    if (req.source==="great") headers.Referer=GREAT+"/";
    return [{name:NAME,title:LABELS[req.source]+" · "+req.s+". sezon "+req.e+". bölüm",url,headers,
      subtitles:(row.subs||[]).map(t=>({url:t.url,lang:t.lang,language:t.lang}))}];
  } catch (_) { return []; }
}
module.exports={getStreams,netModel,episodes,discover,validKey,parseId,firestoreRows,LABELS,NAME};

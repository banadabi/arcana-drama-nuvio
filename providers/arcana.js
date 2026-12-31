// Arcana Drama Nuvio. Shared by Nuvio's on-device JS runtime and the catalogue builder.
const NAME = "Arcana Drama Nuvio";
const LABELS = {bamcle:"Bamcle", great:"GreatDrama", muse:"MuseDrama", my:"MyDrama"};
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
async function discover(source) {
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
  const match=/^adn-(bamcle|great|muse|my)-([A-Za-z0-9][A-Za-z0-9_-]{0,189})(?::([1-9]\d*):([1-9]\d*))?$/.exec(String(raw));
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
    const row=(await episodes(req.source,req.key)).find(r=>r.s===req.s && r.e===req.e);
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
    if (req.source==="great") headers.Referer=GREAT+"/";
    return [{name:NAME,title:LABELS[req.source]+" · "+req.s+". sezon "+req.e+". bölüm",url,headers,
      subtitles:(row.subs||[]).map(t=>({url:t.url,lang:t.lang,language:t.lang}))}];
  } catch (_) { return []; }
}
module.exports={getStreams,episodes,discover,validKey,parseId,firestoreRows,LABELS,NAME};

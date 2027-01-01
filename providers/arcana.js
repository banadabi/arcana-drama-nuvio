// Arcana Drama Nuvio. Shared by Nuvio's on-device JS runtime and the catalogue builder.
const NAME = "Arcana Drama Nuvio";
const LABELS = {bamcle:"Bamcle", great:"GreatDrama", muse:"MuseDrama", my:"MyDrama",net:"NetShort",full:"FullDrama",vakti:"DramaVakti",mini:"MiniDiziİzle",any:"AnyShort"};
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

async function json(url, options) { return (await request(url, options)).json(); }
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
const VAKTI = "https://dramavakti.com";
const MINI = "https://minidiziizle.com";
const ANY = "https://anyshort.net/v1";
const attr=(html,name)=>new RegExp('(?:^|\\s)'+name+'="([^"]*)"').exec(html||"")?.[1] || "";
function cleanText(value) {
  return value.replace(/<[^>]+>/g,"").replace(/&amp;/g,"&").replace(/&quot;/g,'"')
    .replace(/&#(?:39|8217);/g,"’").replace(/\s+/g," ").trim();
}
function numbers(values) {
  return [...new Set(values)].filter(n=>Number.isInteger(n) && n>0 && n<=10000)
    .sort((a,b)=>a-b).map(e=>({s:1,e}));
}
function textTracks(items,hosts) {
  return (items || []).filter(t=>publicMedia(t.url,hosts)).map(t=>({lang:t.lang || "und",url:t.url}));
}
async function siteList(site) {
  const mini=site==="mini";
  const origin=mini?MINI:VAKTI, root=mini?"/icerik/":"/dizi/";
  const home=await (await request(origin+"/")).text();
  const links=mini ? /href="https:\/\/minidiziizle\.com\/icerik\/([a-z0-9-]+)\/"/g : /href="\/dizi\/([a-z0-9-]+)"/g;
  const keys=new Set(), result=[];
  let m;
  while ((m=links.exec(home))) if(validKey(m[1])) keys.add(m[1]);
  for(const key of [...keys].slice(0,16)) {
    await new Promise(resolve=>setTimeout(resolve,mini?3100:350));
    const detail=origin+root+key+(mini?"/":"");
    const html=await (await request(detail)).text();
    const title=cleanText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "");
    const poster=html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    if (!title) continue;
    if (mini) {
      const series=html.match(/<article[^>]*\bpost-(\d+)\s+dizi\b/)?.[1];
      const summary=html.split('mdz-tekil__ozel-bilgiler')[1]?.slice(0,1100).toLowerCase() || "";
      const edition=summary.includes("dublaj")?"dublaj":summary.includes("altyaz")?"altyazi":null;
      if (!series || !edition) continue;
      const rows=miniChapters(html);
      if (rows.length) result.push({key:series+"_"+edition+"_"+key,title,poster,rows});
    } else {
      const pattern=new RegExp('href="/dizi/'+key+'/bolum-([0-9]+)"','g');
      const values=[];
      while ((m=pattern.exec(html))) values.push(Number(m[1]));
      if (values.length) result.push({key,title,poster,rows:numbers(values)});
    }
    if (result.length===12) break;
  }
  return result;
}
function miniChapters(html) {
  const pattern=/<a\b[^>]*class="mdz-bolum__link"[^>]*href="https:\/\/minidiziizle\.com(\/bolum\/[a-z0-9-]+\/)"[^>]*>\s*<span class="mdz-bolum__no">(\d+)<\/span>/g;
  const pages=new Map();
  let m;
  while ((m=pattern.exec(html))) pages.set(Number(m[2]),m[1]);
  return numbers([...pages.keys()]).map(row=>({...row,page:pages.get(row.e)}));
}
async function miniEpisode(key,episode) {
  const id=/^([1-9]\d{0,15})_(dublaj|altyazi)_([a-z0-9-]+)$/.exec(key);
  if (!id) return null;
  const html=await (await request(MINI+"/icerik/"+id[3]+"/")).text();
  const route=miniChapters(html).find(row=>row.e===episode);
  if(!route) return null;
  const page=MINI+route.page;
  const watch=await (await request(page)).text();
  const player=watch.match(/<[^>]*class="mdz-oynatici(?:\s[^"]*)?"[^>]*>/)?.[0];
  const chapter=attr(player,"data-bolum"), form=attr(player,"data-jeton");
  if (!form || !/^[1-9]\d{0,15}$/.test(chapter) || attr(player,"data-yapim")!==id[1]) return null;
  const method=attr(player,"data-havuz")==="1"?"pool-playback":"playback";
  const url=MINI+"/wp-json/minidizizle/v1/"+method+"/"+chapter+"?token="+encodeURIComponent(form)+"&dil="+id[2]+"&say=1&r2_capable=1";
  const data=await json(url,{headers:{Referer:page,Origin:MINI}});
  if (String(data.id)!==chapter || data.dil!==id[2] || !["hls","mp4","video"].includes(data.tur)) return null;
  const hosts=["api.mybigdramapool.com","media.minidiziizle.com","minidiziizle.com"];
  if (!publicMedia(data.video_url,hosts)) return null;
  return {url:data.video_url,subs:textTracks(data.subtitles,hosts),headers:
    data.referer_policy==="no-referrer"?{}:{Referer:data.referer_policy==="unsafe-url"?page:MINI+"/"}};
}
function vaktiUrl(raw) {
  if (typeof raw!=="string") return "";
  // A publisher path must stay on the same origin. Never accept a protocol-relative host.
  return /^\/[^/\\]/.test(raw) ? VAKTI+raw : raw;
}
async function vaktiEpisode(key,episode) {
  if (!/^[a-z0-9-]+$/.test(key)) return null;
  const path="/dizi/"+key+"/bolum-"+episode;
  const page=await request(VAKTI+path);
  const html=await page.text();
  const main=html.match(/<main\b[^>]*data-slug="[^"]+"[^>]*>/)?.[0];
  if (attr(main,"data-slug")!==key) return null;
  const section=html.split("<section").slice(1).find(s=>attr(s.split(">")[0],"data-episode")===String(episode));
  const video=section?.split("</section>")[0].match(/<video\b[^>]*>/)?.[0];
  if (!video) return null;
  let url=attr(video,"data-hls-src"), subs=[];
  if (attr(video,"data-refresh-path")) {
    if (attr(video,"data-refresh-path")!==path+"/playback") return null;
    // Use this public page's guest session only for its own same-origin form.
    const headers={Origin:VAKTI,Referer:VAKTI+path,Accept:"application/json","Content-Type":"application/x-www-form-urlencoded"};
    const cookie=page.headers.get("set-cookie")?.split(";")[0];
    if (cookie && /^[a-zA-Z0-9_-]+=[^\s;,]{1,4096}$/.test(cookie)) headers.Cookie=cookie;
    const response=await json(VAKTI+path+"/playback",{method:"POST",headers,
      body:"csrf="+encodeURIComponent(attr(main,"data-csrf"))+"&failed_source="});
    url=response.url;
    if (response.subtitle) subs=[{url:vaktiUrl(response.subtitle),lang:"tr"}];
  }
  const hosts=["dramavakti.com","shows1.dramavakti.com","shows2.dramavakti.com"];
  url=vaktiUrl(url);
  if(!publicMedia(url,hosts)) return null;
  return {url,subs:textTracks(subs,hosts)};
}

// Keep anonymous access scoped to the publisher and the current runtime.
let anyGuest;
async function anyRead(path) {
  if (!anyGuest) anyGuest=json(ANY+"/auth/session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({platform:"web"})}).then(j=>{
    if (!j.data || j.data.user!=null || typeof j.data.access_token!=="string" || !j.data.access_token) throw new Error("Guest unavailable");
    return j.data.access_token;
  });
  return json(ANY+path,{headers:{Authorization:"Bearer "+await anyGuest}});
}
async function anyList() {
  const home=(await anyRead("/home?lang=tr")).data;
  const items=[...(home.spotlight?.items || []),...(home.rails||[]).flatMap(r=>r.items||[])];
  return items.filter(i=>Number.isSafeInteger(i.title_id) && i.title_id>0)
    .map(i=>({key:String(i.title_id),title:i.name,poster:i.cover_url}));
}
async function anyEpisodes(key,wanted) {
  if (!/^[1-9]\d{0,15}$/.test(key)) return [];
  let offset=0;
  const rows=[];
  for(let page=0;page<10;page++) {
    const result=await anyRead("/titles/"+key+"/episodes?lang=tr&offset="+offset+"&limit=60");
    if(result.page?.offset!==offset || !Array.isArray(result.data)) return [];
    for(const ep of result.data) {
      if(ep.locked===false && ep.has_streams===true && Number.isSafeInteger(ep.episode_id) && ep.episode_id>0 &&
        Number.isInteger(ep.episode_no) && ep.episode_no>0) rows.push({s:1,e:ep.episode_no,id:ep.episode_id});
    }
    if (!result.page.has_more || !result.data.length || rows.some(row=>row.e===wanted)) break;
    offset+=result.data.length;
  }
  return rows.sort((a,b)=>a.e-b.e);
}
async function anyEpisode(key,episode) {
  const entry=(await anyEpisodes(key,episode)).find(r=>r.e===episode);
  if(!entry) return null;
  const path="/episodes/"+entry.id;
  const video=(await anyRead(path+"/play?lang=tr&sub_lang=tr")).data;
  if (video?.access!=="free" || String(video.title_id)!==key || video.episode_id!==entry.id || video.episode_no!==episode) return null;
  const hosts=["v16.tiktokcdn.com","media1.anyshort.net","media2.anyshort.net","anyshort.net"];
  const pick=video.streams?.find(t=>["h264","avc","avc1"].includes(t.codec) && ["hls","mp4"].includes(t.protocol) && publicMedia(t.url,hosts));
  if (!pick) return null;
  const captions=(await anyRead(path+"/subtitles?lang=tr")).data;
  return {url:pick.url,subs:textTracks(captions.map(t=>({url:t.url,lang:t.language_code})),hosts)};
}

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
  if (source==="mini" || source==="vakti") return siteList(source);
  if (source==="any") return anyList();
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
  if (source==="any") return anyEpisodes(key);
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
  const match=/^adn-(bamcle|great|muse|my|net|full|any|vakti|mini)-([A-Za-z0-9][A-Za-z0-9_-]{0,189})(?::([1-9]\d*):([1-9]\d*))?$/.exec(String(raw));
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
    if (!["bamcle","muse","my","full"].includes(req.source) && req.s!==1) return [];
    let row;
    switch(req.source) {
      case "vakti": row=await vaktiEpisode(req.key,req.e); break;
      case "mini": row=await miniEpisode(req.key,req.e); break;
      case "any": row=await anyEpisode(req.key,req.e); break;
      case "full": row=await fullEpisode(req.key,req.s,req.e); break;
      case "net": row=(await netPage(req.key,req.e))?.episode; break;
      default: row=(await episodes(req.source,req.key)).find(r=>r.s===req.s && r.e===req.e);
    }
    if (!row) return [];
    const headers=row.headers || {};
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

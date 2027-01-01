// Arcana Drama Nuvio. Shared by Nuvio's on-device JS runtime and the catalogue builder.
const NAME = "Arcana Drama Nuvio";
const LABELS = {bamcle:"Bamcle", great:"GreatDrama", muse:"MuseDrama", my:"MyDrama",net:"NetShort",full:"FullDrama",vakti:"DramaVakti",mini:"MiniDiziİzle",any:"AnyShort",box:"DramaBox",minute:"MinuteDrama",micro:"MicroDrama",hi:"HiDrama"};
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
  if (!response.ok) throw Object.assign(new Error("HTTP " + response.status),{status:response.status});
  return response;
}

async function json(url, options) { return (await request(url, options)).json(); }
const BOX="https://www.dramabox.com";
// Only public, read-only publisher pages can move. Media, login and API calls never use this path.
const publisherPairs = [
  ["https://www.dramabox.com","https://dramabox.com"],
  ["https://www.goodshort.com","https://goodshort.com"],
  ["https://netshort.com","https://www.netshort.com"]
];
const preferredOrigins = new Map();
function selectedOrigin(primary) {
  const cached=preferredOrigins.get(primary);
  return cached && Date.now()<cached.until ? cached.origin : primary;
}
async function publisherPage(url, allowBookSlug=false) {
  const pair=publisherPairs.find(([base])=>url.startsWith(base+"/"));
  if(!pair) throw Error("Unknown page origin");
  const path=url.slice(pair[0].length);
  if(!/^\/[a-z0-9_%/-]+(?:\?page=\d+)?$/i.test(path) || path.includes("//")) throw Error("Invalid publisher path");
  let origin=selectedOrigin(pair[0]), location=path, moved=false, slugged=false;
  for(let hop=0;hop<3;hop++){
    const response=await fetch(origin+location,{redirect:"manual",credentials:"omit"});
    if(response.ok) {
      if(response.url && !pair.some(base=>response.url.startsWith(base+"/")))throw Error("Unexpected publisher response");
      if(moved)preferredOrigins.set(pair[0],{origin,until:Date.now()+600000});
      return response;
    }
    if(![301,302,307,308].includes(response.status))throw Object.assign(Error("Publisher unavailable"),{status:response.status});
    const dest=response.headers?.get("location") || "";
    const other=pair.find(base=>base!==origin);
    if(!moved && [301,308].includes(response.status) && dest===other+location) {
      origin=other; moved=true; continue;
    }
    const relative=dest.startsWith(origin+"/")?dest.slice(origin.length):dest;
    if(allowBookSlug && !slugged && /^\/tr\/drama\/\d{8,16}$/.test(path) &&
       relative.startsWith(path+"/") && /^[^/?#\\\s]+$/.test(relative.slice(path.length+1)) &&
       ![".",".."].includes(relative.slice(path.length+1).replace(/%2e/ig,"."))) {
      location=relative; slugged=true; continue;
    }
    throw Error("Unexpected publisher redirect");
  }
  throw Error("Publisher redirect limit");
}
async function boxPage(path) {
  const res=await publisherPage(BOX+path,true);
  const raw=(await res.text()).match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/);
  if (!raw) throw Error("DramaBox page missing");
  return JSON.parse(raw[1]).props.pageProps;
}
async function boxDetail(key) {
  if (!/^\d{8,16}$/.test(key))return null;
  const {bookInfo:b,chapterList}=await boxPage("/tr/drama/"+key);
  if (String(b?.bookId)!==key || b.simpleLanguage!=="tr" || !Array.isArray(chapterList))return null;
  const rows=chapterList.filter(c=>c.unlock===true && c.chapterPrice===0 && c.m3u8Flag===false &&
    Number.isSafeInteger(c.index) && c.index>=0 && publicMedia(c.mp4,["hwvideoseo.dramaboxdb.com"]))
    .map(c=>({s:1,e:c.index+1,url:c.mp4,headers:{Referer:selectedOrigin(BOX)+"/"}}));
  return {key,title:b.bookName,poster:b.cover?.replace(/@w=\d+&h=\d+$/,""),genres:b.typeTwoNames,rows};
}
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
  return [...new Set(values)].filter(n=>Number.isSafeInteger(n) && n>0)
    .sort((a,b)=>a-b).map(e=>({s:1,e}));
}
function textTracks(items,hosts) {
  return (items || []).filter(t=>publicMedia(t.url,hosts)).map(t=>({lang:t.lang || "und",url:t.url}));
}
async function siteDetail(site,key) {
    const mini=site==="mini";
    const origin=mini?MINI:VAKTI, root=mini?"/icerik/":"/dizi/";
    let m;
    const detail=origin+root+key+(mini?"/":"");
    const html=await (await request(detail)).text();
    const title=cleanText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "");
    const poster=html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    if (!title) return null;
    if (mini) {
      const series=html.match(/<article[^>]*\bpost-(\d+)\s+dizi\b/)?.[1];
      const summary=html.split('mdz-tekil__ozel-bilgiler')[1]?.slice(0,1100).toLowerCase() || "";
      const edition=summary.includes("dublaj")?"dublaj":summary.includes("altyaz")?"altyazi":null;
      if (!series || !edition) return null;
      const rows=miniChapters(html);
      return {key:series+"_"+edition+"_"+key,title,poster,rows,dub:edition==="dublaj",tr:edition==="altyazi"};
    } else {
      const pattern=new RegExp('href="/dizi/'+key+'/bolum-([0-9]+)"','g');
      const values=[];
      while ((m=pattern.exec(html))) values.push(Number(m[1]));
      const lang=cleanText(html.match(/<dt>Dil seçeneği<\/dt>\s*<dd[^>]*>([\s\S]+?)<\/dd>/i)?.[1] || "");
      const raw=html.match(/"genre"\s*:\s*(\[[^\]]+\]|"[^"]+")/)?.[1];
      let genres=[];
      if (raw) { try { genres=[JSON.parse(raw)].flat(); } catch (_) {} }
      return {key,title,poster,rows:numbers(values),genres,dub:/dublaj/i.test(lang),tr:/altyaz/i.test(lang)};
    }
}
function miniChapters(html) {
  const pattern=/<a\b[^>]*class="mdz-bolum__link"[^>]*href="https:\/\/minidiziizle\.com(\/bolum\/[a-z0-9-]+\/)"[^>]*>\s*<span class="mdz-bolum__no">(\d+)<\/span>/g;
  const pages=new Map();
  let m;
  while ((m=pattern.exec(html))) pages.set(Number(m[2]),m[1]);
  return numbers([...pages.keys()]).map(row=>({...row,page:pages.get(row.e)}));
}
async function miniEpisode(key,episode,chapters) {
  const id=/^([1-9]\d{0,15})_(dublaj|altyazi)_([a-z0-9-]+)$/.exec(key);
  if (!id) return null;
  const rows=chapters || miniChapters(await (await request(MINI+"/icerik/"+id[3]+"/")).text());
  const route=rows.find(row=>row.e===episode);
  if(!route || !/^\/bolum\/[a-z0-9-]+\/$/.test(route.page))return null;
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
async function anyEpisodes(key,wanted) {
  if (!/^[1-9]\d{0,15}$/.test(key)) return [];
  let offset=0;
  const rows=[];
  const pages=new Set();
  while (true) {
    const result=await anyRead("/titles/"+key+"/episodes?lang=tr&offset="+offset+"&limit=60");
    if(result.page?.offset!==offset || !Array.isArray(result.data)) return [];
    const signature=result.data.map(ep=>ep.episode_id).join(",");
    if (pages.has(signature)) throw new Error("Repeated episode page");
    pages.add(signature);
    for(const ep of result.data) {
      if(ep.locked===false && ep.has_streams===true && Number.isSafeInteger(ep.episode_id) && ep.episode_id>0 &&
        Number.isInteger(ep.episode_no) && ep.episode_no>0) rows.push({s:1,e:ep.episode_no,id:ep.episode_id});
    }
    if (!result.page.has_more || !result.data.length || rows.some(row=>row.e===wanted)) break;
    offset+=result.data.length;
  }
  return rows.sort((a,b)=>a.e-b.e);
}
async function anyEpisode(key,episode,chapters) {
  const entry=(chapters || await anyEpisodes(key,episode)).find(r=>r.e===episode);
  if(!entry) return null;
  const path="/episodes/"+entry.id;
  const video=(await anyRead(path+"/play?lang=tr&sub_lang=tr")).data;
  if (video?.access!=="free" || String(video.title_id)!==key || video.episode_id!==entry.id || video.episode_no!==episode) return null;
  const hosts=["v16.tiktokcdn.com","v15m.tiktokcdn.com","v3.tiktokcdn.com","v9.byteicdn.com","media1.anyshort.net","media2.anyshort.net","anyshort.net"];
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
async function fullDetail(show) {
    const html=await (await request(FULL+"/dizi/"+show.slug)).text();
    const rows=[],seen=new Set();
    const pattern=/<a\b[^>]*href="([^"]+)"[^>]*class="dp-ecard"[^>]*>/g;
    let link;
    while ((link=pattern.exec(html))) {
      const route=link[1].replace(/&amp;/g,"&");
      const m=/^(?:https:\/\/fulldrama\.xyz)?\/izle\/([a-z0-9_-]+)\?s=([1-9]\d*)&e=([1-9]\d*)$/.exec(route);
      if (!m || m[1]!==show.slug || seen.has(m[2]+":"+m[3])) continue;
      seen.add(m[2]+":"+m[3]);
      rows.push({s:Number(m[2]),e:Number(m[3])});
    }
    return {...show,key:show.slug,rows:rows.sort((a,b)=>a.s-b.s || a.e-b.e)};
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
  const model=netModel(await (await publisherPage(url)).text(),key);
  if (!model) return null;
  const info=model.shortPlayDetailVo, item=model.initialCurrentEpisodeInfo;
  const open=(info.videoEpisodeInfos||[]).filter(c=>c.isLock===false && Number.isInteger(c.episodeNo) && c.episodeNo>0);
  const ep=open.find(c=>c.episodeNo===e);
  if (!ep || item.episodeNo!==e || item.isLock!==false || !ep.episodeId || ep.episodeId!==item.episodeId) return null;
  const hosts=["cfcdn.netshort.com","txvideo.netshort.com"];
  if (!publicMedia(item.playVoucher,hosts)) return null;
  const subs=(item.subtitleList||[]).filter(t=>publicMedia(t.url,hosts) && typeof t.subtitleLanguage==="string")
    .map(t=>({url:t.url,lang:t.subtitleLanguage}));
  return {title:info.shortPlayName,poster:info.shortPlayCover,open,genres:Object.keys(info.shortPlayLabels||{}),episode:{s:1,e,url:item.playVoucher,subs}};
}
// Fetch the newest changes separately from the ID-ordered Firestore archive.
// An update can land anywhere in that archive.
async function recentSeries(source) {
  const data=await json(seriesEndpoint(source)+"?pageSize=24&orderBy=updatedAt%20desc");
  return data.documents.map(seriesCard);
}
function seriesCard(d) {
  return {key:d.name.split("/").pop(),title:str(d.fields,"name"),
    poster:str(d.fields,"coverUrl") || str(d.fields,"clearCover")};
}
// The publisher exposes a single trial episode on each web banner. Bind by video
// identity as well as slide number so a new promotion cannot replace an old title.
// HiShort Free: confirmed unlocked episode numbers only. Never synthesize
// missing paths or infer availability from a series' advertised episode count.
const highTrials=[
  {
    "id": "10367",
    "name": "The Whole World Was Shocked! I Awakened the Gods of Huazhou",
    "poster": "808b0e5e8ce44606a975c8d14a3ab9e0-1780625891.png",
    "count": 70,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/c0dedab7608471f1bc94e7e6d57b0102/e06da7a9271645b58e8685ccb0b0dbeb-7b6356076d883dea516f53eb5c501923-fd.m3u8",
        "duration": 179
      },
      "2": {
        "path": "/vod-2a265e/60e63ac4608471f1bfc2e6f6c55a0102/e99abf0c395a4453ae74682297fbbe2f-b0264e8110c1f7d23495627f3e6d91c2-fd.m3u8",
        "duration": 113
      },
      "3": {
        "path": "/vod-2a265e/108d34c9608471f1bfeaf7e6f6490102/3a01eb26859c440580b629cd15c57645-07b20d324de663f6f084ab81fd85c805-fd.m3u8",
        "duration": 148
      },
      "4": {
        "path": "/vod-2a265e/804ce3d1608471f1bc94e7e6d57b0102/b79b68259b0d407491d24d69925556a0-65b419469344002131e0c25438797d67-fd.m3u8",
        "duration": 160
      },
      "5": {
        "path": "/vod-2a265e/a0026ddb608471f1bfeaf7e6f6490102/13410c65f9684bbf8850c5a8b662919c-4c86dff2da18d89623e95fb77bedc403-fd.m3u8",
        "duration": 105
      },
      "6": {
        "path": "/vod-2a265e/f0f280e1608471f1bfc2e6f6c55a0102/d70e727499444be1bb4f5141743b6fb4-fcc0371bf79222b1a1f1935726889799-fd.m3u8",
        "duration": 121
      },
      "7": {
        "path": "/vod-2a265e/20fb06e7608471f1ae9fe7f7c46b0102/ca8895455cde446f83cc04a225eda077-c097ac03871b17c6cd3d3160fc746169-fd.m3u8",
        "duration": 165
      },
      "8": {
        "path": "/vod-2a265e/20aaa5ee608471f1bfc2e6f6c55a0102/8849cad309354453906d1c34c3ff12bf-5dee067efe4bea0521d32ea49c95ba30-fd.m3u8",
        "duration": 180
      },
      "9": {
        "path": "/vod-2a265e/40318dfb608471f1b5b1e7f7d7480102/dee4d3bf32de426ab20c79a197e71f8c-7fa5de4559614cbd2755a0500957c7d4-fd.m3u8",
        "duration": 180
      },
      "10": {
        "path": "/vod-2a265e/e0d96408608571f1bc94e7e6d57b0102/8deafee5ecc4424fa88aaf9fa0bc18d5-7582284bb84849d81503094edabfdabc-fd.m3u8",
        "duration": 180
      }
    },
    "language": "en"
  },
  {
    "id": "10369",
    "name": "I'm Being Pressured to Marry in a Paranormal World",
    "poster": "f2f84b5f9bed4012820726de3f564928-1780627033.png",
    "count": 73,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/90db6c4c608771f1bfeaf7e6f6490102/3b4751d2620f4bf68b229f21886ee8a4-5000bcb6e27bd9fa07a137f918656ee3-fd.m3u8",
        "duration": 150
      },
      "2": {
        "path": "/vod-2a265e/d0618257608771f1bfc7e6e6d5490102/cf69baec78364ba9a1caf104ac9e1c27-c9667ac9dff657b93aa013c4921a99c6-fd.m3u8",
        "duration": 158
      },
      "3": {
        "path": "/vod-2a265e/30a45663608771f1bff5e7f7d46a0102/9c82d44966d044b4ae3aa9a4236cf934-b0e8fad98f38704df6f5fe34c07fe6c8-fd.m3u8",
        "duration": 110
      },
      "4": {
        "path": "/vod-2a265e/b0f0776b608771f1bfc2e6f6c55a0102/7985d8baddc94f7fa5011a4094e4c438-7348ac7e27b7ae06c907aca9dd833076-fd.m3u8",
        "duration": 135
      },
      "5": {
        "path": "/vod-2a265e/706b4c75608771f1800df6e7c5680102/eb93039f2f9e4bf796dd0d98386e5694-b740387a66a6f49b61d8ca0c95d1c786-fd.m3u8",
        "duration": 116
      },
      "6": {
        "path": "/vod-2a265e/10aecf7d608771f1b5b1e7f7d7480102/b5f767d344084a64a4f5b47f01aab2a0-6d4905d05043c380d5ffe68e2fc5e8e0-fd.m3u8",
        "duration": 123
      },
      "7": {
        "path": "/vod-2a265e/802cf186608771f1bc94e7e6d57b0102/70cb39f3c7de4fff9e4093fa14f4531d-f2e006e49539e5dbb70ebd4fe8fbeeea-fd.m3u8",
        "duration": 136
      },
      "8": {
        "path": "/vod-2a265e/90c60a91608771f1b5b1e7f7d7480102/0391864060324570a0a2f50f92352beb-25e5925c9c836af123f1f5cae455b6f7-fd.m3u8",
        "duration": 98
      },
      "9": {
        "path": "/vod-2a265e/b0ef7898608771f1bfc2e6f6c55a0102/f8602a42dade46d6afe81c1d670d9cba-b3fd04350598d8fe23f918a80d77c5ef-fd.m3u8",
        "duration": 108
      },
      "10": {
        "path": "/vod-2a265e/60a3c6a0608771f1ae9fe7f7c46b0102/c1b13ab0dcb84f3db0b45fe80fe299f6-31d10597bc962c01fcfe7c7b66102845-fd.m3u8",
        "duration": 159
      }
    },
    "language": "en"
  },
  {
    "id": "10371",
    "name": "The Homeland I Can't Leave Behind",
    "poster": "5b9a0dd23a3c416baf877251af3124ae-1780628287.png",
    "count": 86,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/b064ce02608a71f1a2b0e6e7d6490102/e973be587ba54c8e88e1c8cd225d5e5e-27bbe7bf451b17b677dba7aae1b18e98-fd.m3u8",
        "duration": 128
      },
      "2": {
        "path": "/vod-2a265e/a0b50d0a608a71f1ae9fe7f7c46b0102/30b8e3bca6424c5dbbc6e382928d8eaf-e146c5332fb723141d39c8557291e8b5-fd.m3u8",
        "duration": 64
      },
      "3": {
        "path": "/vod-2a265e/002e8c0d608a71f1bfeaf7e6f6490102/ec5f132c2d6245f3b537c1178c86df60-65e09281ae00bd2415189784fef4edf4-fd.m3u8",
        "duration": 78
      },
      "4": {
        "path": "/vod-2a265e/70081012608a71f1b5b1e7f7d7480102/973edf5c255348eeaabe1a72ae41667e-2cfc43c105886dec3dd8a272fd6957fd-fd.m3u8",
        "duration": 133
      },
      "5": {
        "path": "/vod-2a265e/10b8ef19608a71f1bfc2e6f6c55a0102/cc3c40da049e4ad697ef995d5b7607f2-a3b89b749c1130ec0e237064d5763b3b-fd.m3u8",
        "duration": 110
      },
      "6": {
        "path": "/vod-2a265e/b0fc5420608a71f1bfeaf7e6f6490102/3cd67f65757b4c359209d0de1c5ab96d-e6a8097923a851fdb1776681df37f273-fd.m3u8",
        "duration": 81
      },
      "7": {
        "path": "/vod-2a265e/d0512125608a71f1bfeaf7e6f6490102/7fea8cb36a9d4271b95c9001866c2386-4d2fde57ca936688bdfc5ade148070a4-fd.m3u8",
        "duration": 93
      },
      "8": {
        "path": "/vod-2a265e/40a3a02a608a71f1bc94e7e6d57b0102/a9c8d85176a14e7da55dbbd60f105cbc-c08b492bea96ee1d4f174ec98d6d1230-fd.m3u8",
        "duration": 103
      },
      "9": {
        "path": "/vod-2a265e/c0b35a30608a71f1bfc2e6f6c55a0102/1f99734260884cdbbac7397dec5bd6ad-4dd1790a267d3d051bdc89a54ceb4f44-fd.m3u8",
        "duration": 60
      },
      "10": {
        "path": "/vod-2a265e/a046df33608a71f1bfc7e6e6d5490102/15d412a7437e456fb9a2d3c1e9799863-a0ecaba118d50fb136726a9a36398e9c-fd.m3u8",
        "duration": 130
      }
    },
    "language": "en"
  },
  {
    "id": "11032",
    "name": "After Falling from a Building, I Leveled Up in a Beast World",
    "poster": "cd428789368347feb6601403f4166786-1782194998.png",
    "count": 60,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/604b4fc06ec971f196d1f6e6c5490102/fd6933772e1344aa93e4530aec521a2b-2c7738c0ff33083ea4ba9347689041e8-fd.m3u8",
        "duration": 97
      },
      "2": {
        "path": "/vod-2a265e/000be5c56ec971f18134e7e7c4590102/a3c9190f23714964861a303cc047977f-ac2b3ec09e1faaa4e4125e25f0fbdc19-fd.m3u8",
        "duration": 76
      },
      "3": {
        "path": "/vod-2a265e/107354ca6ec971f1a537f6f7d6580102/f742fdacf86b467e8d2eef8c9630f432-121afc79bc7431d632af270a7b6f2816-fd.m3u8",
        "duration": 83
      },
      "4": {
        "path": "/vod-2a265e/9038e2ce6ec971f180bdf7e7c65a0102/e129e2625267412c9da3850620e4a145-aeeba1cf8bb786f4e16b624714f04c22-fd.m3u8",
        "duration": 90
      },
      "5": {
        "path": "/vod-2a265e/7054dcd36ec971f1ae58e6e6d5480102/9decbd662c244cb49a298e4d5c1bec78-5d63a53512915b4f02cb62d7d012328f-fd.m3u8",
        "duration": 53
      },
      "6": {
        "path": "/vod-2a265e/c075e5d66ec971f180bdf7e7c65a0102/de177134e9fc4355b78d133161994764-db7c3a0fcc25c21ebbbe1e669d087fc3-fd.m3u8",
        "duration": 109
      },
      "7": {
        "path": "/vod-2a265e/d07844dd6ec971f18142e6f6c55a0102/8af539c809014c1eaff1295949863a2e-b2009888494bac8aa07a5df0058cfe0d-fd.m3u8",
        "duration": 65
      },
      "8": {
        "path": "/vod-2a265e/c01621e16ec971f1a3c5f6f7f45a0102/7050501df07d446ea69f042f2a9395ea-48d8c29c22cea0e33283041c67b1ba9c-fd.m3u8",
        "duration": 60
      },
      "9": {
        "path": "/vod-2a265e/90dc96e46ec971f18134e7e7c4590102/322b0715364c4244aa5c82a0c08c6692-19d4d73b14c4e743bf94166f0db5ac8a-fd.m3u8",
        "duration": 90
      },
      "10": {
        "path": "/vod-2a265e/d019f1e96ec971f1ae58e6e6d5480102/d25a63b075af4f1685714b9a5877dbc0-fbc765f79c37a011cc5660e0fc4daea7-fd.m3u8",
        "duration": 64
      }
    },
    "language": "en"
  },
  {
    "id": "10365",
    "name": "Class Change for All: I Stopped Hiding After Maxing Out My Drop Rate",
    "poster": "1991be6f38d74503b1ff9236e9786910-1780568612.png",
    "count": 70,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/a08c86865fff71f1bff4e7f7d46a0102/c8e2478ee5f541888a543079a2c021c7-f1c012acc626a133a4d042435ff69784-fd.m3u8",
        "duration": 127
      },
      "2": {
        "path": "/vod-2a265e/d062b58d5fff71f1800bf6e7c5680102/7a6d91aec0bd4d36ad50defac5307042-bd3e53a97804e067ddea71fa166bec0e-fd.m3u8",
        "duration": 102
      },
      "3": {
        "path": "/vod-2a265e/c04190935fff71f1bfc1e6e6d5490102/05f73be4f75242108b1068ff0a5a5deb-32e3054f77e9303b4449462b44bbf28a-fd.m3u8",
        "duration": 101
      },
      "4": {
        "path": "/vod-2a265e/c0a846995fff71f1ae9de7f7c46b0102/030dfc05c6f94b708757e9e018066982-a8ee344a2b568cfa1ac0ae5e32ef3381-fd.m3u8",
        "duration": 102
      },
      "5": {
        "path": "/vod-2a265e/10a0449f5fff71f1bfc0e6f6c55a0102/f0ca7a0ed86344a3a5197ccd57e3d7d3-bdc072f84d133522c2792ba7bcab2675-fd.m3u8",
        "duration": 122
      },
      "6": {
        "path": "/vod-2a265e/209722a65fff71f1bfe9f7e6f6490102/932468b46c7a4d7696b9a99bf1657af6-7a712cc15848686d178f029b09b360b1-fd.m3u8",
        "duration": 114
      },
      "7": {
        "path": "/vod-2a265e/a00eb1ac5fff71f1bfc0e6f6c55a0102/2873d688a86a49ba96fe40c138eb9877-b9bec0fb435aad32073a1bbec2ba906a-fd.m3u8",
        "duration": 123
      },
      "8": {
        "path": "/vod-2a265e/d06cf3b35fff71f1bfe9f7e6f6490102/7fdfd3aa9286455f936559fd981706a4-8c1242ec0bd2eee187988fbb5c2ed213-fd.m3u8",
        "duration": 98
      },
      "9": {
        "path": "/vod-2a265e/2044a3b95fff71f1b5abe7f7d7480102/edceda25ff944c50ae4d663a26187f4a-7a1bcf5341424370252c3a7de9ffdbee-fd.m3u8",
        "duration": 86
      },
      "10": {
        "path": "/vod-2a265e/007e98be5fff71f1b5abe7f7d7480102/167e4850cafa467eaca71f073234fecd-2a3dccc90ed9f4eeffcc072df2e6d140-fd.m3u8",
        "duration": 104
      }
    },
    "language": "en"
  },
  {
    "id": "10364",
    "name": "Apocalypse Mini-Mart: Acquiring the Golden Tree at the Start",
    "poster": "2559918e46a9457f8dff6f90858ad080-1780568018.png",
    "count": 67,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/b075b5015ffd71f1b5abe7f7d7480102/43dde730e6e8434789cd79190be80d2d-97fdfe3292f333f93b8c887a9e312431-fd.m3u8",
        "duration": 128
      },
      "2": {
        "path": "/vod-2a265e/b027090b5ffd71f18f72e6f7d4580102/2d0308374095479e8a671b74e8210180-d1544c921e37e1155de4a5d9f200638e-fd.m3u8",
        "duration": 104
      },
      "3": {
        "path": "/vod-2a265e/c0d1d8125ffd71f1bff4e7f7d46a0102/c2b5e64107ca4562b93b71933b9ad7cb-22e12822c1ed3feb514fbb07f992abb0-fd.m3u8",
        "duration": 69
      },
      "4": {
        "path": "/vod-2a265e/f0f506185ffd71f1a2ade6e7d6490102/1c56127941364ab8a5feb80639d3fd2e-f3c3bb67cc6ddca7862706ff1ab2f83f-fd.m3u8",
        "duration": 103
      },
      "5": {
        "path": "/vod-2a265e/c0ecc41f5ffd71f1a2ade6e7d6490102/357aff0689d140b19a796e3b479847bd-e60ec6eadb794162b180db26ea0471a6-fd.m3u8",
        "duration": 109
      },
      "6": {
        "path": "/vod-2a265e/d0e2b1275ffd71f1ae9de7f7c46b0102/888223b672da4e428fcaa5190f98213f-bee65efa3b7705b03e49e0135bf0e99c-fd.m3u8",
        "duration": 95
      },
      "7": {
        "path": "/vod-2a265e/40a8e82e5ffd71f1bc92e7e6d57b0102/36382ec78d964c8e989077761b263c73-d98b40c5abf661a6bef5efcc4e018a38-fd.m3u8",
        "duration": 95
      },
      "8": {
        "path": "/vod-2a265e/6047f0355ffd71f1bfe9f7e6f6490102/b6c2d794e28e4304baeca04dd86177c4-aaf9c291762e0029a6a575c3929fc28e-fd.m3u8",
        "duration": 134
      },
      "9": {
        "path": "/vod-2a265e/703bfb3f5ffd71f1800bf6e7c5680102/1795851b46a64231954d450694cff367-41788f908bafd02c5094617190acce49-fd.m3u8",
        "duration": 108
      },
      "10": {
        "path": "/vod-2a265e/70e502485ffd71f18f72e6f7d4580102/d1e75f587a444eeb834e41ff3877ee3c-5daf69bd7ae1dff310542fbc07b95ed2-fd.m3u8",
        "duration": 123
      }
    },
    "language": "en"
  },
  {
    "id": "11035",
    "name": "Reborn in the 1980s: My Mountain, My Kingdom",
    "poster": "9d61373744994d88a5617a7568cdac24-1782195676.png",
    "count": 67,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/70aae0bd6ecb71f180bdf7e7c65a0102/63f0ccc1b1ee472aad1cd1721b377539-59aa28983295d5652783868e2ba8fd6d-fd.m3u8",
        "duration": 109
      },
      "2": {
        "path": "/vod-2a265e/6003fbc36ecb71f1a3c6f6f7f45a0102/f93644c79d6948ceb1ebccf1c7c6b87f-5a294a6cf73baf35c1696f8b400cb806-fd.m3u8",
        "duration": 227
      },
      "3": {
        "path": "/vod-2a265e/9057f1d06ecb71f18143e6f6c55a0102/be82d8ed254649a48f9b680fa84bb652-9f3de0a02d4d6ea51cfc95d572c8dc8e-fd.m3u8",
        "duration": 105
      },
      "4": {
        "path": "/vod-2a265e/f0f4c5d66ecb71f18143e6f6c55a0102/d32b2e6a6f624b238a443f3308a4636f-ebdaed3d885f1849b9407243d99d1f54-fd.m3u8",
        "duration": 79
      },
      "5": {
        "path": "/vod-2a265e/00564bdb6ecb71f1a537f6f7d6580102/61faab55b8384115911247ba8bcfb937-46702c570b887cf154d2b47ca48db6d5-fd.m3u8",
        "duration": 108
      },
      "6": {
        "path": "/vod-2a265e/70d992e16ecb71f180bdf7e7c65a0102/f618ca1c747e410d99838c696a3cdcf6-2f82299c801ed2a4f12d1a19816264c4-fd.m3u8",
        "duration": 86
      },
      "7": {
        "path": "/vod-2a265e/60339ee66ecb71f196d1f6e6c5490102/e84b5fca06c04d4aa9c754da8d17060a-c116c838a135c5fd91a1ca4a6fad26c0-fd.m3u8",
        "duration": 114
      },
      "8": {
        "path": "/vod-2a265e/906602ed6ecb71f1a3c6f6f7f45a0102/07082cbc01af4e66bcf7d6a750e87564-80745389546f6aa59219dac5605492c1-fd.m3u8",
        "duration": 106
      },
      "9": {
        "path": "/vod-2a265e/40f5f9f26ecb71f18143e6f6c55a0102/1353bfce52e640d7b56cce409f94170e-4f073ed338e9ca7a5ed92aa47009bf46-fd.m3u8",
        "duration": 72
      },
      "10": {
        "path": "/vod-2a265e/b00921f76ecb71f1a537f6f7d6580102/1cd9e9a64a7e492fb0d1aad3d9ef3345-1add90f42b55a716ee4caec78b633932-fd.m3u8",
        "duration": 161
      }
    },
    "language": "en"
  },
  {
    "id": "11028",
    "name": "Al Inicio de las Artes Marciales Supremas, Desperté a las Cuatro Bestias Primordiales",
    "poster": "41b83826063e4fe8b2a5c74ffed4e3d3-1782193694.png",
    "count": 70,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/d008c8f06ec571f1ae58e6e6d5480102/00de7a89171b42dd8abb1a94bb78aaae-e6153f6e929d461550338fa050f04452-fd.m3u8",
        "duration": 163
      },
      "2": {
        "path": "/vod-2a265e/c05e0ffa6ec571f180bcf7e7c65a0102/3632a17a54bf45f2866e963c32b9e615-ac8050a1c1a12168a09be929f1aef97e-fd.m3u8",
        "duration": 132
      },
      "3": {
        "path": "/vod-2a265e/409079016ec671f180bcf7e7c65a0102/94088a8fc7ab4d63a3251653ab9346db-e867634f94a29c4055fccfc7f08061f1-fd.m3u8",
        "duration": 118
      },
      "4": {
        "path": "/vod-2a265e/c0634c086ec671f1ae58e6e6d5480102/5e7fc0950f614d45861ed6f940cb9093-ace7920bac8a15844d7d02595c6d7e81-fd.m3u8",
        "duration": 76
      },
      "5": {
        "path": "/vod-2a265e/30cb7a0c6ec671f1a3c5f6f7f45a0102/480685d302fe4834b6f896cb70aa7e4a-3e44f0cfd469ac3ec36f9d7774de4262-fd.m3u8",
        "duration": 117
      },
      "6": {
        "path": "/vod-2a265e/505b4c126ec671f180bcf7e7c65a0102/fba54c467f654c2796282401de170176-bbb574d518b935690bec10c45492aba8-fd.m3u8",
        "duration": 135
      },
      "7": {
        "path": "/vod-2a265e/e08a2b196ec671f18142e6f6c55a0102/e138f7aecf3347ce86bedbe9b4329018-cd991c03701ded0cfa5a16f235ff7d35-fd.m3u8",
        "duration": 145
      },
      "8": {
        "path": "/vod-2a265e/10ee04206ec671f1a3c5f6f7f45a0102/51c0c6b4513f4ec2bba806130979b225-0c79f3c127851a7b2308f7d2034edf24-fd.m3u8",
        "duration": 173
      },
      "9": {
        "path": "/vod-2a265e/908d2d286ec671f1a537f6f7d6580102/40af3b584998462dbfc0a4197b7185b8-6a51478e7bb1755f135541300e85ee96-fd.m3u8",
        "duration": 127
      },
      "10": {
        "path": "/vod-2a265e/60b8952e6ec671f1a537f6f7d6580102/bc4bb71e26c44457a894242fc4722ff6-4ed26ac623e1bbfbe1cab6f75af66893-fd.m3u8",
        "duration": 145
      }
    },
    "language": "es"
  },
  {
    "id": "11022",
    "name": "Apocalypse: My Ingredients Are All S-Rank Aberrations",
    "poster": "768a5c731fa74358b0fe3cb6a9e4cb03-1782184643.png",
    "count": 60,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/a007e8206eb171f180c1e6f6c44a0102/b2c5d0ec351d40c784791e79d7d91502-750a335c9d408bc03c778518b41f4441-fd.m3u8",
        "duration": 112
      },
      "2": {
        "path": "/vod-2a265e/b01639296eb171f18141e6f6c55a0102/1695fd9c42d94d89bebffd66a61e4ceb-b9af37d01d539cb9c9a04106423ba88d-fd.m3u8",
        "duration": 139
      },
      "3": {
        "path": "/vod-2a265e/507a6c336eb171f1a534f6f7d6580102/44ba3621e4bd4b69a9ccdbe0e3f51176-86e6070624645c25df565a998260fcda-fd.m3u8",
        "duration": 108
      },
      "4": {
        "path": "/vod-2a265e/20883b3b6eb171f180bbf7e7c65a0102/87b25f25fbaa41bd93cca1878b6e8aa3-d46abb25441896806b2c4b102546b1e0-fd.m3u8",
        "duration": 118
      },
      "5": {
        "path": "/vod-2a265e/403a1f446eb171f1a534f6f7d6580102/d07c2b36e8354bd0af54ea9ded8cb3ac-75dc878ba916f977c91dad3713c4071d-fd.m3u8",
        "duration": 141
      },
      "6": {
        "path": "/vod-2a265e/709ecb4e6eb171f18544e6e7c74a0102/0d0d9d52300240b3a5e3db70f007e7b2-10b9a12b3372a97331463b17d4fee5a4-fd.m3u8",
        "duration": 140
      },
      "7": {
        "path": "/vod-2a265e/d0ebbe586eb171f18133e7e7c4590102/78fdb043df1746688e5053bb196c739b-aabc40f92af3ba3db2b1ed8537274b3e-fd.m3u8",
        "duration": 122
      },
      "8": {
        "path": "/vod-2a265e/c003bd616eb171f1ae56e6e6d5480102/d8356b5fa690452ca871660de8e36293-cfcaac59249b3f1fe21c2cb79715ec8b-fd.m3u8",
        "duration": 131
      },
      "9": {
        "path": "/vod-2a265e/f01e906b6eb171f18544e6e7c74a0102/d3da74e63b224cac857598e2dd8f9f70-aefdd0e3fea33619be150293b096ae76-fd.m3u8",
        "duration": 141
      },
      "10": {
        "path": "/vod-2a265e/70745f766eb171f1a5e2f6f7c4590102/e7ab91077ef84cec8c36633964e464ee-8c6b717b49a73beb0d364e817a7c6664-fd.m3u8",
        "duration": 145
      }
    },
    "language": "en"
  },
  {
    "id": "10423",
    "name": "I Mistook the Empress for a MechaWhy Is This Switch Acting Weird?",
    "poster": "40d70507d3244f8980faa4dcf6caef27-1780886435.png",
    "count": 74,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/705d8af662e271f1bff9f7e6f6490102/eda310fdf98f4c0cb0a3d610e49e52be-916f38ba158b53f4392c1187bbe71854-fd.m3u8",
        "duration": 155
      },
      "2": {
        "path": "/vod-2a265e/50b64dff62e271f1bfd0e6f6c55a0102/71e2436a2e2849d2b8b0836ae27538f6-f22f86ed3b36a50aeb019e12f1664c0c-fd.m3u8",
        "duration": 128
      },
      "3": {
        "path": "/vod-2a265e/c046780662e371f18001e7f7d46a0102/adf6d0886d5e4923ad9feb23107674ee-a96da0bc951ffbeab75f0cbf40738a48-fd.m3u8",
        "duration": 114
      },
      "4": {
        "path": "/vod-2a265e/3026040d62e371f1bff9f7e6f6490102/1a80b533ca1342e58c8afa6e4e8fbeaa-87267283961f206f03844a8e86b1eb61-fd.m3u8",
        "duration": 118
      },
      "5": {
        "path": "/vod-2a265e/40ffe61362e371f1bfd0e6f6c55a0102/fd4f26307033437e96dd7aa5697da6ab-1c5f92e4e8d21c059e9de41f56e3efe9-fd.m3u8",
        "duration": 129
      },
      "6": {
        "path": "/vod-2a265e/b0e2181b62e371f1aeb2e7f7c46b0102/316678743d0f47e6bc04b5f728799507-6186aa0cdb98df9ffd4d15372fcc2524-fd.m3u8",
        "duration": 103
      },
      "7": {
        "path": "/vod-2a265e/b0caf82062e371f1a2bde6e7d6490102/68f72c82867c496fa9596875e383bf91-9725942eb5033b14db43826a73f49354-fd.m3u8",
        "duration": 147
      },
      "8": {
        "path": "/vod-2a265e/2010682962e371f1aeb2e7f7c46b0102/1b269513425246d7b589292da18a516e-378356d53cd1323ac651e0617502f227-fd.m3u8",
        "duration": 126
      },
      "9": {
        "path": "/vod-2a265e/60fd6f3062e371f18001e7f7d46a0102/d92a83b34f58481fa47bcde472a73eea-96dab720cfa9cbb4173d5e93ed021d35-fd.m3u8",
        "duration": 174
      },
      "10": {
        "path": "/vod-2a265e/50c1753a62e371f1aeb2e7f7c46b0102/a5b8f8ed048f45c79a9d3af261ab88dd-3a85daa2fd6a2a5acb52a68da3a9e0c7-fd.m3u8",
        "duration": 149
      }
    },
    "language": "en"
  },
  {
    "id": "11024",
    "name": "Cataclysm Descends: I Have a Mobile Fortress",
    "poster": "94f3f3685f43441bbd0e18fa45f2d461-1782184547.png",
    "count": 80,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/106b74596eaf71f1a5e2f6f7c4590102/0b186ada50a4427abc41f767a4ff1e9c-b70bc0be2446fa47a92cbf3a2b7f4aca-fd.m3u8",
        "duration": 123
      },
      "2": {
        "path": "/vod-2a265e/d05487606eaf71f18133e7e7c4590102/3f22345e50564e5cb0c410d3c1cb20a3-0604761688b75d159eb74b0dc25c4acc-fd.m3u8",
        "duration": 94
      },
      "3": {
        "path": "/vod-2a265e/50eb01666eaf71f180bbf7e7c65a0102/5627a93ba96a4a20aef8cb20a9cb8e7e-9011ffbcdbef37448962bc93b51d50e1-fd.m3u8",
        "duration": 138
      },
      "4": {
        "path": "/vod-2a265e/2071bd6d6eaf71f1a533f6f7d6580102/765a05ed9c2f47aaad50b05651eab58e-e55d527eb1ffed686871848d361e5230-fd.m3u8",
        "duration": 92
      },
      "5": {
        "path": "/vod-2a265e/40207b726eaf71f18141e6f6c55a0102/d4e1619f687b42c1a6dc6a6a9f457545-abfc0edfa7cf9f5fc3a89f89cebc3ed2-fd.m3u8",
        "duration": 126
      },
      "6": {
        "path": "/vod-2a265e/60351c796eaf71f180bbf7e7c65a0102/03cdcebc67ba4f22bb879a4aeb2bf3b5-12f6bf97ab6ee9eba5cec7c98b036bdc-fd.m3u8",
        "duration": 108
      },
      "7": {
        "path": "/vod-2a265e/201ecd7e6eaf71f1a3c4f6f7f45a0102/3a60ffc785c64dcaa8d2861e5f4f3370-db2bb7d142b8d07342939fb800efbeeb-fd.m3u8",
        "duration": 60
      },
      "8": {
        "path": "/vod-2a265e/107523826eaf71f18544e6e7c74a0102/9e1021c114e24d539909c33c39500c6a-af066acd3b669e08fcbfa4f3e20a7fb3-fd.m3u8",
        "duration": 108
      },
      "9": {
        "path": "/vod-2a265e/d0617a886eaf71f1a3c4f6f7f45a0102/095bcd263dc04759aec5f55369111809-0cb6680e8e120d7103fbca7cbb98c5d1-fd.m3u8",
        "duration": 128
      },
      "10": {
        "path": "/vod-2a265e/7095c78f6eaf71f1ae56e6e6d5480102/ed2d5aa5da6a4c0d91474b91d9261a0b-fe37dc66804395a08026aa46db705a6a-fd.m3u8",
        "duration": 106
      }
    },
    "language": "en"
  },
  {
    "id": "11027",
    "name": "High Martial: I Awakened the Four Primordial Beasts at the Start",
    "poster": "ce027ff63a3a4049b6d26c97a43a5fad-1782193463.png",
    "count": 70,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/d008c8f06ec571f1ae58e6e6d5480102/00de7a89171b42dd8abb1a94bb78aaae-e6153f6e929d461550338fa050f04452-fd.m3u8",
        "duration": 163
      },
      "2": {
        "path": "/vod-2a265e/c05e0ffa6ec571f180bcf7e7c65a0102/3632a17a54bf45f2866e963c32b9e615-ac8050a1c1a12168a09be929f1aef97e-fd.m3u8",
        "duration": 132
      },
      "3": {
        "path": "/vod-2a265e/409079016ec671f180bcf7e7c65a0102/94088a8fc7ab4d63a3251653ab9346db-e867634f94a29c4055fccfc7f08061f1-fd.m3u8",
        "duration": 118
      },
      "4": {
        "path": "/vod-2a265e/c0634c086ec671f1ae58e6e6d5480102/5e7fc0950f614d45861ed6f940cb9093-ace7920bac8a15844d7d02595c6d7e81-fd.m3u8",
        "duration": 76
      },
      "5": {
        "path": "/vod-2a265e/30cb7a0c6ec671f1a3c5f6f7f45a0102/480685d302fe4834b6f896cb70aa7e4a-3e44f0cfd469ac3ec36f9d7774de4262-fd.m3u8",
        "duration": 117
      },
      "6": {
        "path": "/vod-2a265e/505b4c126ec671f180bcf7e7c65a0102/fba54c467f654c2796282401de170176-bbb574d518b935690bec10c45492aba8-fd.m3u8",
        "duration": 135
      },
      "7": {
        "path": "/vod-2a265e/e08a2b196ec671f18142e6f6c55a0102/e138f7aecf3347ce86bedbe9b4329018-cd991c03701ded0cfa5a16f235ff7d35-fd.m3u8",
        "duration": 145
      },
      "8": {
        "path": "/vod-2a265e/10ee04206ec671f1a3c5f6f7f45a0102/51c0c6b4513f4ec2bba806130979b225-0c79f3c127851a7b2308f7d2034edf24-fd.m3u8",
        "duration": 173
      },
      "9": {
        "path": "/vod-2a265e/908d2d286ec671f1a537f6f7d6580102/40af3b584998462dbfc0a4197b7185b8-6a51478e7bb1755f135541300e85ee96-fd.m3u8",
        "duration": 127
      },
      "10": {
        "path": "/vod-2a265e/60b8952e6ec671f1a537f6f7d6580102/bc4bb71e26c44457a894242fc4722ff6-4ed26ac623e1bbfbe1cab6f75af66893-fd.m3u8",
        "duration": 145
      }
    },
    "language": "en"
  },
  {
    "id": "11018",
    "name": "Fortune Has ArrivedEveryone Step Aside!",
    "poster": "03c865ae11ff4074ae2fb1b7a5ca02fc-1782178706.png",
    "count": 60,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/a0ca9a096ea371f180bde6f6c44a0102/371f3851a3bc4a8fbe57b9ac46bbd188-51791bab2c4eb2d6f1585322f2271d1f-fd.m3u8",
        "duration": 174
      },
      "2": {
        "path": "/vod-2a265e/7010ba106ea371f1a3c0f6f7f45a0102/abed28aac2df41c8a38b4ba5b8e16ea4-10df2fb53620533e3c935f07f1f80de4-fd.m3u8",
        "duration": 138
      },
      "3": {
        "path": "/vod-2a265e/a0f78f146ea371f18133e7e7c4590102/dbf6bf0f89cc4745878fe88e7eab2401-7170b5dbb7d91613975f405d4ea9b3cc-fd.m3u8",
        "duration": 172
      },
      "4": {
        "path": "/vod-2a265e/e0d1bb196ea371f18543e6e7c74a0102/11af67f86ea44b019c94f4f576a34ebc-f0b6702c1b00da6cb929cffda0444819-fd.m3u8",
        "duration": 139
      },
      "5": {
        "path": "/vod-2a265e/90d73d1e6ea371f1ae55e6e6d5480102/fe525be2147c4bd5845ef1db2365fb03-552f4c98db678f65fcb75dcc51cf2e62-fd.m3u8",
        "duration": 114
      },
      "6": {
        "path": "/vod-2a265e/a085d1216ea371f1a3c0f6f7f45a0102/79fc8cae4aae4cbc8169647eca644e84-415a38fe4e6aa837619ae71e3aa61f24-fd.m3u8",
        "duration": 103
      },
      "7": {
        "path": "/vod-2a265e/f083b9276ea371f180bde6f6c44a0102/1228af37992946deb45b50fc3bbfd97a-e25c0e2c749c66641d8f8050823d304e-fd.m3u8",
        "duration": 148
      },
      "8": {
        "path": "/vod-2a265e/101d39306ea371f1813de6f6c55a0102/93fa0aebe0c04487baa609357c664555-e0fe1cfb2aa04e74d36bf798bdabd17e-fd.m3u8",
        "duration": 129
      },
      "9": {
        "path": "/vod-2a265e/409bc9376ea371f1a5e1f6f7c4590102/6ef30e8cf5684f8fb7660c9b8d4f9add-58e799d6ff1cf79642957ded28bcc62c-fd.m3u8",
        "duration": 123
      },
      "10": {
        "path": "/vod-2a265e/601cd63e6ea371f180baf7e7c65a0102/24feba8054c042f09cca69e7d456b103-e897122d7eb57575ca0880cc5d50e8df-fd.m3u8",
        "duration": 157
      }
    },
    "language": "en"
  },
  {
    "id": "10427",
    "name": "全員震撼！俺が華洲の神を覚醒させた！",
    "poster": "e46e8cef018b47e18d3da0c474663920-1780911302.png",
    "count": 70,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/c0dedab7608471f1bc94e7e6d57b0102/e06da7a9271645b58e8685ccb0b0dbeb-7b6356076d883dea516f53eb5c501923-fd.m3u8",
        "duration": 179
      },
      "2": {
        "path": "/vod-2a265e/60e63ac4608471f1bfc2e6f6c55a0102/e99abf0c395a4453ae74682297fbbe2f-b0264e8110c1f7d23495627f3e6d91c2-fd.m3u8",
        "duration": 113
      },
      "3": {
        "path": "/vod-2a265e/108d34c9608471f1bfeaf7e6f6490102/3a01eb26859c440580b629cd15c57645-07b20d324de663f6f084ab81fd85c805-fd.m3u8",
        "duration": 148
      },
      "4": {
        "path": "/vod-2a265e/804ce3d1608471f1bc94e7e6d57b0102/b79b68259b0d407491d24d69925556a0-65b419469344002131e0c25438797d67-fd.m3u8",
        "duration": 160
      },
      "5": {
        "path": "/vod-2a265e/a0026ddb608471f1bfeaf7e6f6490102/13410c65f9684bbf8850c5a8b662919c-4c86dff2da18d89623e95fb77bedc403-fd.m3u8",
        "duration": 105
      },
      "6": {
        "path": "/vod-2a265e/f0f280e1608471f1bfc2e6f6c55a0102/d70e727499444be1bb4f5141743b6fb4-fcc0371bf79222b1a1f1935726889799-fd.m3u8",
        "duration": 121
      },
      "7": {
        "path": "/vod-2a265e/20fb06e7608471f1ae9fe7f7c46b0102/ca8895455cde446f83cc04a225eda077-c097ac03871b17c6cd3d3160fc746169-fd.m3u8",
        "duration": 165
      },
      "8": {
        "path": "/vod-2a265e/20aaa5ee608471f1bfc2e6f6c55a0102/8849cad309354453906d1c34c3ff12bf-5dee067efe4bea0521d32ea49c95ba30-fd.m3u8",
        "duration": 180
      },
      "9": {
        "path": "/vod-2a265e/40318dfb608471f1b5b1e7f7d7480102/dee4d3bf32de426ab20c79a197e71f8c-7fa5de4559614cbd2755a0500957c7d4-fd.m3u8",
        "duration": 180
      },
      "10": {
        "path": "/vod-2a265e/e0d96408608571f1bc94e7e6d57b0102/8deafee5ecc4424fa88aaf9fa0bc18d5-7582284bb84849d81503094edabfdabc-fd.m3u8",
        "duration": 180
      }
    },
    "language": "ja"
  },
  {
    "id": "10425",
    "name": "Reborn as a Virus: The Goddess Is Bound to Me",
    "poster": "8cf387ec77794c6681326843013323ed-1780890553.png",
    "count": 69,
    "episodes": {
      "1": {
        "path": "/vod-2a265e/f093828462ec71f1a2bde6e7d6490102/a4441c3be9964c8b9215134456417e86-f7322f55a91235471cf68dc13db3d8bf-fd.m3u8",
        "duration": 115
      },
      "2": {
        "path": "/vod-2a265e/30a0e78c62ec71f1a2bde6e7d6490102/0175b27af5f345d1b797c86a87fe0552-9be301bfe71653380cff877edf589ec4-fd.m3u8",
        "duration": 111
      },
      "3": {
        "path": "/vod-2a265e/70ff539562ec71f1bfd1e6f6c55a0102/0762d582febb4ad6a9efcd4b4e3288de-a465cfb755f86e04e758756bfe2816df-fd.m3u8",
        "duration": 122
      },
      "4": {
        "path": "/vod-2a265e/403a549e62ec71f18020f6e7c5680102/a4aafce4f3b8404d9517559cb7af6e52-23a75602448379b2e8157625f279a0f4-fd.m3u8",
        "duration": 105
      },
      "5": {
        "path": "/vod-2a265e/504e3ca662ec71f1bfd7e6e6d5490102/67a90d5e75b34361bd270b8a2c92b157-b7d334a890dee62e8022b9f5b82e2131-fd.m3u8",
        "duration": 93
      },
      "6": {
        "path": "/vod-2a265e/90dfffac62ec71f1bca2e7e6d57b0102/7590e8bdbcbe457892ebf6fcee2c3e5b-951be5444db9e61e3d20e313db279493-fd.m3u8",
        "duration": 99
      },
      "7": {
        "path": "/vod-2a265e/d0a038b462ec71f1b5bfe7f7d7480102/1433521b6db64ac99eb0ea753b29a004-6dc45716caf255db5aba6ff193e5fcbf-fd.m3u8",
        "duration": 139
      },
      "8": {
        "path": "/vod-2a265e/906e14be62ec71f18f82e6f7d4580102/2807660cbcd142e69357f688c3fac8ef-c7c73c5447bfbb1d801cbc7815281e7d-fd.m3u8",
        "duration": 108
      },
      "9": {
        "path": "/vod-2a265e/006866c662ec71f1a2bde6e7d6490102/7e28d18e014e4c97a913ab8812b344dd-6006a24218057fbf0f4867c1c86c26ba-fd.m3u8",
        "duration": 120
      },
      "10": {
        "path": "/vod-2a265e/409419cf62ec71f1bff9f7e6f6490102/a7795d87f3a043d29e8063701d8d460e-4fe43bc019db3464c87d17447205b4e7-fd.m3u8",
        "duration": 112
      }
    },
    "language": "en"
  }
];
const highOrigin="https://bakoss.hishorttv.com";
function highDetail(key){
  const card=highTrials.find(c=>c.id===key);
  if(!card)return null;
  const rows=Object.keys(card.episodes).map(e=>({s:1,e:Number(e)}));
  return {key,title:card.name,poster:"https://image.fishnovel.com/short/pro/"+card.poster,
    eng:card.language==="en",rows};
}
async function highEpisode(key,episode){
  const card=highTrials.find(c=>c.id===key);
  if(!card)return null;
  const media=card.episodes[episode];
  if(!media)return null;
  const url=highOrigin+media.path;
  const response=await request(url,{credentials:"omit"});
  if(response.url && response.url!==url)return null;
  const hls=(await response.text()).trim();
  if(!hls.startsWith("#EXTM3U") || !hls.includes("#EXT-X-ENDLIST") ||
      /#EXT-X-(?:KEY|SESSION-KEY|STREAM-INF)|URI=|[?\\]/i.test(hls))return null;
  const pieces=hls.split(/\r?\n/).filter(t=>t && !t.startsWith("#"));
  if(!pieces.length || pieces.some(t=>!(/^[a-zA-Z0-9_-]+\.ts$/.test(t) ||
    (t.startsWith(highOrigin+"/") && t.endsWith(".ts")))))return null;
  let duration=0;
  for(const line of hls.split(/\r?\n/)){
    if(line.startsWith("#EXTINF:"))duration+=Number(line.slice(8).split(",")[0]);
  }
  if(!Number.isFinite(duration)||Math.abs(duration-media.duration)>1)return null;
  return {s:1,e:episode,url,headers:{Referer:"https://m.hishort.tv/"}};
}

const MICRO="https://www.janzhoutec.com";
const microTrials=[
  ["letting-go",1,"The Art of Letting Go","Romance","oYc5UCfR9Nv8u8OXgAn50xkDwwieTRBPeASLgY"],
  ["housewife",2,"From Abused Housewife to Star","Family","ow6CZP34erfTqABLgfpQLs8cg6ZNAgB3WvqERg"],
  ["divorce",3,"After Divorce I Rule the World","Family","og8glhsdAce1aAPROYqNQTR6lAKeCBA4mPBpHH"]
];
async function microPreview(key){
  const trial=microTrials.find(t=>t[0]===key);
  if(!trial)return null;
  const [,slide,title,genre,mediaId]=trial;
  const page=MICRO+"/player.html?slide="+slide;
  const html=await (await request(page)).text();
  const block=html.match(/\bconst\s+slideVideoUrls\s*=\s*\{([^{}]+)\}/)?.[1];
  if(!block)return null;
  const pattern=/(?:^|,)\s*([0-9]+)\s*:\s*['"](https:\/\/drama\.janzhoutec\.com\/([A-Za-z0-9_-]+)\.mp4)['"]/g;
  let match,media=null;
  while((match=pattern.exec(block))){
    if(Number(match[1])!==slide)continue;
    if(media || match[3]!==mediaId)return null;
    media=match[2];
  }
  if(!media)return null;
  return {key,title:title+" · Önizleme",poster:MICRO+"/imgs/banner/banner_rw_"+slide+".png",
    genres:[genre],eng:true,rows:[{s:1,e:1,url:media,headers:{Referer:MICRO+"/"}}]};
}

const MINUTE="https://minutedrama.com";
const minuteKey=/^([1-9][0-9]{0,11})_([a-z0-9-]{1,160})$/;
async function minutePage(page) {
  if(page!==1)return {items:[],more:false};
  const html=await (await request(MINUTE+"/en/")).text();
  const links=/<a[^>]*href="\/en\/tv-desc\/([a-z0-9-]+)\/([1-9][0-9]*)"[^>]*>\s*(?:<div[^>]*>\s*){0,3}<img\b([^>]+)>/g;
  const items=new Map();
  let m;
  while((m=links.exec(html))){
    const key=m[2]+"_"+m[1];
    const poster=m[3].match(/(?:data-)?src="(https:\/\/minutedrama\.com\/cover\/[^"?&]+)"/)?.[1];
    const title=m[3].match(/alt="([^"]+)"/)?.[1];
    if(title && minuteKey.test(key) && !items.has(key))items.set(key,{key,title,poster});
  }
  return {items:[...items.values()],more:false};
}
async function minutePreview(item) {
  const key=minuteKey.exec(item.key);
  if(!key)return null;
  const slug=key[2]+"/"+key[1];
  const html=await (await request(MINUTE+"/en/tv-detail/"+slug,{headers:{Referer:MINUTE+"/en/tv-desc/"+slug}})).text();
  if(!html.includes('let tvId = "'+key[1]+'";') || !html.includes('data-lang="en"'))return null;
  // Only the first public episode. Continuing requires the publisher's own player.
  const first=html.split('window.videoData = [')[1]?.split('},')[0];
  if(!first || !/episodeNumber:\s*1\s*,/.test(first) || !/index:\s*0\s*,/.test(first))return null;
  const url=first.match(/videoUrl:\s*"([^"]+)"/)?.[1];
  if(!publicMedia(url,["cdn3.minutedrama.com"]))return null;
  const subs=[];
  if(html.includes("https://sf.minutedrama.com/vtt/") && /videoId:\s*"1"/.test(first) && /textTrackUrl:\s*"https:\/\/sf\.minutedrama\.com\/vtt\//.test(first)) {
    const tracks=/class="subtitle-option[^"]*" data-lang="([a-z]{2,3}(?:-[a-z]{2})?)"\s+data-version="([0-9]{1,3})"/g;
    let t;
    while((t=tracks.exec(html))){
      const lang=t[1];
      if(!subs.some(row=>row.lang===lang))subs.push({lang,url:"https://sf.minutedrama.com/vtt/"+lang+"/version-"+t[2]+"/"+key[1]+"_1_"+lang+".vtt"});
    }
  }
  const title=item.title && !item.title.endsWith(" · Önizleme") ? item.title+" · Önizleme" : item.title;
  return {...item,title,eng:true,languages:subs.map(t=>t.lang),rows:[{s:1,e:1,url,subs,headers:{Referer:MINUTE+"/"}}]};
}

async function catalogPage(source,page,cursor) {
  if(source==="hi")return {items:page===1?highTrials.map(c=>({key:c.id})):[],more:false};
  if(source==="micro")return {items:page===1?microTrials.map(([key])=>({key})):[],more:false};
  if(source==="minute")return minutePage(page);
  if (source==="box") {
    const data=await boxPage(page===1?"/tr/browse":"/tr/browse/0/"+page);
    if(data.pageNo!==page || !Number.isInteger(data.pages)) throw Error("Invalid DramaBox page");
    return {items:data.bookList.filter(b=>b.simpleLanguage==="tr").map(b=>({key:String(b.bookId)})),more:page<data.pages};
  }
  if (source==="mini" || source==="vakti") {
    const mini=source==="mini";
    const path=mini?"/yeni-eklenenler/"+(page===1?"":"page/"+page+"/"):"/diziler"+(page===1?"":"?page="+page);
    const html=await (await request((mini?MINI:VAKTI)+path)).text();
    const links=mini ? /href="https:\/\/minidiziizle\.com\/icerik\/([a-z0-9-]+)\/"/g : /href="(?:https:\/\/dramavakti\.com)?\/dizi\/([a-z0-9-]+)"/g;
    const keys=new Set();
    let m;
    while ((m=links.exec(html))) keys.add(m[1]);
    const next=mini?"/yeni-eklenenler/page/"+(page+1)+"/":"/diziler?page="+(page+1);
    return {items:[...keys].map(key=>({key})),more:html.includes(next+'"')};
  }
  if (source==="net") {
    const base=NET+"/drama/all-plots";
    const html=await (await publisherPage(base+(page===1?"":"/page/"+page))).text();
    const pattern=/href="\/tr\/episode\/([A-Za-z0-9çğıöşüÇĞİÖŞÜ-]+-\d{10,25})"/g;
    const ids=new Set();
    let link;
    while ((link=pattern.exec(html))) ids.add(encodeURIComponent(link[1]).replace(/%/g,"_"));
    return {items:[...ids].map(key=>({key})),more:html.includes("/tr/drama/all-plots/page/"+(page+1)+'"')};
  }
  if (source==="full") {
    const shows=await json(FULL+"/api/series?page="+page);
    if (!Array.isArray(shows)) throw new Error("Invalid series page");
    return {items:shows.map(show=>({key:show.slug,slug:show.slug,title:show.title,
      poster:show.poster?.startsWith("/")?FULL+show.poster:show.poster,
      excluded:show.type!=="series" || show.is_premium!==0})),more:shows.length>0};
  }
  if (source==="any") {
    const result=await anyRead("/browse?lang=tr&sort=newest&limit=18"+(cursor?"&cursor="+encodeURIComponent(cursor):""));
    const next=result.page?.next;
    return {items:result.data.filter(i=>Number.isSafeInteger(i.title_id)&&i.title_id>0)
      .map(i=>({key:String(i.title_id),title:i.name,poster:i.cover_url})),more:!!next,cursor:next};
  }
  if (source==="bamcle") {
    const data=await json(BAM+"/content?sort=latest&page="+page);
    if (+data.page!==page || !(+data.pages>=1)) throw new Error("Invalid catalogue page");
    return {items:data.items.map(i=>({key:i.slug,title:i.title,poster:i.poster_vertical || i.poster_horizontal,
      excluded:i.type!=="series" || !!i.is_locked || !!i.is_premium})),more:page<Number(data.pages)};
  }
  if (source==="great") {
    const state=goodState(await (await publisherPage(GREAT+"/dramas/playlets"+(page===1?"":"?page="+page))).text());
    return {items:state.Browse.bookList.map(b=>({key:b.bookResourceUrl,title:b.bookName,poster:b.cover})),
      more:page<Number(state.Browse.totalPage)};
  }
  const data=await json(seriesEndpoint(source)+"?pageSize=100"+(cursor?"&pageToken="+encodeURIComponent(cursor):""));
  return {items:data.documents.map(seriesCard),more:!!data.nextPageToken,cursor:data.nextPageToken};
}

async function catalogDetail(source,item) {
  if (!validKey(item.key) || item.excluded) return null;
  if (source==="hi")return highDetail(item.key);
  if (source==="micro")return microPreview(item.key);
  if (source==="minute")return minutePreview(item);
  if (source==="box")return boxDetail(item.key);
  if (source==="mini" || source==="vakti") return siteDetail(source,item.key);
  if (source==="full") return fullDetail(item);
  if (source==="net") {
    const detail=await netPage(item.key,1);
    if (!detail) return null;
    return {key:item.key,title:detail.title,poster:detail.poster,rows:numbers(detail.open.map(c=>c.episodeNo)),
      genres:detail.genres,languages:detail.episode.subs.map(t=>t.lang),tr:detail.episode.subs.some(t=>turkish(t.lang))};
  }
  const details={};
  const rows=await episodes(source,item.key,details);
  return {...item,...details,rows,languages:rows.flatMap(r=>(r.subs||[]).map(t=>t.lang)),tr:rows.some(row=>row.subs?.some(t=>turkish(t.lang)))};
}
function turkish(code) {
  return typeof code==="string" && /^(tr|tur|türkçe)([-_]|$)/i.test(code);
}
function normalize(rows) {
  const unique = new Set();
  return rows.filter(row => {
    if (![row.s,row.e].every(x => Number.isSafeInteger(x) && x>0)) return false;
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

async function episodes(source,key,details={}) {
  if (source==="hi")return highDetail(key)?.rows || [];
  if (source==="micro")return (await microPreview(key))?.rows || [];
  if (source==="minute")return (await minutePreview({key}))?.rows || [];
  if (source==="box")return (await boxDetail(key))?.rows || [];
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
    details.eng=c.language==="en";
    details.genres=(c.genres||[]).map(g=>g.name);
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
    const html=await (await publisherPage(GREAT+"/drama/"+key)).text();
    const info=goodState(html).BookInfoModule;
    if (info.book?.bookResourceUrl && info.book.bookResourceUrl!==key) return [];
    details.eng=info.book?.language==="ENGLISH";
    details.genres=(info.book?.genreList||[]).map(g=>g.name);
    return normalize((info.chapterVoList||[]).filter(c=>Number(c.price)===0 && publicMedia(c.m3u8Path,["v3.goodshort.com","v2.goodshort.com","v1.goodshort.com"]))
      .map(c=>({s:1,e:Number(c.index)+1,title:c.chapterName,url:c.m3u8Path,subs:[]})));
  }
  const rows=[],seen=new Set();
  let cursor;
  do {
    const url=seriesEndpoint(source)+"/"+key+"/episodes?pageSize=300"+(cursor?"&pageToken="+encodeURIComponent(cursor):"");
    const data=await json(url);
    rows.push(...firestoreRows(data,source));
    cursor=data.nextPageToken;
    if (cursor && seen.has(cursor)) throw new Error("Repeated episode cursor");
    seen.add(cursor);
  } while(cursor);
  return normalize(rows);
}
function parseId(raw, season, episode) {
  const match=/^adn-(bamcle|great|muse|my|net|full|any|vakti|mini|box|minute|micro|hi)-([A-Za-z0-9][A-Za-z0-9_-]{0,189})(?::([1-9]\d*):([1-9]\d*))?$/.exec(String(raw));
  if (!match) return null;
  const s=Number(season || match[3] || 1), e=Number(episode || match[4]);
  if (![s,e].every(n=>Number.isSafeInteger(n) && n>=1)) return null;
  if (match[3] && (Number(match[3])!==s || Number(match[4])!==e)) return null;
  return {source:match[1],key:match[2],s,e};
}
// During the same catalogue operation use the just-validated chapter list once.
async function probeFirst(source,item) {
  const row=source==="mini" ? await miniEpisode(item.key,1,item.rows)
    : source==="any" ? await anyEpisode(item.key,1,item.rows) : null;
  if(source==="mini" || source==="any")return row?[{subtitles:row.subs||[]}]:[];
  return getStreams("adn-"+source+"-"+item.key,"series",1,1);
}
async function getStreams(id, mediaType, season, episode) {
  const req=parseId(id,season,episode);
  if (!req || !["series","tv","show"].includes(String(mediaType).toLowerCase())) return [];
  try {
    if (!["bamcle","muse","my","full"].includes(req.source) && req.s!==1) return [];
    if (["minute","micro"].includes(req.source) && req.e!==1) return [];
    let row;
    switch(req.source) {
      case "hi": row=await highEpisode(req.key,req.e); break;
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
    if (req.source==="net") headers.Referer=selectedOrigin("https://netshort.com")+"/";
    if (req.source==="great") headers.Referer=selectedOrigin(GREAT)+"/";
    const langs=new Set((row.subs||[]).map(t=>String(t.lang||"").toLowerCase().split(/[-_]/)[0]).filter(x=>/^[a-z]{2}$/.test(x)));
    const badges=[];
    if(langs.size>1)badges.push("Multi Lang");
    if(langs.has("en")||["minute","micro"].includes(req.source)|| (req.source==="hi" && highDetail(req.key)?.eng))badges.push("Eng Lang");
    if(langs.has("tr"))badges.push("Turkish Sub");
    if(req.source==="mini" && req.key.includes("_dublaj_"))badges.push("Turkish Dub");
    return [{name:NAME,title:[LABELS[req.source],...badges].join(" · ")+" · "+req.s+". sezon "+req.e+". bölüm",url,headers,
      subtitles:(row.subs||[]).map(t=>({url:t.url,lang:t.lang,language:t.lang}))}];
  } catch (_) { return []; }
}
module.exports={getStreams,probeFirst,netModel,episodes,recentSeries,catalogPage,catalogDetail,validKey,parseId,firestoreRows,LABELS,NAME};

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
async function anyEpisode(key,episode) {
  const entry=(await anyEpisodes(key,episode)).find(r=>r.e===episode);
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
// HiShort Free > Weekly Picks. Each public trial is verified independently;
// no app session, later episodes, expiring links or inferred playlist paths.
const highTrials=[
  {
    "id": "10367",
    "name": "The Whole World Was Shocked! I Awakened the Gods of Huazhou",
    "poster": "808b0e5e8ce44606a975c8d14a3ab9e0-1780625891.png",
    "path": "/vod-2a265e/c0dedab7608471f1bc94e7e6d57b0102/e06da7a9271645b58e8685ccb0b0dbeb-7b6356076d883dea516f53eb5c501923-fd.m3u8",
    "duration": 179
  },
  {
    "id": "10369",
    "name": "I'm Being Pressured to Marry in a Paranormal World",
    "poster": "f2f84b5f9bed4012820726de3f564928-1780627033.png",
    "path": "/vod-2a265e/90db6c4c608771f1bfeaf7e6f6490102/3b4751d2620f4bf68b229f21886ee8a4-5000bcb6e27bd9fa07a137f918656ee3-fd.m3u8",
    "duration": 150
  },
  {
    "id": "10371",
    "name": "The Homeland I Can't Leave Behind",
    "poster": "5b9a0dd23a3c416baf877251af3124ae-1780628287.png",
    "path": "/vod-2a265e/b064ce02608a71f1a2b0e6e7d6490102/e973be587ba54c8e88e1c8cd225d5e5e-27bbe7bf451b17b677dba7aae1b18e98-fd.m3u8",
    "duration": 128
  }
];
const highOrigin="https://bakoss.hishorttv.com";
async function highPreview(key){
  const card=highTrials.find(c=>c.id===key);
  if(!card)return null;
  const url=highOrigin+card.path;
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
  if(!Number.isFinite(duration)||Math.abs(duration-card.duration)>1)return null;
  return {key,title:card.name+" · Önizleme",poster:"https://image.fishnovel.com/short/pro/"+card.poster,
    eng:true,rows:[{s:1,e:1,url,headers:{Referer:"https://m.hishort.tv/"}}]};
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
  if (source==="hi")return highPreview(item.key);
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
  if (source==="hi")return (await highPreview(key))?.rows || [];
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
async function getStreams(id, mediaType, season, episode) {
  const req=parseId(id,season,episode);
  if (!req || !["series","tv","show"].includes(String(mediaType).toLowerCase())) return [];
  try {
    if (!["bamcle","muse","my","full"].includes(req.source) && req.s!==1) return [];
    if (["minute","micro","hi"].includes(req.source) && req.e!==1) return [];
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
    if (req.source==="net") headers.Referer=selectedOrigin("https://netshort.com")+"/";
    if (req.source==="great") headers.Referer=selectedOrigin(GREAT)+"/";
    const langs=new Set((row.subs||[]).map(t=>String(t.lang||"").toLowerCase().split(/[-_]/)[0]).filter(x=>/^[a-z]{2}$/.test(x)));
    const badges=[];
    if(langs.size>1)badges.push("Multi Lang");
    if(langs.has("en")||["minute","micro","hi"].includes(req.source))badges.push("Eng Lang");
    if(langs.has("tr"))badges.push("Turkish Sub");
    if(req.source==="mini" && req.key.includes("_dublaj_"))badges.push("Turkish Dub");
    return [{name:NAME,title:[LABELS[req.source],...badges].join(" · ")+" · "+req.s+". sezon "+req.e+". bölüm",url,headers,
      subtitles:(row.subs||[]).map(t=>({url:t.url,lang:t.lang,language:t.lang}))}];
  } catch (_) { return []; }
}
module.exports={getStreams,netModel,episodes,recentSeries,catalogPage,catalogDetail,validKey,parseId,firestoreRows,LABELS,NAME};

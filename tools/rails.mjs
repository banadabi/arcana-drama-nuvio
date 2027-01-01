import {join} from "node:path";
import {json,write,readShelf,publishPages} from "./pages.mjs";
import provider from "../providers/arcana.js";

export const sourceIds=new Set(Object.keys(provider.LABELS).map(k=>"adn-"+k));
export const DUB="Türkçe Dublaj", SUB="Türkçe Altyazı";
export const languageRails=[["dub",DUB],["sub",SUB],["original","Original"],["multi","Multi Lang"],["eng","Eng Lang"]];
function languageTags(tags,source,data,streams) {
  const enabled=[...(data.languages||[]),...streams.flatMap(s=>(s.subtitles||[]).filter(t=>t.url).map(t=>t.lang||t.language))];
  const codes=new Set(enabled.filter(v=>typeof v==="string").map(x=>x.toLowerCase().split(/[-_]/)[0])
    .map(x=>({tur:"tr",eng:"en",fra:"fr",deu:"de",spa:"es",por:"pt",zho:"zh"})[x]||x)
    .filter(x=>/^[a-z]{2}$/.test(x)||x==="fil"));
  if(codes.has("tr"))tags.add(SUB);
  if(tags.has(DUB))tags.add("Turkish Dub");
  if(tags.has(SUB))tags.add("Turkish Sub");
  if(data.eng || codes.has("en"))tags.add("Eng Lang");
  if(codes.has("en"))tags.add("Eng Sub");
  if(codes.size>1)tags.add("Multi Lang");
  // Source audio with independent subtitle tracks; never label a known dub as original.
  if(tags.has(DUB) || data.original===false)tags.delete("Original");
  else if(data.original===true || ((codes.size>0 || tags.has("Multi Lang")) && ["my","muse","net","bamcle","minute"].includes(source)))tags.add("Original");
}
const turkish=/^(?:tr|tur|türkçe)(?:[-_]|$)/i;
const groups={
  romance:["Romantik","Romance","Aşk","Modern Aşk","Trajik Aşk","Sözleşmeli Aşk","Önce Evlilik Sonra Aşk"],
  drama:["Dram","Drama","Aile Dramı"],
  action:["Aksiyon","Action","Action & Adventure"],
  thriller:["Gerilim","Thriller","Suspense"],
  fantasy:["Fantastik","Fantasy","Supernatural","Kurtadam","Werewolf"],
  comedy:["Komedi","Comedy"],
  crime:["Suç","Crime","Mafya","Mafia"],
  adventure:["Macera","Adventure"],
  mystery:["Gizem","Mystery","Gizli Kimlik","Yanlış Kimlik"],
  family:["Aile","Aile Bağı","Aile Dramı","Family"],
  scifi:["Bilim Kurgu","Sci-Fi","Science Fiction","Zaman Yolculuğu"],
  revenge:["İntikam","Hesap Sorma","Güçlenme ve İntikam","Revenge"],
  rebirth:["Yeniden Doğuş","Diriliş ve Zafer","Rebirth"],
  youth:["Gençlik","Youth","Teen"],
  anime:["Anime"],
  history:["Tarihi","Tarih","Historical","Ancient"],
  urban:["Şehir","Urban","Modern"],
};
const normalized=s=>s.normalize("NFC").trim().toLocaleLowerCase("tr-TR");
const aliases=new Map();
for(const [id,names] of Object.entries(groups)) {
  for(const name of names)aliases.set(normalized(name),id);
}
export function classify(source,card,data={},streams=[]) {
  const tags=new Set(card.genres||[]);
  const title=normalized(card.name);
  const name=card.id.toLowerCase();
  if(data.dub || /(?:^|[ (\[])dublaj(?:lı)?(?:[ )\]]|$)/u.test(title) ||
    (source==="mini" && name.includes("_dublaj_"))) tags.add(DUB);
  if(data.tr || /türkçe altyazılı/u.test(title) || (source==="mini" && name.includes("_altyazi_")) ||
    streams.some(s=>s.subtitles?.some(t=>t.url && turkish.test(t.lang || t.language)))) tags.add(SUB);
  languageTags(tags,source,data,streams);
  for(const name of data.genres||[]) {
    if(typeof name!=="string")continue;
    const key=aliases.get(normalized(name));
    if(key)tags.add(groups[key][0]);
  }
  return {...card,genres:[...tags]};
}
function shelf(id,name) {
  return {type:"series",id,name:"(Arcana Drama) "+name,extra:[{name:"skip",isRequired:false}]};
}
// New entries lead each source. Interleave sources with equal priority on combined shelves.
export function mix(lists) {
  const cards=[],seen=new Set();
  for(let i=0;lists.some(list=>list.length>i);i++)for(const list of lists){
    const c=list[i];
    if(c&&!seen.has(c.id)){cards.push(c);seen.add(c.id);}
  }
  return cards;
}
// Preserve discovery order across refreshes, even when a source reorders its front page.
export function newestFirst(cards,previous) {
  const rank=new Map(previous.map((c,i)=>[c.id,i]));
  return cards.slice().sort((a,b)=>(rank.get(a.id)??-1)-(rank.get(b.id)??-1));
}
export async function generateRails(dir,signals={}) {
  const sources=[],catalogs=[];
  for(const [source,label] of Object.entries(provider.LABELS)){
    const id="adn-"+source;
    const cards=await readShelf(dir,id);
    for (let i=0;i<cards.length;i++) {
      const old=cards[i];
      const card=classify(source,old,signals[old.id]);
      if(card.genres.length===old.genres.length && card.genres.every((g,j)=>g===old.genres[j]))continue;
      cards[i]=card;
      const path=join(dir,"meta/series",old.id+".json");
      const {meta}=await json(path);
      await write(path,{meta:{...meta,genres:card.genres}},false);
    }
    await publishPages(dir,id,cards);
    sources.push({id,label,cards});
  }
  async function add(id,label,cards) {
    if(!cards.length)return;
    catalogs.push(shelf(id,label));
    await publishPages(dir,id,cards);
  }
  const lists=sources.map(s=>s.cards);
  let previous=[];
  try {previous=await readShelf(dir,"adn-new");}
  catch(e){if(e.code!=="ENOENT" || !e.path.endsWith("/adn-new.json"))throw e;}
  const recent=newestFirst(mix(lists),previous);
  await add("adn-new","Yeni Eklenenler",recent);
  for(const [suffix,tag] of languageRails) {
    await add("adn-"+suffix,tag,recent.filter(c=>c.genres.includes(tag)));
  }
  for(const {id,label,cards} of sources){
    catalogs.push(shelf(id,label+(id==="adn-hi"?" · Ücretsiz Bölümler":["adn-minute","adn-micro"].includes(id)?" · İlk bölüm önizlemeleri":" · Yeni Eklenenler")));
    for(const [suffix,tag] of languageRails)await add(id+"-"+suffix,label+" · "+tag,cards.filter(c=>c.genres.includes(tag)));
  }
  for(const [id,[tag]] of Object.entries(groups)){
    await add("adn-genre-"+id,tag,recent.filter(c=>c.genres.includes(tag)));
  }
  return catalogs;
}

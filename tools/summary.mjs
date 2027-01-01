import {readShelf,json,write} from "./pages.mjs";
import {sourceIds} from "./rails.mjs";
import {join} from "node:path";

export async function summary(dir,addon) {
  const shelves=[],views=[];
  for (const shelf of addon.catalogs) {
    let episodes=0;
    const cards=await readShelf(dir,shelf.id);
    if(!sourceIds.has(shelf.id)){views.push({name:shelf.name,series:cards.length});continue;}
    for(const card of cards) {
      const {meta}=await json(join(dir,"meta/series",card.id+".json"));
      episodes+=meta.videos.length;
    }
    shelves.push({name:shelf.name,series:cards.length,episodes});
  }
  const total=field=>shelves.reduce((sum,row)=>sum+row[field],0);
  return {series:total("series"),episodes:total("episodes"),shelves,views};
}
export async function saveSummary(dir,addon) {
  await write(join(dir,"summary.json"),await summary(dir,addon));
}

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const root=require('../manifest.json');
const addon=require('../catalog/manifest.json');
const js=require('../providers/arcana');
test('Repository and catalogue use the same name and supported entries',()=>{
  assert.equal(root.name,'Arcana Drama Nuvio');
  assert.equal(addon.name,root.name);
  assert.equal(root.scrapers.length,1);
  assert.ok(root.scrapers[0].filename.endsWith('/main/providers/arcana.js'));
  assert.deepEqual(addon.catalogs.map(c=>c.id),Object.keys(js.LABELS).map(s=>'adn-'+s));
});
test('Real episodes map to distinct stable ids. No media or access links in JSON',()=>{
  const ids=new Set();
  for (const shelf of addon.catalogs){
    const {metas}=require('../catalog/catalog/series/'+shelf.id+'.json');
    assert.ok(metas.length);
    for(const card of metas){
      assert.ok(card.id.startsWith(shelf.id+'-') && !ids.has(card.id));
      ids.add(card.id);
      const {meta}=require('../catalog/meta/series/'+card.id+'.json');
      assert.equal(meta.name,card.name);
      assert.ok(meta.videos.length>0);
      assert.doesNotMatch(JSON.stringify(meta),/\.m3u8|\.mp4|https:\/\/[^"]*[?&]|\/stream\//i);
      const seen=new Set();
      for(const v of meta.videos){
        assert.equal(v.id,meta.id+':'+v.season+':'+v.episode);
        assert.ok(!seen.has(v.id));seen.add(v.id);
        assert.deepEqual(js.parseId(v.id),js.parseId(meta.id,v.season,v.episode));
      }
    }
  }
  assert.ok(ids.size <= fs.readdirSync('catalog/meta/series').length);
});
test('Reject unrelated, ambiguous or unsafe ids without network',async()=>{
  for(const id of ['tt1312','123456','adn-my-../api','adn-bamcle-a:1:2','adn-other-b']){
    assert.deepEqual(await js.getStreams(id,'tv',1,1),[]);
  }
});
test('Both free flags and a known media host are required',()=>{
  function doc(position,free,web,host='cdn.my-muse.ai'){
    return {fields:{position:{integerValue:String(position)},isFree:{booleanValue:free},isFreeWeb:{booleanValue:web},videoUrl:{stringValue:'https://'+host+'/watch'}}};
  }
  const docs=[doc(4,true,true),doc(3,false,true),doc(2,true,false),doc(1,true,true),doc(5,true,true,'localhost'),doc(6,true,true,'cdn.my-muse.ai.evil.invalid')];
  assert.deepEqual(js.firestoreRows({documents:docs},'muse').map(x=>x.e),[1,4]);
});
test('NetShort accepts only the requested series and episode, including Turkish titles',async()=>{
  const original=global.fetch;
  const slug='düğünde-rezalet-2137738666544541698';
  const id='adn-net-'+encodeURIComponent(slug).replace(/%/g,'_');
  const chapter={episodeId:'sample',episodeNo:2,isLock:false};
  const model={shortPlayDetailVo:{shortPlayId:'2137738666544541698',videoEpisodeInfos:[chapter]},initialCurrentEpisodeInfo:{...chapter,playVoucher:'https://cfcdn.netshort.com/sample'}};
  try {
    global.fetch=async url=>{
      assert.ok(url.endsWith(encodeURIComponent(slug)+'-ep-2'));
      return {ok:true,text:async()=>'<script>self.__next_f.push('+JSON.stringify([1,'5:'+JSON.stringify(model)])+')</script>'};
    };
    assert.equal((await js.getStreams(id,'series',1,2)).length,1);
    chapter.isLock=true;
    assert.deepEqual(await js.getStreams(id,'series',1,2),[]);
    chapter.isLock=false;
    model.initialCurrentEpisodeInfo.episodeId='other';
    assert.deepEqual(await js.getStreams(id,'series',1,2),[]);
    model.initialCurrentEpisodeInfo.episodeId='sample';
    model.shortPlayDetailVo.shortPlayId='wrong';
    assert.deepEqual(await js.getStreams(id,'series',1,2),[]);
  } finally {global.fetch=original;}
});
test('FullDrama stops at a login requirement or an unrelated player origin',async()=>{
  const original=global.fetch;
  try {
    for(const detail of [{success:false,error:'login_required'},{success:true,playerUrl:'https://other.invalid/embed.php'}]){
      let count=0;
      global.fetch=async url=>{
        count++;
        assert.ok(url.startsWith('https://fulldrama.xyz/api/episode?'));
        return {ok:true,json:async()=>detail};
      };
      assert.deepEqual(await js.getStreams('adn-full-sample','tv',1,1),[]);
      assert.equal(count,1);
    }
  } finally {global.fetch=original;}
});

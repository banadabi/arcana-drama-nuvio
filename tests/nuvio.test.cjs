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
  assert.equal(ids.size,fs.readdirSync('catalog/meta/series').length);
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

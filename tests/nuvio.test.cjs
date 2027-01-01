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
  const all=addon.catalogs.map(c=>c.id);
  assert.equal(new Set(all).size,all.length);
  assert.deepEqual(all.filter(id=>Object.hasOwn(js.LABELS,id.slice(4))),Object.keys(js.LABELS).map(s=>'adn-'+s));
});
test('Real episodes map to distinct stable ids. No media or access links in JSON',async()=>{
  const {readShelf}=await import('../tools/pages.mjs');
  const {sourceIds}=await import('../tools/rails.mjs');
  const ids=new Set(), references=new Set();
  for (const shelf of addon.catalogs){
    assert.ok(shelf.extra.some(e=>e.name==='skip' && !e.isRequired));
    const metas=await readShelf('catalog',shelf.id);
    assert.ok(metas.length);
    for(const card of metas){
      if(!sourceIds.has(shelf.id)){
        references.add(card.id);
        if (shelf.id.endsWith('-dub'))assert.ok(card.genres.includes('Türkçe Dublaj'));
        if (shelf.id.endsWith('-sub'))assert.ok(card.genres.includes('Türkçe Altyazı'));
        continue;
      }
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
  assert.deepEqual(references,ids);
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
test('Vakti binds the guest form to its episode and never sends it to the media host',async()=>{
  const original=global.fetch;
  const base='https://dramavakti.com/dizi/example/bolum-2';
  const requests=[];
  let path='/dizi/example/bolum-2/playback';
  try {
    global.fetch=async(url,options)=>{
      requests.push(url);
      assert.equal(options.redirect,'manual');
      if (url===base) return new Response('<main data-slug="example"><section data-episode="2"><video data-refresh-path="'+path+'"></video></section></main>',{headers:{'set-cookie':'guest=sample; Path=/; Secure'}});
      assert.equal(url,base+'/playback');
      assert.equal(options.method,'POST');
      assert.equal(options.headers.Cookie,'guest=sample');
      return Response.json({url:'https://shows1.dramavakti.com/example.m3u8'});
    };
    const result=await js.getStreams('adn-vakti-example','tv',1,2);
    assert.equal(result.length,1);
    assert.deepEqual(result[0].headers,{});
    path='https://other.invalid/playback';
    assert.deepEqual(await js.getStreams('adn-vakti-example','tv',1,2),[]);
    assert.deepEqual(requests,[base,base+'/playback',base]);
  } finally {global.fetch=original;}
});
test('MiniDiziİzle checks the selected series, episode and edition',async()=>{
  const original=global.fetch;
  let edition='dublaj';
  try {
    global.fetch=async url=>{
      if (url.endsWith('/icerik/test/')) return new Response('<a class="mdz-bolum__link" href="https://minidiziizle.com/bolum/test-9/"><span class="mdz-bolum__no">9</span></a>');
      if (url.endsWith('/bolum/test-9/')) return new Response('<div class="mdz-oynatici mdz-oynatici--tembel" data-bolum="27" data-yapim="42" data-jeton="sample">');
      return Response.json({id:27,dil:edition,tur:'hls',video_url:'https://api.mybigdramapool.com/sample'});
    };
    const id='adn-mini-42_dublaj_test';
    assert.equal((await js.getStreams(id,'series',1,9)).length,1);
    assert.deepEqual(await js.getStreams(id,'series',1,8),[]);
    assert.deepEqual(await js.getStreams('adn-mini-43_dublaj_test','series',1,9),[]);
    edition='altyazi';
    assert.deepEqual(await js.getStreams(id,'series',1,9),[]);
  } finally {global.fetch=original;}
});
test('AnyShort only requests playback for a matching free, published episode',async()=>{
  const original=global.fetch;
  const ep={episode_id:912,episode_no:1,locked:true,has_streams:true};
  let plays=0;
  try {
    global.fetch=async url=>{
      assert.ok(url.startsWith('https://anyshort.net/v1/'));
      if(url.endsWith('/auth/session')) return Response.json({data:{access_token:'fixture'}});
      if(url.includes('/titles/'))return Response.json({data:[ep],page:{offset:0,has_more:false}});
      if(url.includes('/play?')){
        plays++;
        return Response.json({data:{access:'free',title_id:71,episode_id:912,episode_no:1,streams:[{codec:'h264',protocol:'mp4',url:'https://media1.anyshort.net/example'}]}});
      }
      return Response.json({data:[]});
    };
    const id='adn-any-71';
    assert.deepEqual(await js.getStreams(id,'tv',1,1),[]);
    assert.equal(plays,0);
    ep.locked=false;
    const rows=await js.getStreams(id,'tv',1,1);
    assert.equal(rows.length,1);
    assert.deepEqual(rows[0].headers,{});
    assert.deepEqual(await js.getStreams('adn-any-72','tv',1,1),[]);
  } finally {global.fetch=original;}
});
test('DramaVakti resolves a relative media path and rejects off-site substitutes',async()=>{
  const original=global.fetch;
  let path='/video/test.m3u8';
  try {
    global.fetch=async (url,options)=>options.method==='POST'
      ? Response.json({url:path,subtitle:'/tr.vtt'})
      : new Response('<main data-slug="title"><section data-episode="1"><video data-refresh-path="/dizi/title/bolum-1/playback"></video></section></main>');
    const play=()=>js.getStreams('adn-vakti-title','tv',1,1);
    const [s]=await play();
    assert.equal(s.url,'https://dramavakti.com/video/test.m3u8');
    assert.equal(s.subtitles[0].url,'https://dramavakti.com/tr.vtt');
    for (path of ['//other.invalid/file','http://dramavakti.com/file','/\\other.invalid/file','https://127.0.0.1/file'])
      assert.deepEqual(await play(),[]);
  } finally {global.fetch=original;}
});
test('DramaBox follows only the selected title and exposes only explicitly unlocked MP4 chapters',async()=>{
  const original=global.fetch;
  const key="42000041442";
  const first={unlock:true,index:0,chapterPrice:0,m3u8Flag:false,mp4:"https://hwvideoseo.dramaboxdb.com/free.mp4"};
  const payload={bookInfo:{bookId:key,bookName:"Dizi",simpleLanguage:"tr"},
    chapterList:[first,{...first,index:1,unlock:false},{...first,index:2,chapterPrice:2},
      {...first,index:3,mp4:"https://other.invalid/f.mp4"},{...first,index:4,m3u8Flag:true},{...first,index:5}]};
  let dest="/tr/drama/"+key+"/Dizi";
  try {
    global.fetch=async url=>{
      if(url.endsWith("/"+key))return new Response(null,{status:301,headers:{location:dest}});
      assert.equal(url,"https://www.dramabox.com/tr/drama/"+key+"/Dizi");
      return new Response('<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:payload}})+'</script>');
    };
    const id="adn-box-"+key;
    assert.deepEqual((await js.catalogDetail("box",{key})).rows.map(r=>r.e),[1,6]);
    assert.equal((await js.getStreams(id,"tv",1,1))[0].url,first.mp4);
    assert.deepEqual(await js.getStreams(id,"tv",1,2),[]);
    payload.bookInfo.bookId="42100000000";
    assert.deepEqual(await js.getStreams(id,"tv",1,1),[]);
    dest="https://other.invalid/";
    await assert.rejects(js.catalogDetail("box",{key}),/redirect/);
  } finally {global.fetch=original;}
});
test("MinuteDrama exposes only the first public preview, keeps IDs bound and supplies advertised VTT tracks",async()=>{
  const saved=global.fetch;
  let calls=0;
  try {
    const html='let tvId = "73"; window.videoData = [{videoId: "1", videoUrl: "https://cdn3.minutedrama.com/public.mp4", textTrackUrl: "https://sf.minutedrama.com/vtt/en/version-2/73_1_en.vtt", episodeNumber: 1, index: 0,},{episodeNumber: 2,}];'+
      '<div class="subtitle-option active" data-lang="ar" data-version="2"></div><div class="subtitle-option " data-lang="en" data-version="2"></div>';
    global.fetch=async()=>{calls++;return new Response(html)};
    assert.deepEqual(await js.getStreams("adn-minute-73_test","tv",1,2),[]);
    assert.equal(calls,0);
    const [r]=await js.getStreams("adn-minute-73_test","tv",1,1);
    assert.equal(r.url,"https://cdn3.minutedrama.com/public.mp4");
    assert.deepEqual(r.subtitles.map(x=>x.lang),["ar","en"]);
    assert.deepEqual(await js.getStreams("adn-minute-74_test","tv",1,1),[]);
    global.fetch=async()=>new Response(html.replace('cdn3.minutedrama.com','other.invalid'));
    assert.deepEqual(await js.getStreams("adn-minute-73_test","tv",1,1),[]);
  } finally {global.fetch=saved}
});
test('MicroDrama accepts only matching first-episode trials on the publisher player',async()=>{
  const native=global.fetch;
  const {microTrials}=require('node:vm').runInNewContext(fs.readFileSync('providers/arcana.js','utf8')+'\n;({microTrials})',{module:{exports:{}}});
  const [key,slide,,,asset]=microTrials[0];
  const id="adn-micro-"+key;
  let calls=0;
  let body;
  try {
    global.fetch=async url=>{
      calls++;
      assert.equal(url,'https://www.janzhoutec.com/player.html?slide='+slide);
      return new Response(body);
    };
    assert.deepEqual(await js.getStreams(id,"series",1,2),[]);
    assert.deepEqual(await js.getStreams("adn-micro-nope","series",1,1),[]);
    assert.equal(calls,0);
    const video="https://drama.janzhoutec.com/"+asset+".mp4";
    body="const slideVideoUrls = {1: '"+video+"'}";
    assert.equal((await js.getStreams(id,"series",1,1))[0].url,video);
    for (const other of [video.replace(asset,"another"),video.replace(".com/",".com.example/"),video+"?s=abc"]){
      body="const slideVideoUrls = {1: '"+other+"'}";
      assert.deepEqual(await js.getStreams(id,"series",1,1),[]);
    }
    body="const slideVideoUrls = {2: '"+video+"'}";
    assert.deepEqual(await js.getStreams(id,"series",1,1),[]);
  } finally {global.fetch=native}
});
test("HiDrama only resolves verified free episodes and refuses replaced or restricted HLS",async()=>{
  const native=global.fetch;
  let count=0,body='#EXTM3U\n#EXTINF:128.083,\npart.ts\n#EXT-X-ENDLIST';
  const code=fs.readFileSync('providers/arcana.js','utf8');
  const {highTrials}=require('node:vm').runInNewContext(code+'\n;({highTrials})',{module:{exports:{}}});
  const clip=highTrials.find(c=>c.id==="10371");
  const id='adn-hi-'+clip.id;
  try {
    global.fetch=async(url,opts)=>{
      count++;
      assert.equal(opts.credentials,'omit');
      assert.equal(opts.redirect,'manual');
      assert.equal(url,'https://bakoss.hishorttv.com'+clip.episodes[1].path);
      return new Response(body);
    };
    assert.deepEqual(await js.getStreams(id,'tv',1,11),[]);
    assert.deepEqual(await js.getStreams('adn-hi-0','tv',1,1),[]);
    assert.equal(count,0);
    const good=body;
    assert.equal((await js.getStreams(id,'tv',1,1)).length,1);
    for(const bad of [good.replace('128','111'),good+'\n#EXT-X-KEY:METHOD=AES-128',good.replace('part.ts','https://other.invalid/test.ts'),good.replace('part.ts','part.ts?expired'),good.replace('#EXT-X-ENDLIST','')]){
      body=bad;
      assert.deepEqual(await js.getStreams(id,'tv',1,1),[]);
    }
  } finally {global.fetch=native;}
});
test("HiDrama indexes exactly the observed numbers and resolves the selected episode only",async()=>{
  const original=global.fetch;
  try {
    const id="adn-hi-10371";
    const rows=(await js.catalogDetail("hi",{key:"10371"})).rows;
    assert.deepEqual(rows.map(r=>r.e),[1,2,3,4,5,6,7,8,9,10]);
    let calls=0;
    global.fetch=async()=>{calls++;return new Response("#EXTM3U\n#EXTINF:64,\na.ts\n#EXT-X-ENDLIST")};
    assert.equal((await js.getStreams(id,"series",1,2)).length,1);
    assert.deepEqual(await js.getStreams(id,"series",1,11),[]);
    assert.deepEqual(await js.getStreams(id,"series",2,2),[]);
    assert.equal(calls,1);
  } finally {global.fetch=original}
});
test("MiniDizi and AnyShort reuse only the chapter list in the current catalogue operation",async()=>{
  const original=global.fetch;
  let requests=0;
  try {
    global.fetch=async url=>{
      requests++;
      if(url.endsWith("/bolum/test-1/"))return new Response('<div class="mdz-oynatici" data-bolum="27" data-yapim="42" data-jeton="sample">');
      if(url.includes("minidizizle/v1/"))return Response.json({id:27,dil:"dublaj",tur:"hls",video_url:"https://api.mybigdramapool.com/sample"});
      throw Error("unexpected duplicate fetch");
    };
    assert.equal((await js.probeFirst("mini",{key:"42_dublaj_test",rows:[{e:1,page:"/bolum/test-1/"}]})).length,1);
    assert.equal(requests,2);
    assert.deepEqual(await js.probeFirst("mini",{key:"42_dublaj_test",rows:[{e:1,page:"//other.invalid"}]}),[]);
    assert.deepEqual(await js.probeFirst("any",{key:"15",rows:[{e:2,id:16}]}),[]);
    assert.equal(requests,2);
  } finally {global.fetch=original}
});

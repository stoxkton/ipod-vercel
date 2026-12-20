// iPod import API: Spotify/YouTube playlist links -> tracks; track -> YouTube video match.
const UA = {'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36','Accept-Language':'en-US,en;q=0.9'};
async function get(u){ const r=await fetch(u,{headers:UA}); return {ok:r.ok,status:r.status,text:await r.text()}; }
function spotifyId(u){ const m=String(u).match(/playlist[/:]([A-Za-z0-9]{22})/); return m?m[1]:null; }
function ytListId(u){ const m=String(u).match(/[?&]list=([A-Za-z0-9_-]+)/); return m?m[1]:null; }
async function spotifyPlaylist(id){
  const {ok,text}=await get('https://open.spotify.com/embed/playlist/'+id);
  const m=text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if(!m) throw new Error('notfound');
  const d=JSON.parse(m[1]);
  const e=d?.props?.pageProps?.state?.data?.entity;
  if(!e||!e.trackList) throw new Error('private');
  return {name:e.name||e.title||'Imported playlist', source:'spotify',
    cover:e.coverArt?.sources?.[0]?.url||'',
    tracks:e.trackList.map(t=>({title:t.title,artist:(t.subtitle||'').replace(/\u00a0/g,' '),duration:Math.round((t.duration||0)/1000),spotifyId:(t.uri||'').split(':').pop(),videoId:''}))};
}
async function youtubePlaylist(id){
  const {text}=await get('https://www.youtube.com/playlist?list='+encodeURIComponent(id));
  const nameM=text.match(/<title>([^<]+)<\/title>/);
  let name=nameM?nameM[1].replace(/ - YouTube$/,''):'YouTube playlist';
  const seen=new Set(), tracks=[];
  const re=/"contentId":"([\w-]{11})","contentType":"LOCKUP_CONTENT_TYPE_VIDEO"[\s\S]{0,600}?"accessibilityContext":\{"label":"((?:[^"\\]|\\.)*)"\}/g;
  let m; while((m=re.exec(text))&&tracks.length<200){
    if(seen.has(m[1])) continue; seen.add(m[1]);
    let label=m[2]; try{label=JSON.parse('"'+label+'"');}catch(e){}
    label=label.replace(/\s+\d+ minutes?,?\s*\d*\s*seconds?$/,'').replace(/\s+\d+ seconds?$/,'');
    const parts=label.split(' - ');
    const artist=parts.length>1?parts.pop():'';
    tracks.push({title:parts.join(' - ')||label,artist,duration:0,spotifyId:'',videoId:m[1],cover:'https://i.ytimg.com/vi/'+m[1]+'/hqdefault.jpg'});
  }
  if(!tracks.length) throw new Error('private');
  return {name,source:'youtube',cover:tracks[0].cover,tracks};
}
async function match(title,artist){
  const q=encodeURIComponent((artist+' '+title+' official audio').trim());
  const {text}=await get('https://www.youtube.com/results?search_query='+q);
  const ids=[...text.matchAll(/"videoId":"([\w-]{11})"/g)].map(x=>x[1]);
  const uniq=[...new Set(ids)];
  return uniq[0]||'';
}
async function cover(spotifyId){
  try{ const r=await fetch('https://open.spotify.com/oembed?url='+encodeURIComponent('https://open.spotify.com/track/'+spotifyId),{headers:UA});
    const d=await r.json(); return d.thumbnail_url||''; }catch(e){ return ''; }
}
module.exports=async (req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Cache-Control','s-maxage=3600, stale-while-revalidate=86400');
  try{
    const url=req.query.url||'', mode=req.query.mode||'import';
    if(mode==='match'){
      const videoId=await match(req.query.title||'',req.query.artist||'');
      const cov=req.query.spotifyId?await cover(req.query.spotifyId):'';
      return res.json({videoId,cover:cov});
    }
    const sid=spotifyId(url), yid=ytListId(url);
    if(sid) return res.json(await spotifyPlaylist(sid));
    if(yid) return res.json(await youtubePlaylist(yid));
    return res.status(400).json({error:'Paste a Spotify or YouTube playlist link.'});
  }catch(e){
    return res.status(404).json({error:'Could not read that playlist. If it is private, make it public in Spotify/YouTube, then paste the link again.'});
  }
};

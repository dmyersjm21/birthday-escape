(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const player = get('player');
  let photo = get('photo');
  let shown = null, preparedPhoto = null;
  const cutout = createCutoutVideo(get('dance-film'), player);
  const frame = get('float');
  const stage = get('stage');
  const beatSparks = createAlbumSparkles(get('beat-sparks'));
  const library = get('library');
  const greeting = createBirthdayGreeting(get('album-title'), player, library);
  const unlock = get('unlock');
  get('back').addEventListener('click',e=>{
    if (!document.referrer || history.length<2) return;
    const from=new URL(document.referrer);
    if(from.origin===location.origin && from.pathname===new URL('../',location.href).pathname){e.preventDefault();history.back();}
  });
  const opening = Date.parse('2026-12-04T00:00:00-05:00');
  const assets = new Map();
  const positions = new Map();
  let catalog, mediaKey, item, index = 0, sequence = 0, owner = '';
  let primaryCount = 0, cueTimer = 0;
  let ready = false, running = false, ended = false, failed = false, resumeLibrary = false;
  let elapsed = 0, last = 0, timerFrame = 0, starting = false, gridURL;
  let preview = false;
  try { preview = sessionStorage.getItem('tal-album-birthday-preview') === 'yes'; } catch {}
  function checkDate() {
    if (Date.now() < opening && !preview) return;
    unlock.hidden = false;
    get('invitation').textContent = 'A birthday album for you, Tal.';
    clearInterval(dateClock);
  }
  const dateClock = setInterval(checkDate, 1000);
  checkDate();

  for (let i = 0; i < 32; i++) {
    const spark = document.createElement('i');
    spark.textContent = i % 4 ? '·' : '✧';
    spark.style.left = ((i * 47 + 3) % 100) + '%';
    spark.style.top = ((i * 31 + 9) % 100) + '%';
    spark.style.setProperty('--speed', (4 + (i % 5)) + 's');
    spark.style.setProperty('--delay', (-i * .73) + 's');
    get('dust').append(spark);
  }
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

  function cast(direction, automatic) {
    const previous = stage.querySelector('.spell');
    if (previous) previous.remove();
    const surface=get('frame');
    surface.getAnimations().forEach(animation=>animation.cancel());
    if (motionQuery.matches) return;
    const tilt=(index%2===0?1:-1)*direction;
    // The decoded photo stays opaque while it settles onto the clouds.
    surface.animate([
      { transform:'translateY('+(automatic ? 7 : 3)+'px) rotate('+(-tilt*(automatic ? 2 : 1))+'deg)' },
      { transform:'none' }
    ],{duration:automatic ? 950 : 360,easing:'ease-out'});
  }
  function showPhotoSparks(direction) {
    if (motionQuery.matches || document.hidden || library.open) return;
    const spell = document.createElement('div');
    spell.className = 'spell';
    spell.setAttribute('aria-hidden', 'true');
    const radiusX = frame.offsetWidth / 2 + 9;
    const radiusY = frame.offsetHeight / 2 + 6;
    for (let i = 0; i < 22; i++) {
      const p = i / 21;
      const t = p * Math.PI * 1.28 - .56;
      const star = document.createElement('i');
      const accent = i % 4 === 0;
      if (accent) star.className = 'accent';
      star.textContent = accent ? '✦' : '·';
      const x = (direction < 0 ? -1 : 1) * Math.sin(t) * radiusX;
      const y = Math.cos(t) * radiusY;
      star.style.setProperty('--x', x + 'px');
      star.style.setProperty('--y', y + 'px');
      star.style.setProperty('--delay', (accent ? 0 : i * 15) + 'ms');
      spell.append(star);
    }
    stage.append(spell);
    setTimeout(() => spell.remove(), 1900);
  }
  const unbase = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function decrypt(key, data) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, key, data.subarray(12));
  }
  let streamSession, worker, workerSetup;
  const playerAssets = () => [...Object.values(catalog.songs).map(song=>song.asset), ...catalog.items.filter(m=>m.kind==='video').map(m=>m.asset)];
  const workerMessage = () => ({type:'unlock',token:streamSession,key:mediaKey,assets:playerAssets()});
  if ('serviceWorker' in navigator) {
    workerSetup=(async()=>{
      await navigator.serviceWorker.register('playback-worker.js',{scope:'./'});
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise(resolve=>{
        navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true});
      });
      return navigator.serviceWorker.controller;
    })().catch(()=>null);
    navigator.serviceWorker.addEventListener('message',e=>{
      if (e.data?.type==='restore' && streamSession && e.data.token===streamSession && mediaKey) e.source.postMessage(workerMessage());
    });
  }
  async function openStreamSession() {
    if (!workerSetup) return;
    const timeout=Symbol();
    let deadline;
    const setup=async()=>{
      const target=await workerSetup;
      if (!target) return;
      streamSession=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
      const channel=new MessageChannel();
      const ack=new Promise(r=>channel.port1.onmessage=r);
      target.postMessage(workerMessage(),[channel.port2]);
      await ack; channel.port1.close();
      return target;
    };
    const result=await Promise.race([setup().catch(()=>null),new Promise(r=>deadline=setTimeout(()=>r(timeout),3500))]);
    clearTimeout(deadline);
    if (result && result!==timeout) worker=result;
  }
  async function fetchPlain(filename,signal) {
    const response=await fetch('memories/'+filename,{signal});
    if (!response.ok) throw Error('Media download failed');
    return decrypt(mediaKey,new Uint8Array(await response.arrayBuffer()));
  }
  let useBlobs=false, recovering=false;
  async function recoverPlayback() {
    if (recovering || !ready || !item || !player.hasAttribute('src')) return;
    if (!useBlobs && worker && player.getAttribute('src').includes('/listen/')) {
      recovering=true;
      useBlobs=true;
      stopTimer();
      player.pause();
      ready=false;
      const turn=sequence;
      message('Preparing playback for this browser…');
      try {
        const clip=item.kind==='video';
        const asset=clip?item.asset:catalog.songs[item.song].asset;
        const url=await assetURL(asset);
        if (sequence!==turn) return;
        const start = clip ? 0 : (item.songStart ?? positions.get(owner) ?? 0);
        setSource(url,owner,player.currentTime || start);
        ready=true; running=running&&!document.hidden&&!library.open;
        message(''); label();
      } catch {
        if(turn===sequence){pause();failed=true;label();message('This memory didn’t load. Tap Try again.');}
      } finally {recovering=false;}
      if(turn===sequence && ready && running) playActive();
      return;
    }
    pause();failed=true;label();message('Playback was interrupted. Tap Try again.');
  }
  function assetURL(asset) {
    if (asset.chunkSize && worker && !useBlobs) return Promise.resolve(new URL("listen/"+streamSession+"/"+asset.file+(asset.mime==="audio/mp4"?".m4a":".mp4"),location.href).href);
    if (assets.has(asset.file)) return assets.get(asset.file).promise;
    const record = { controller: new AbortController(), url: null };
    record.promise = (async () => {
      const chunks=[];
      if (asset.chunkSize) {
        for (let n=0;n<Math.ceil(asset.size/asset.chunkSize);n++) chunks.push(await fetchPlain(asset.file.slice(0,-4)+'.'+n+'.bin',record.controller.signal));
      } else chunks.push(await fetchPlain(asset.file,record.controller.signal));
      if (record.controller.signal.aborted) throw new DOMException('Cancelled','AbortError');
      record.url=URL.createObjectURL(new Blob(chunks,{type:asset.mime}));
      return record.url;
    })().catch(error => {
      if (assets.get(asset.file) === record) assets.delete(asset.file);
      throw error;
    });
    assets.set(asset.file, record);
    return record.promise;
  }
  // Decode the next slide ahead of its musical cue, including the first frame on Safari.
  function preparePhoto(asset) {
    if (preparedPhoto?.file === asset.file) return preparedPhoto;
    const record = {file:asset.file, image:null};
    record.promise = assetURL(asset).then(async url => {
      const image = new Image();
      image.draggable = false;
      image.src = url;
      await image.decode();
      record.image = image;
      return image;
    }).catch(error => {
      if (preparedPhoto === record) preparedPhoto = null;
      throw error;
    });
    preparedPhoto = record;
    return record;
  }
  function releaseUnused(displayedFile) {
    const keep = new Set([catalog.grid.file, ...Object.values(catalog.songs).map(s => s.asset.file)]);
    if (displayedFile) keep.add(displayedFile);
    for (const m of catalog.items.slice(index, index+2)) {
      keep.add(m.asset.file);
      if (m.poster) keep.add(m.poster.file);
    }
    for (const [id, record] of assets) {
      if (keep.has(id)) continue;
      record.controller.abort();
      if (record.url) URL.revokeObjectURL(record.url);
      assets.delete(id);
    }
  }
  function fit() {
    if (!item) return;
    const maxW = Math.max(1,stage.clientWidth-24);
    const maxH = Math.max(1,stage.clientHeight-30);
    const visible = shown || item;
    const w = Math.min(maxW, maxH*visible.w/visible.h);
    frame.style.width = Math.round(w)+'px';
    const h = w*visible.h/visible.w;
    frame.style.height = Math.round(h)+'px';
    beatSparks.resize(stage.clientWidth, stage.clientHeight, w, h);
  }
  new ResizeObserver(fit).observe(stage);
  function message(text) {
    get('stage-message').textContent = text;
    get('stage-message').hidden = !text;
  }
  function photoDuration() {
    if (Number.isFinite(item.songStart) && !Number.isFinite(catalog.items[index+1]?.songStart) && Number.isFinite(player.duration))
      return Math.max(.1,player.duration-item.songStart)*1000;
    return (item.seconds || 12)*1000;
  }
  function drawProgress() {
    const fraction = item.kind === 'video' ? (player.duration ? player.currentTime/player.duration : 0) : elapsed/photoDuration();
    get('timer').value = Math.max(0, Math.min(1, fraction || 0));
  }
  function label() {
    get('toggle').textContent = failed ? 'Try again' : ended ? 'Replay album' : running ? 'Pause' : (item?.kind==='video' ? 'Play video' : 'Play album');
    document.body.classList.toggle('is-paused',!running);
  }
  // A busy animation frame on a phone can arrive after the audio has crossed a cut.
  // Wake on the media deadline too, and always check the player's actual position.
  function schedulePhotoCut() {
    clearTimeout(cueTimer);
    if (!ready || !running || document.hidden || library.open || player.paused ||
        player.seeking || player.readyState < 2 || !Number.isFinite(item?.songStart)) return;
    const next = catalog.items[index + 1]?.songStart;
    if (!Number.isFinite(next)) return;
    const remaining = next - player.currentTime;
    if (remaining <= 0) {
      advance();
      return;
    }
    cueTimer = setTimeout(schedulePhotoCut, Math.max(12, remaining * 1000 / (player.playbackRate || 1)));
  }
  for (const event of ['playing','seeked','ratechange']) player.addEventListener(event,schedulePhotoCut);
  function stopTimer() {
    clearTimeout(cueTimer);
    beatSparks.clear();
    cancelAnimationFrame(timerFrame);
    timerFrame = 0;
    last = 0;
  }
  function pause() {
    if (last && ready && running && item.kind==='photo' && !player.paused) elapsed += performance.now()-last;
    running = false;
    player.pause();
    stopTimer();
    if (item) drawProgress();
    label();
  }
  function advance() {
    if (!item.finale && index < catalog.items.length-1) select(index+1,true);
    else {
      pause();
      ended = true;
      label();
      get('timer').value = 1;
    }
  }
  function step(now) {
    timerFrame = 0;
    if (!ready || !running || document.hidden || library.open) return;
    if (player.paused || player.readyState < 2) { last=0; }
    else if (item.kind==='photo') {
      if (Number.isFinite(item.songStart)) {
        elapsed = Math.max(0, (player.currentTime - item.songStart) * 1000);
        const nextStart = catalog.items[index+1]?.songStart;
        if (Number.isFinite(nextStart) && player.currentTime >= nextStart) { advance(); return; }
        // The last portrait stays until the recording itself ends.
      } else {
        if (last) elapsed += now-last;
        last = now;
        if (elapsed >= photoDuration()) { advance(); return; }
      }
    }
    if (item.cutout) cutout.draw();
    if (player.paused || player.readyState < 2) beatSparks.clear();
    else {
      const video = item.kind === 'video';
      beatSparks.draw(player.currentTime, video ? item.sparkCues : catalog.songs[item.song].sparkCues, video);
    }
    drawProgress();
    timerFrame = requestAnimationFrame(step);
  }
  async function playActive() {
    if (!ready || !running || document.hidden || library.open) return;
    if (player.ended && Number.isFinite(item.songStart)) { finishRecording(); return; }
    const turn = sequence;
    try {
      await player.play();
      if (turn===sequence && running) {
        if (!timerFrame) timerFrame=requestAnimationFrame(step);
        schedulePhotoCut();
      }
    } catch (error) {
      if (turn!==sequence || error.name==='AbortError' || recovering || !ready) return;
      if(error.name==='NotAllowedError') pause();
      if (error.name==='NotAllowedError') message(item.kind==='video' ? 'Tap Play video to hear this memory.' : 'Tap Play album to start the music.');
      else { running=true; recoverPlayback(); }
    }
  }
  function seekWhenReady(time) {
    const turn = sequence;
    const seek = () => {
      if (turn === sequence && Number.isFinite(player.duration))
        player.currentTime = Math.min(time, Math.max(0, player.duration - .1));
    };
    if (player.readyState >= 1) seek();
    else player.addEventListener('loadedmetadata', seek, {once:true});
  }
  function setSource(url, id, time) {
    player.src=url;
    player.loop=id.startsWith('song:') && !catalog.songs[item.song].playOnce;
    player.preload='auto';
    player.load();
    if (time > 0) seekWhenReady(time);
  }
  async function select(target, automatic = false) {
    if (target<0 || target>=catalog.items.length) return;
    const direction=target<index ? -1 : 1;
    const turn=++sequence;
    stage.querySelector('.spell')?.remove();
    frame.style.animationDelay=-(target%5)*1.17+'s';
    stopTimer();
    elapsed=0; ended=false; failed=false; ready=false; index=target;
    item=catalog.items[index];
    const clip=item.kind==='video';
    const track=catalog.songs[item.song];
    greeting.setCues(clip ? item.sparkCues : track.sparkCues);
    const nextOwner=clip ? 'video:'+index : 'song:'+item.song;
    const needsSource=owner!==nextOwner || !player.hasAttribute('src') || Boolean(player.error);
    if (needsSource) {
      if (owner.startsWith('song:') && player.currentTime>0) positions.set(owner,player.currentTime);
      owner=nextOwner;
      player.pause(); player.removeAttribute('src'); player.load();
    }
    player.classList.toggle('clip',clip);
    player.removeAttribute('poster');
    // WebKit may decode a video at its element size when painting it to a canvas.
    player.style.width=item.cutout ? (2*item.w)+'px' : '';
    player.style.height=item.cutout ? item.h+'px' : '';
    cutout.setActive(Boolean(item.cutout));
    document.body.classList.toggle('cutout-show',Boolean(item.cutout));
    const keepPhoto = !clip && shown?.kind==='photo' && !photo.hidden;
    if (!keepPhoto) {
      shown=null;
      photo.hidden=true;
      frame.style.visibility='hidden';
    }
    document.body.classList.toggle('clip-show',clip);
    function showDetails() {
      get('chapter').textContent=item.chapter;
      const number=item.bonus ? index-primaryCount+1 : index+1;
      get('position').textContent=item.bonus ? 'Video '+number+' / '+(catalog.items.length-primaryCount) : String(number).padStart(2,'0')+' / '+primaryCount;
      get('credit').textContent='♫  '+(clip ? (item.credit || 'Original video sound') : track.credit);
    }
    if (!keepPhoto) showDetails();
    const caption=get('caption');
    if (!keepPhoto) caption.hidden=true;
    get('prev').disabled=index===0; get('next').disabled=Boolean(item.finale) || index===catalog.items.length-1;
    get('timer').value=0;
    label(); fit();
    message('');
    const loadingNotice=setTimeout(()=>{ if (turn===sequence && !ready) message(clip?'Loading video…':'Loading memory…'); },450);
    releaseUnused(shown?.asset.file);
    const artwork = !clip || item.cutout ? preparePhoto(clip ? item.poster : item.asset) : null;
    const timedPhoto = !clip && !needsSource && Number.isFinite(item.songStart);
    const holdForArt = timedPhoto && !artwork.image;
    // On a slow connection, hold at the cut and resume from that cue with the new photo.
    if (holdForArt && !player.paused) player.pause();
    const appearance = (async () => {
      if (!artwork) {
        const url = await assetURL(item.poster);
        if (turn !== sequence) return;
        player.poster = url;
      } else {
        const nextPhoto = artwork.image || await artwork.promise;
        if (turn !== sequence) return;
        if (timedPhoto && (!automatic || holdForArt)) seekWhenReady(item.songStart);
        nextPhoto.alt=item.alt || item.title || 'Birthday album photo '+(index+1);
        nextPhoto.id='photo';
        photo.replaceWith(nextPhoto);
        photo=nextPhoto;
      }
      shown=item;
      if (keepPhoto) showDetails();
      openViewer();
      caption.textContent=item.title || '';
      caption.hidden=!item.title;
      frame.style.visibility='visible';
      fit();
      cast(direction,automatic);
      releaseUnused();
      // Paint the incoming portrait, caption and first gold accents together.
      // The film has its own fireworks, already timed to its soundtrack.
      if (keepPhoto) showPhotoSparks(direction);
    })();
    const media = (async () => {
      if (!needsSource) {
        if (!automatic && clip) seekWhenReady(0);
        return;
      }
      const url=await assetURL(clip ? item.asset : track.asset);
      if (turn!==sequence) return;
      setSource(url, nextOwner, clip ? 0 : (item.songStart ?? positions.get(nextOwner) ?? 0));
    })();
    try {
      await Promise.all([appearance,media]);
      if (turn!==sequence) return;
      ready=true; message('');
      if (running) playActive();
      const next=catalog.items[index+1];
      if (next && !navigator.connection?.saveData && !/2g/.test(navigator.connection?.effectiveType||'')) {
        if (next.kind==='photo') preparePhoto(next.asset).promise.catch(()=>{});
        else assetURL(next.asset).catch(()=>{});
      }
    } catch {
      if (turn!==sequence) return;
      openViewer(); pause(); failed=true; label(); message('This memory didn’t load. Tap Try again or skip ahead.');
    } finally { clearTimeout(loadingNotice); }
  }
  function toggle() {
    if (failed) { running=true; select(index); return; }
    if (ended) { positions.clear(); running=true; select(0); return; }
    if (running) { pause(); return; }
    running=true; message(''); label(); playActive();
  }
  get('toggle').addEventListener('click',toggle);
  get('prev').addEventListener('click',()=>select(index-1));
  function adjacent(direction) {
    if (direction > 0 && item?.finale) return;
    select(index+direction);
  }
  get('next').addEventListener('click',()=>adjacent(1));
  function finishRecording() {
    if (!ready || !running) return;
    if (item.kind === 'video') { advance(); return; }
    if (Number.isFinite(item.songStart)) {
      const next = catalog.items.findIndex((m,i) => i > index && !Number.isFinite(m.songStart));
      if (next >= 0) select(next,true);
      else advance();
    }
  }
  // Native phone controls and audio interruptions can pause the element directly.
  player.addEventListener('pause',()=>{
    if (ready && running && player.paused && !player.ended && !player.error) pause();
  });
  player.addEventListener('playing',()=>{
    if (!ready || player.paused || running || ended || failed) return;
    if (document.hidden || library.open) { player.pause(); return; }
    running=true;
    label();
    if (!timerFrame) timerFrame=requestAnimationFrame(step);
  });
  player.addEventListener('ended', finishRecording);
  player.addEventListener('error',()=>{
    if (!ready || !player.hasAttribute('src') || !item) return;
    recoverPlayback();
  });
  let swipe;
  stage.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button!==0) return;
    swipe={id:e.pointerId,x:e.clientX,y:e.clientY};
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointercancel',()=>swipe=null);
  stage.addEventListener('pointerup',e=>{
    if (!swipe || e.pointerId!==swipe.id) return;
    const dx=e.clientX-swipe.x, dy=e.clientY-swipe.y; swipe=null;
    if (Math.abs(dx)>40 && Math.abs(dx)>Math.abs(dy)*1.25) adjacent(dx<0?1:-1);
  });
  document.addEventListener('keydown',e=>{
    if (!catalog || get('album').hidden || library.open || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key==='ArrowRight' || e.key==='ArrowLeft') { e.preventDefault(); adjacent(e.key==='ArrowRight'?1:-1); }
  });
  function fillGrid() {
    if (get('tiles').childElementCount) return;
    catalog.items.forEach((m,i)=>{
      const btn=document.createElement('button'), n=document.createElement('span');
      if (m.bonus && i===primaryCount) {
        const heading=document.createElement('h3');
        heading.className='library-bonus';heading.textContent='More birthday memories';
        get('tiles').append(heading);
      }
      btn.type='button'; n.textContent=String(m.bonus ? i-primaryCount+1 : i+1);
      btn.setAttribute('aria-label',[m.finale?'Finale':m.kind==='video'?'Video':'Photo',n.textContent,m.alt || m.title].filter(Boolean).join(' '));
      const columns=catalog.grid.columns || 8, rows=catalog.grid.rows || 9;
      const thumb=m.thumbIndex ?? i;
      btn.style.backgroundSize=(columns*100)+'% '+(rows*100)+'%';
      btn.style.backgroundPosition=(thumb%columns*100/Math.max(1,columns-1))+'% '+(Math.floor(thumb/columns)*100/Math.max(1,rows-1))+'%';
      btn.append(n);
      if (m.kind==='video') { const icon=document.createElement('b'); icon.textContent='▶'; btn.append(icon); }
      btn.addEventListener('click',()=>{
        const resume=resumeLibrary;
        resumeLibrary=false; library.close();
        running=resume; select(i);
      });
      get('tiles').append(btn);
    });
  }
  get('browse').addEventListener('click',async()=>{
    resumeLibrary=running; pause(); fillGrid();
    const tiles=[...get('tiles').querySelectorAll('button')];
    tiles.forEach((b,i)=>b.setAttribute('aria-current',String(i===index)));
    library.showModal();
    tiles[index].scrollIntoView({block:'nearest'});
    try {
      gridURL=gridURL || await assetURL(catalog.grid);
      tiles.forEach(b=>b.style.backgroundImage='url("'+gridURL+'")');
    } catch { /* Numbered entries remain available when the thumbnail download fails. */ }
  });
  library.addEventListener('close',()=>{
    if (!resumeLibrary || document.hidden) return;
    resumeLibrary=false; running=true; label(); playActive();
  });
  get('close-library').addEventListener('click',()=>library.close());
  function background() { resumeLibrary=false; if (item) pause(); }
  document.addEventListener('visibilitychange',()=>{if (document.hidden) background();});
  window.addEventListener('pagehide',background);
  function openViewer() {
    if (!get('album').hidden) return;
    get('entrance').hidden=true; get('album').hidden=false; get('browse').hidden=false;
    greeting.openAlbum(get('album-heading'));
  }
  unlock.addEventListener('submit',async e=>{
    e.preventDefault();
    if (starting || (Date.now()<opening && !preview)) return;
    starting=true;
    const submit=unlock.querySelector('button'), field=get('pin'), status=get('unlock-message');
    submit.disabled=true; status.textContent='Opening your album…';
    // Prime this same inline element while Safari still has the tap.
    player.src='silence.m4a';
    player.play().catch(()=>{});
    try {
      const box=window.albumEnvelope;
      const seed=await crypto.subtle.importKey('raw',new TextEncoder().encode(field.value),'PBKDF2',false,['deriveKey']);
      const wrap=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:unbase(box.salt),iterations:box.rounds},seed,{name:'AES-GCM',length:256},false,['decrypt']);
      let plain;
      try { plain=await decrypt(wrap,unbase(box.payload)); }
      catch { status.textContent='That PIN didn’t open the album. Try again.'; field.select(); return; }
      catalog=JSON.parse(new TextDecoder().decode(plain));
      const firstBonus=catalog.items.findIndex(memory=>memory.bonus);
      primaryCount=firstBonus<0 ? catalog.items.length : firstBonus;
      mediaKey=await crypto.subtle.importKey('raw',unbase(catalog.key),'AES-GCM',false,['decrypt']);
      delete catalog.key;
      await openStreamSession();
      field.value=''; field.blur();
      running=!document.hidden;
      await select(0);
    } catch { status.textContent='The album couldn’t open. Refresh and try again.'; }
    finally { starting=false; submit.disabled=false; }
  });
})();

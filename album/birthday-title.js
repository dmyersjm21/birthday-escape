function createBirthdayGreeting(heading, player, library) {
  const label = heading.textContent.trim();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return { openAlbum: header => header.append(heading), setCues() {} };

  const line = document.createElement('span');
  line.className = 'greeting-line';
  line.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('aria-hidden', 'true');
  const letters = [];
  for (const word of label.split(' ')) {
    const group = document.createElement('span');
    group.className = word === 'Tal' ? 'greeting-word greeting-name' : 'greeting-word';
    for (const character of word) {
      const slot = document.createElement('span'), ink = document.createElement('span');
      slot.className = 'greeting-slot';
      ink.className = 'greeting-ink';
      ink.textContent = character;
      slot.append(ink); group.append(slot);
      letters.push({slot, ink, x: 0, top: 0, h: 0, lift: 0});
    }
    line.append(group);
  }
  heading.setAttribute('aria-label', label);
  heading.replaceChildren(line, canvas);

  const last = letters.length - 1;
  const lead = .85, spacing = .22, fall = 1.25;
  const lastDrop = lead + last * spacing;
  const landed = lastDrop + fall;
  const clamp = v => Math.max(0, Math.min(1, v));
  const mix = (a, b, n) => a + (b - a) * n;
  let album = false, cues = [], elapsed = 0, previous = 0, frame = 0;
  let width = 0, height = 0, scale = 1;

  function measure() {
    const box = heading.getBoundingClientRect();
    if (!box.width || !box.height) return;
    width = box.width; height = box.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(width * dpr);
    canvas.height = Math.ceil(height * dpr);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    for (const l of letters) {
      const r = l.slot.getBoundingClientRect();
      l.x = r.left - box.left + r.width / 2;
      l.top = r.top - box.top;
      l.h = r.height;
    }
    scale = Math.min(1.15, Math.max(.68, letters[0].h / 51));
    wake();
  }

  function birdPosition(t) {
    const progress = (t - lead) / spacing;
    const i = Math.min(last, Math.max(0, Math.floor(progress)));
    const x = progress < 0
      ? mix(-20, letters[0].x - 9 * scale, clamp(t / lead))
      : mix(letters[i].x, letters[Math.min(i+1,last)].x, clamp(progress-i)) - 9 * scale;
    const y = 28 * scale - 3 * Math.sin(t * 3.1);
    const perch = clamp((t - lastDrop) / fall);
    const ease = perch * perch * (3 - 2 * perch);
    const end = letters[last];
    return {x:mix(x, end.x + scale, ease), y:mix(y, end.top + .16 * end.h + end.lift, ease), perch:ease};
  }

  // The drawing origin is the bird's feet, so it can perch on the moving final letter.
  const tail = new Path2D('M-7 -12 Q-16 -14 -26 -20 L-18 -10 L-25 -9 Q-17 -6 -5 -7Z');
  const body = new Path2D('M-15 -12 Q-8 -15 -3 -16 Q1 -17 4 -22 C9 -28 17 -22 15 -16 Q15 -13 11 -12 Q8 -6 3 -5 Q-4 -3 -15 -12Z');
  const wing = new Path2D('M0 0 C-6 -3 -16 -9 -22 -24 Q-15 -20 -10 -19 Q-7 -15 -2 -12 Q2 -7 0 0Z');
  const heart = new Path2D('M0 2 C-9 -4 -6 -10 0 -6 C6 -10 9 -4 0 2Z');
  function bird(p,t) {
    ctx.save(); ctx.translate(p.x,p.y); ctx.scale(scale,scale);
    ctx.lineJoin='round'; ctx.lineWidth=1;
    ctx.strokeStyle='#583a41'; ctx.fillStyle='#eeb964';
    ctx.fill(tail); ctx.stroke(tail);
    if (p.perch>.55) {
      ctx.strokeStyle='#e4a965';ctx.beginPath();
      ctx.moveTo(2,-6);ctx.lineTo(0,-.5);ctx.lineTo(-2,0);
      ctx.moveTo(5,-6);ctx.lineTo(4,-1);ctx.lineTo(6,0);ctx.stroke();
    }
    const gold=ctx.createLinearGradient(0,-25,3,-4);
    gold.addColorStop(0,'#fff2bf');gold.addColorStop(.47,'#ffd384');gold.addColorStop(1,'#da8f49');
    ctx.fillStyle=gold;ctx.strokeStyle='#845344';ctx.fill(body);ctx.stroke(body);
    ctx.save();ctx.translate(-2,-13);
    ctx.rotate(-p.perch*.82);
    ctx.scale(1,mix(.42+.55*Math.sin(t*10),.82,p.perch));
    ctx.fillStyle='#efb45e';ctx.fill(wing);ctx.strokeStyle='#ffe1a0';ctx.stroke(wing);
    ctx.beginPath();ctx.moveTo(-2,-3);ctx.quadraticCurveTo(-8,-10,-16,-17);ctx.stroke();ctx.restore();
    ctx.fillStyle='#f9cb70';ctx.beginPath();ctx.moveTo(14,-19);ctx.lineTo(22,-18);ctx.lineTo(14,-16);ctx.fill();
    ctx.fillStyle='#3c2231';ctx.beginPath();ctx.arc(11.1,-20,1.25,0,Math.PI*2);ctx.fill();
    if(p.perch>.85) {
      ctx.translate(23,-21);ctx.rotate(.18);ctx.scale(.55,.55);ctx.fillStyle='#ffb8cb';ctx.fill(heart);
    }
    ctx.restore();
  }

  function glint(x,y,size,alpha) {
    ctx.save();ctx.translate(x,y);ctx.globalAlpha=alpha;ctx.fillStyle='#fff2b7';
    ctx.shadowColor='#ffbe52';ctx.shadowBlur=5;
    ctx.beginPath();ctx.moveTo(0,-size);ctx.quadraticCurveTo(.6,-.65,size*.78,0);
    ctx.quadraticCurveTo(.6,.65,0,size);ctx.quadraticCurveTo(-.6,.65,-size*.78,0);
    ctx.quadraticCurveTo(-.6,-.65,0,-size);ctx.fill();ctx.restore();
  }

  // The spark goes from letter to letter and back, with a small arc between neighbours.
  function sparkAt(t) {
    const travel=(1-Math.cos(t*.74))*.5*last;
    const i=Math.min(last-1,Math.floor(travel)), f=travel-i;
    const a=letters[i], b=letters[i+1];
    return {x:mix(a.x,b.x,f),y:mix(a.top+a.h*.75+a.lift,b.top+b.h*.75+b.lift,f)-Math.sin(Math.PI*f)*a.h*.27};
  }

  function render(now) {
    frame=0;
    if(document.hidden || library.open || !width){previous=0;return;}
    if(previous && now-previous<1000/30){wake();return;}
    const playing=album && !player.paused && !player.ended && player.readyState>=2;
    if(reduced.matches) elapsed=landed;
    else if(previous && (elapsed<landed || !album || playing)) elapsed+=Math.min(.10,(now-previous)/1000);
    previous=now;

    const t=player.currentTime || 0;
    let lo=0, hi=cues.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if((cues[mid]>>>2)/50<=t)lo=mid+1;else hi=mid;}
    const head=birdPosition(elapsed);
    const threads=[];
    for(const [i,l] of letters.entries()) {
      const release=lead+i*spacing, age=elapsed-release;
      let dx=0,dy=0,angle=0,zoom=1,opacity=1;
      if(age<fall && !reduced.matches) {
        const from=age<0 ? head : birdPosition(release);
        const f=clamp(age/fall), ease=1-Math.pow(1-f,3);
        const queue=clamp(-age/.53);
        dx=(from.x+17*scale-l.x-queue*20)*(1-ease) + Math.sin(f*Math.PI)*3;
        dy=(from.y-9*scale-l.top-queue*3)*(1-ease) - Math.sin(f*2*Math.PI)*(1-f)*5;
        angle=(i%2 ? 1 : -1)*(1-ease)*13;
        zoom=mix(.65,1,ease);opacity=clamp((age+.53)/.25);
        if(age<0 && opacity>.02)threads.push({x:l.x+dx,y:l.top+dy+l.h*.17,opacity});
      }
      let beat=0;
      if(playing && !reduced.matches && age>0) {
        const length=.46+(i%4)*.052;
        for(let k=lo-1;k>=0;k--){
          const cue=cues[k], delay=t-(cue>>>2)/50;
          if(delay>.85)break;
          const phase=(delay-(i%5)*.026)/length;
          if(phase<=0 || phase>=1)continue;
          const accent=(.42+(cue&3)*.16)*((i+k)%3===0?1:.61);
          beat=Math.max(beat,Math.sin(Math.PI*phase)*accent);
        }
        const strength=beat*clamp(age/fall);
        dy-=strength*Math.min(l.h*.14,7);
        angle+=strength*(i%2 ? 5 : -5);
        dx+=strength*Math.sin(i*2)*1.8;
      }
      l.lift=dy;
      l.ink.style.opacity=String(opacity);
      l.ink.style.transform='translate('+dx.toFixed(2)+'px,'+dy.toFixed(2)+'px) rotate('+angle.toFixed(2)+'deg) scale('+zoom.toFixed(3)+')';
    }
    ctx.clearRect(0,0,width,height);
    const p=birdPosition(elapsed);
    for(const thread of threads){
      ctx.strokeStyle='rgba(255,220,147,'+(.75*thread.opacity)+')';ctx.lineWidth=.8;
      ctx.beginPath();ctx.moveTo(p.x+21*scale,p.y-18*scale);ctx.quadraticCurveTo(thread.x+4,thread.y+1,thread.x,thread.y);ctx.stroke();
    }
    bird(p,elapsed);
    if(elapsed>=landed){
      const travelTime=reduced.matches?3.4:elapsed-landed;
      for(let j=3;j>=0;j--){const point=sparkAt(Math.max(0,travelTime-j*.075));glint(point.x,point.y,(j?2-j*.27:4.7)*scale,j?.53-j*.10:1);}
    }
    if(!reduced.matches && (elapsed<landed || !album || playing))wake();
    else previous=0;
  }

  function wake(){if(!frame && !document.hidden && !library.open)frame=requestAnimationFrame(render);}
  new ResizeObserver(measure).observe(heading);
  for(const event of ['playing','pause','seeked','ended','loadeddata'])player.addEventListener(event,wake);
  reduced.addEventListener('change',wake);
  document.addEventListener('visibilitychange',()=>{previous=0;wake();});
  library.addEventListener('close',()=>{previous=0;wake();});
  measure();
  return {
    openAlbum(header){album=true;header.append(heading);elapsed=0;previous=0;measure();},
    setCues(next){cues=next || [];wake();}
  };
}

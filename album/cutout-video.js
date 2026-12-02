// The movie stores the illustration on the left and its opacity on the right.
// Both halves and the audio share a single iOS-compatible playback clock.
function createCutoutVideo(canvas, video) {
  let paint, active = false, previousTime = -1, frameRequest = 0;
  let needsSnapshot = true, retry = 0, snapshot, sample;
  // A seek can complete in WebKit before the decoded pixels reach the video texture.
  // Keep the last visible frame until the new frame contains the dancer's opacity.
  function decodedSnapshot() {
    if (!snapshot) {
      snapshot = document.createElement('canvas').getContext('2d');
      sample = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
      sample.canvas.width = sample.canvas.height = 12;
    }
    const w = video.videoWidth, h = video.videoHeight;
    if (snapshot.canvas.width !== w || snapshot.canvas.height !== h) {
      snapshot.canvas.width = w;
      snapshot.canvas.height = h;
    }
    snapshot.drawImage(video, 0, 0, w, h);
    sample.drawImage(snapshot.canvas, w / 2, 0, w / 2, h, 0, 0, 12, 12);
    const rgba = sample.getImageData(0, 0, 12, 12).data;
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i] > 64) return snapshot.canvas;
    }
    return null;
  }
  function softwareRenderer() {
    const scratch = document.createElement('canvas');
    const source = scratch.getContext('2d', { willReadFrequently: true });
    const output = canvas.getContext('2d');
    return frame => {
      const w = Math.max(1, Math.min(440, Math.floor(video.videoWidth / 2)));
      const h = Math.round(w * video.videoHeight / (video.videoWidth / 2));
      if (canvas.width !== w || canvas.height !== h) {
        scratch.width = 2 * w;
        scratch.height = canvas.height = h;
        canvas.width = w;
      }
      source.drawImage(frame, 0, 0, 2 * w, h);
      const pixels = source.getImageData(0, 0, 2 * w, h);
      for (let y = 0; y < h; y++) {
        let color = y * w * 8;
        for (let x = 0; x < w; x++, color += 4) {
          pixels.data[color + 3] = pixels.data[color + 4 * w];
        }
      }
      output.putImageData(pixels, 0, 0, 0, 0, w, h);
    };
  }
  function gpuRenderer(gl) {
    const program = gl.createProgram();
    const compile = (type, code) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    };
    compile(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 uv; void main(){uv=vec2((p.x+1.)*.5,(1.-p.y)*.5);gl_Position=vec4(p,0.,1.);}');
    compile(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 uv; uniform sampler2D movie; void main(){vec2 p=vec2(uv.x*.5,uv.y);gl_FragColor=vec4(texture2D(movie,p).rgb,texture2D(movie,p+vec2(.5,0.)).r);}');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Video shader unavailable');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const dimension of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, dimension, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    return frame => {
      if (gl.isContextLost()) throw new Error('Video context lost');
      if (canvas.width !== video.videoWidth / 2 || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth / 2;
        canvas.height = video.videoHeight;
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, frame);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }
  function fallback() {
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
    paint = softwareRenderer();
  }
  function draw(force = false) {
    if (!active || video.readyState < 2 || video.videoWidth < 2 || video.seeking) return;
    if (!force && Math.abs(previousTime - video.currentTime) < 1 / 45 && !canvas.hidden) return;
    let frame = video;
    if (needsSnapshot || video.paused) {
      frame = decodedSnapshot();
      if (!frame) {
        if (!retry) retry = setTimeout(() => { retry = 0; draw(true); }, 60);
        return;
      }
      clearTimeout(retry);
      retry = 0;
      needsSnapshot = false;
    }
    try {
      if (!paint) {
        const gl = canvas.getContext('webgl', {alpha:true, premultipliedAlpha:false, antialias:false, preserveDrawingBuffer:true});
        paint = gl ? gpuRenderer(gl) : softwareRenderer();
      }
      paint(frame);
    } catch {
      fallback();
      paint(frame);
    }
    previousTime = video.currentTime;
    if (canvas.hidden) canvas.parentElement.classList.add('cutout-ready');
    canvas.hidden = false;
  }
  function watchFrames() {
    if (!active || !video.requestVideoFrameCallback || frameRequest) return;
    frameRequest = video.requestVideoFrameCallback(() => {
      frameRequest = 0;
      if (active) { draw(true); watchFrames(); }
    });
  }
  function refresh() {
    if (!active) return;
    requestAnimationFrame(() => draw(true));
  }
  video.addEventListener('seeking', () => { needsSnapshot = true; });
  video.addEventListener('loadeddata', refresh);
  video.addEventListener('pause', refresh);
  video.addEventListener('seeked', refresh);
  video.addEventListener('ended', draw);
  return {
    setActive(value) {
      active = value;
      clearTimeout(retry);
      retry = 0;
      needsSnapshot = true;
      if (frameRequest) video.cancelVideoFrameCallback(frameRequest);
      frameRequest = 0;
      previousTime = -1;
      canvas.hidden = true;
      canvas.parentElement.classList.remove('cutout-ready');
      watchFrames();
    },
    draw() { if (!frameRequest || canvas.hidden) draw(); }
  };
}

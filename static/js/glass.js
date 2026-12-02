// Glass mockup: the beach video drawn by WebGL2 behind the page, and every visible card (plus the nameplate and the
// tab bar) drawn as a slab of thick tinted glass at the same place. The DOM keeps the text and the clicks; the canvas
// only paints what sits behind them. Per pixel inside a slab: a rounded bevel height field gives a surface normal,
// the view ray refracts through it (Snell, one index per colour channel = dispersion), travels the slab's thickness
// and samples the blurred beach there; the glass absorbs by thickness (Beer-Lambert), scatters a little (frost),
// reflects the sky by Fresnel and catches a specular glint. Without WebGL2 the page keeps its normal look.
(function () {
    const MAX = 24;
    const video = document.getElementById("myVideo");
    const canvas = document.createElement("canvas");
    canvas.id = "glass";
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false });
    if (!gl || !video) return;
    document.body.prepend(canvas);
    document.documentElement.classList.add("glass-on");

    // Tints = the colour the glass passes at its base thickness, density = how strongly it absorbs,
    // milk = how much frost scatters (keeps the ink readable), milkColor = the colour of that frost.
    const KINDS = {
        sage:  { tint: [0.80, 0.90, 0.78], density: 1.0, milk: 0.50, milkColor: [0.93, 0.96, 0.90] },
        sand:  { tint: [0.98, 0.86, 0.62], density: 1.0, milk: 0.50, milkColor: [0.99, 0.95, 0.85] },
        sea:   { tint: [0.70, 0.88, 0.88], density: 1.0, milk: 0.50, milkColor: [0.90, 0.96, 0.95] },
        paper: { tint: [0.93, 0.92, 0.87], density: 0.8, milk: 0.55, milkColor: [0.97, 0.96, 0.92] },
        green: { tint: [0.30, 0.62, 0.50], density: 1.3, milk: 0.42, milkColor: [0.08, 0.30, 0.24] },
    };
    const kindOf = el => el.classList.contains("contact-card") || el.classList.contains("bar") ? "green"
        : ["sage", "sand", "sea"].find(k => el.classList.contains(k)) || "paper";

    const vs = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

    const fs = `#version 300 es
precision highp float;
uniform sampler2D uTex;     // the beach, cover-fitted and Gaussian-blurred, in screen space (blur passes below)
uniform vec2 uRes;
uniform float uDpr;
uniform int uCount;
uniform vec4 uRect[${MAX}];   // x, y, w, h in device px from the top left
uniform vec4 uTint[${MAX}];   // rgb, density
uniform vec4 uMilk[${MAX}];   // rgb, amount
uniform vec4 uMisc[${MAX}];   // radius, hover 0..1, -, -
out vec4 o;

float sdRR(vec2 p, vec2 c, vec2 b, float r) {
    vec2 q = abs(p - c) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// the blurred beach at p; r > 0 frosts it further with a golden-angle disk (smooth: the source is already soft)
vec3 beach(vec2 p, float r) {
    vec2 px = 1.0 / uRes;
    vec2 uv = vec2(p.x, uRes.y - p.y) * px;
    if (r < 0.5) return texture(uTex, uv).rgb;
    vec3 c = vec3(0.0);
    for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.39996;
        float rr = sqrt((float(i) + 0.5) / 12.0) * r;
        c += texture(uTex, uv + vec2(cos(a), sin(a)) * rr * px).rgb;
    }
    return c / 12.0;
}

void main() {
    float D = uDpr;
    vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
    vec3 L = normalize(vec3(-0.45, -0.75, 0.55));       // the sun, top left (y grows downward)

    // the open beach: blurred like the live site, a thin sand veil, the slabs' soft shadows
    vec3 col = mix(beach(p, 0.0), vec3(0.91, 0.88, 0.81), 0.10);
    float shade = 1.0;
    int hit = -1; float hd = 1e9;
    for (int i = 0; i < ${MAX}; i++) {
        if (i >= uCount) break;
        vec4 R = uRect[i];
        vec2 c = R.xy + R.zw * 0.5, b = R.zw * 0.5;
        float rad = uMisc[i].x, lift = 1.0 + uMisc[i].y;
        // a contact shadow that hugs the slab: starts at its edge, a little deeper below it
        float ds = sdRR(p - vec2(0.0, 3.0) * D * lift, c, b, rad);
        shade *= 1.0 - 0.22 * (1.0 - smoothstep(-2.0 * D, 12.0 * D * lift, ds));
        float d = sdRR(p, c, b, rad);
        if (d < hd) { hd = d; hit = i; }
    }
    col *= shade;

    if (hit >= 0 && hd < 1.0 * D) {
        vec4 R = uRect[hit];
        vec2 c = R.xy + R.zw * 0.5, b = R.zw * 0.5;
        float rad = uMisc[hit].x, hover = uMisc[hit].y;
        float d = min(hd, 0.0);

        // bevel: the surface rises as h(x) = 1 - exp(-x / W) with x px in from the edge, so its slope fades
        // out smoothly instead of stopping at a set width (no visible line where the bevel ends)
        float x = -d;
        float W = 9.0 * D;
        float H = 14.0 * D;
        float fall = exp(-x / W);                         // 1 at the edge, 0 deep inside
        float h = 1.0 - fall;
        float slope = H / W * fall;
        vec2 e = vec2(0.5, 0.0);
        vec2 g = vec2(sdRR(p + e.xy, c, b, rad) - sdRR(p - e.xy, c, b, rad),
                      sdRR(p + e.yx, c, b, rad) - sdRR(p - e.yx, c, b, rad));
        float gl = length(g);                             // 0 on a card's centre lines: no slope there anyway
        g = gl > 1e-4 ? g / gl : vec2(0.0);               // points outward
        vec3 n = normalize(vec3(g * slope, 1.0));
        float thick = 26.0 * D + H * h;

        // refraction per channel: crown glass dispersion, exaggerated a touch so it reads on screen
        vec3 I = vec3(0.0, 0.0, -1.0);
        vec3 etas = vec3(1.0 / 1.49, 1.0 / 1.52, 1.0 / 1.56);
        float frost = mix(4.0, 12.0, 1.0 - exp(-x / (1.6 * W))) * D;
        vec3 seen;
        for (int k = 0; k < 3; k++) {
            vec3 r = refract(I, n, etas[k]);
            vec2 off = r.xy / max(-r.z, 0.2) * thick * 1.5;
            seen[k] = beach(p + off, frost)[k];
        }

        // absorption through the path length, then the frost's own scattered light
        vec4 T = uTint[hit], M = uMilk[hit];
        float path = thick / (26.0 * D) / max(n.z, 0.3);
        vec3 glass = seen * pow(T.rgb, vec3(T.a * path));
        glass = mix(glass, M.rgb, M.a * (0.8 + 0.2 * h));
        // a faint sheen down the face, brighter at the top
        glass += 0.05 * (1.0 - clamp((p.y - R.y) / max(R.w, 1.0), 0.0, 1.0)) * (0.6 + 0.4 * M.a);

        // Fresnel reflection of a pale sky, specular glint from the sun, rim light on the lit edges
        float F = 0.04 + 0.96 * pow(1.0 - n.z, 5.0);
        glass = mix(glass, vec3(1.0, 0.99, 0.95), F * 0.85);
        vec3 Hv = normalize(L + vec3(0.0, 0.0, 1.0));
        float spec = pow(max(dot(n, Hv), 0.0), 24.0) * exp(-x / (2.0 * W));
        glass += spec * (0.22 + 0.18 * hover) * vec3(1.0, 0.98, 0.92);
        float lit = dot(g, -normalize(L.xy));
        float rim = exp(-(-d) / (1.2 * D));
        glass += rim * (lit > 0.0 ? 0.45 * lit : 0.0) * vec3(1.0);
        glass *= 1.0 - rim * (lit < 0.0 ? 0.35 * -lit : 0.0);

        float inside = 1.0 - smoothstep(-0.75 * D, 0.75 * D, hd);
        col = mix(col, glass, inside);
    }
    o = vec4(col, 1.0);
}`;

    // pass 1: the video, cover-fitted to the window, into a quarter-size buffer (mip level = no aliasing)
    const fsCover = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexSize, uOut;
out vec4 o;
void main() {
    vec2 q = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y);
    float scale = max(uOut.x / uTexSize.x, uOut.y / uTexSize.y);
    vec2 uv = (q - uOut * 0.5) / (uTexSize * scale) + 0.5;
    o = vec4(textureLod(uTex, uv, max(log2(1.0 / scale), 0.0)).rgb, 1.0);
}`;
    // passes 2 and 3: a true Gaussian, once across and once down (what CSS blur() does)
    const fsBlur = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uDir;
uniform float uSigma;
out vec4 o;
void main() {
    vec2 size = vec2(textureSize(uSrc, 0));
    vec2 uv = gl_FragCoord.xy / size;
    int reach = int(ceil(3.0 * uSigma));
    vec3 c = vec3(0.0); float ws = 0.0;
    for (int i = -40; i <= 40; i++) {
        if (i < -reach || i > reach) continue;
        float x = float(i), w = exp(-x * x / (2.0 * uSigma * uSigma));
        c += w * texture(uSrc, uv + uDir * x / size).rgb;
        ws += w;
    }
    o = vec4(c / ws, 1.0);
}`;
    const BLUR_CSS_PX = 14;     // Gaussian sigma of the open beach (the live site's CSS is blur(8px))
    const DOWN = 4;             // the blur buffers are a quarter of the canvas: plenty for a blur this wide

    function compile(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
    }
    function program(fsrc, names) {
        const p = gl.createProgram();
        gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
        gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsrc));
        gl.bindAttribLocation(p, 0, "a");
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        const u = {};
        names.forEach(n => u[n] = gl.getUniformLocation(p, n));
        return { p, u };
    }
    const main = program(fs, ["uTex", "uRes", "uDpr", "uCount", "uRect", "uTint", "uMilk", "uMisc"]);
    const cover = program(fsCover, ["uTex", "uTexSize", "uOut"]);
    const blur = program(fsBlur, ["uSrc", "uDir", "uSigma"]);
    const U = main.u;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    let texW = 0, texH = 0;
    function upload(src, w, h) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.generateMipmap(gl.TEXTURE_2D);
        texW = w; texH = h;
    }
    // the poster first (it paints at once), the video frames once main.js has started it
    const poster = new Image();
    poster.onload = () => { if (!texW) upload(poster, poster.naturalWidth, poster.naturalHeight); };
    poster.src = video.getAttribute("poster");

    // two quarter-size buffers to ping-pong the blur through; rebuilt when the window changes size
    const fbos = [0, 1].map(() => ({ fb: gl.createFramebuffer(), tex: gl.createTexture(), w: 0, h: 0 }));
    function sizeFbos() {
        const w = Math.max(1, Math.ceil(canvas.width / DOWN)), h = Math.max(1, Math.ceil(canvas.height / DOWN));
        for (const f of fbos) {
            if (f.w === w && f.h === h) continue;
            gl.bindTexture(gl.TEXTURE_2D, f.tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.tex, 0);
            f.w = w; f.h = h;
        }
        return [w, h];
    }
    function blurBeach() {
        const [w, h] = sizeFbos();
        gl.viewport(0, 0, w, h);
        gl.activeTexture(gl.TEXTURE0);
        gl.useProgram(cover.p);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[0].fb);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(cover.u.uTex, 0);
        gl.uniform2f(cover.u.uTexSize, texW, texH);
        gl.uniform2f(cover.u.uOut, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(blur.p);
        gl.uniform1i(blur.u.uSrc, 0);
        gl.uniform1f(blur.u.uSigma, Math.min(BLUR_CSS_PX * dpr / DOWN, 13));
        [[0, 1, [1, 0]], [1, 0, [0, 1]]].forEach(([src, dst, dir]) => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[dst].fb);
            gl.bindTexture(gl.TEXTURE_2D, fbos[src].tex);
            gl.uniform2f(blur.u.uDir, dir[0], dir[1]);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        });
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return fbos[0].tex;
    }

    const rects = new Float32Array(MAX * 4), tints = new Float32Array(MAX * 4),
          milks = new Float32Array(MAX * 4), misc = new Float32Array(MAX * 4);
    const hover = new WeakMap();
    let dpr = 1;

    function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    }

    function collect() {
        let n = 0;
        const els = document.querySelectorAll(".nameplate, .bar, .tab-pane.active .card");
        for (const el of els) {
            if (n >= MAX) break;
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.bottom < -60 || r.top > innerHeight + 60) continue;
            const k = KINDS[kindOf(el)];
            rects.set([r.left * dpr, r.top * dpr, r.width * dpr, r.height * dpr], n * 4);
            tints.set([...k.tint, k.density], n * 4);
            milks.set([...k.milkColor, k.milk], n * 4);
            // hover eases in and out so the glint and the lift move rather than jump
            const target = el.matches(":hover") || el.matches(":focus-within") ? 1 : 0;
            const hv = (hover.get(el) || 0) + (target - (hover.get(el) || 0)) * 0.15;
            hover.set(el, hv);
            const rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
            misc.set([rad * dpr, hv, 0, 0], n * 4);
            n++;
        }
        return n;
    }

    function frame() {
        resize();
        if (video.readyState >= 2 && !video.paused) upload(video, video.videoWidth, video.videoHeight);
        if (texW) {
            const n = collect();
            const blurred = blurBeach();
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.useProgram(main.p);
            gl.bindTexture(gl.TEXTURE_2D, blurred);
            gl.uniform1i(U.uTex, 0);
            gl.uniform2f(U.uRes, canvas.width, canvas.height);
            gl.uniform1f(U.uDpr, dpr);
            gl.uniform1i(U.uCount, n);
            gl.uniform4fv(U.uRect, rects);
            gl.uniform4fv(U.uTint, tints);
            gl.uniform4fv(U.uMilk, milks);
            gl.uniform4fv(U.uMisc, misc);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();

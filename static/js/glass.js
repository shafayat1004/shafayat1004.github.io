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
uniform sampler2D uTex;
uniform vec2 uTexSize, uRes;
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

// the beach, cover-fitted to the window, blurred by blurDev device px (mip level + a golden-angle disk)
vec3 beach(vec2 p, float blurDev) {
    float scale = max(uRes.x / uTexSize.x, uRes.y / uTexSize.y);
    vec2 uv = (p - uRes * 0.5) / (uTexSize * scale) + 0.5;
    float rTex = blurDev / scale;
    float lod = max(log2(max(rTex, 1.0)) - 1.0, 0.0);
    vec3 c = vec3(0.0);
    for (int i = 0; i < 8; i++) {
        float a = float(i) * 2.39996;
        float r = sqrt((float(i) + 0.5) / 8.0) * rTex;
        c += textureLod(uTex, uv + vec2(cos(a), sin(a)) * r / uTexSize, lod).rgb;
    }
    return c / 8.0;
}

void main() {
    float D = uDpr;
    vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
    vec3 L = normalize(vec3(-0.45, -0.75, 0.55));       // the sun, top left (y grows downward)

    // the open beach: blurred like the live site, a thin sand veil, the slabs' soft shadows
    vec3 col = mix(beach(p, 3.5 * D), vec3(0.91, 0.88, 0.81), 0.10);
    float shade = 1.0, caustic = 0.0;
    int hit = -1; float hd = 1e9;
    for (int i = 0; i < ${MAX}; i++) {
        if (i >= uCount) break;
        vec4 R = uRect[i];
        vec2 c = R.xy + R.zw * 0.5, b = R.zw * 0.5;
        float rad = uMisc[i].x, lift = 1.0 + uMisc[i].y;
        float ds = sdRR(p - vec2(4.0, 12.0) * D * lift, c, b, rad);
        shade *= 1.0 - 0.32 * (1.0 - smoothstep(-10.0 * D, 30.0 * D * lift, ds));
        // light focused by the bevel lands as a bright thin band just past the shadow's lit side
        float dc = sdRR(p - vec2(-3.0, -5.0) * D, c, b, rad);
        caustic += 0.06 * exp(-pow((dc - 3.0 * D) / (2.5 * D), 2.0)) * step(0.0, dc);
        float d = sdRR(p, c, b, rad);
        if (d < hd) { hd = d; hit = i; }
    }
    col = col * shade + caustic * vec3(1.0, 0.97, 0.88);

    if (hit >= 0 && hd < 1.0 * D) {
        vec4 R = uRect[hit];
        vec2 c = R.xy + R.zw * 0.5, b = R.zw * 0.5;
        float rad = uMisc[hit].x, hover = uMisc[hit].y;
        float d = min(hd, 0.0);

        // bevel: height h(t) = 1 - (1 - t)^4 over the outer B px, flat beyond
        float B = min(18.0 * D, min(b.x, b.y) * 0.6);
        float H = 18.0 * D;
        float t = clamp(-d / B, 0.0, 1.0);
        float h = 1.0 - pow(1.0 - t, 4.0);
        float slope = H / B * 4.0 * pow(1.0 - t, 3.0);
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
        float frost = mix(2.5, 15.0, smoothstep(0.0, 1.0, t)) * D;
        vec3 seen;
        for (int k = 0; k < 3; k++) {
            vec3 r = refract(I, n, etas[k]);
            vec2 off = r.xy / max(-r.z, 0.2) * thick * 2.4;
            seen[k] = beach(p + off, frost)[k];
        }

        // absorption through the path length, then the frost's own scattered light
        vec4 T = uTint[hit], M = uMilk[hit];
        float path = thick / (26.0 * D) / max(n.z, 0.3);
        vec3 glass = seen * pow(T.rgb, vec3(T.a * path));
        glass = mix(glass, M.rgb, M.a);
        // a faint sheen down the face, brighter at the top
        glass += 0.05 * (1.0 - clamp((p.y - R.y) / max(R.w, 1.0), 0.0, 1.0)) * (0.6 + 0.4 * M.a);

        // Fresnel reflection of a pale sky, specular glint from the sun, rim light on the lit edges
        float F = 0.04 + 0.96 * pow(1.0 - n.z, 5.0);
        glass = mix(glass, vec3(1.0, 0.99, 0.95), F * 0.85);
        vec3 Hv = normalize(L + vec3(0.0, 0.0, 1.0));
        float spec = pow(max(dot(n, Hv), 0.0), 90.0) * (1.0 - t * 0.6);
        glass += spec * (0.55 + 0.35 * hover) * vec3(1.0, 0.98, 0.92);
        float lit = dot(g, -normalize(L.xy));
        float rim = exp(-(-d) / (1.2 * D));
        glass += rim * (lit > 0.0 ? 0.45 * lit : 0.0) * vec3(1.0);
        glass *= 1.0 - rim * (lit < 0.0 ? 0.35 * -lit : 0.0);

        float inside = 1.0 - smoothstep(-0.75 * D, 0.75 * D, hd);
        col = mix(col, glass, inside);
    }
    o = vec4(col, 1.0);
}`;

    function compile(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const U = {};
    ["uTex", "uTexSize", "uRes", "uDpr", "uCount", "uRect", "uTint", "uMilk", "uMisc"]
        .forEach(n => U[n] = gl.getUniformLocation(prog, n));

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aLoc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(aLoc);
    gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uTex, 0);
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
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform2f(U.uTexSize, texW, texH);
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

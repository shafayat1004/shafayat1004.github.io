// Glass mockup: the beach video drawn by WebGL2 behind the page, and every visible card (plus the nameplate and the
// tab bar) drawn as a slab of thick tinted glass at the same place. The DOM keeps the text and the clicks; the canvas
// only paints what sits behind them. Per pixel inside a slab: a rounded bevel height field gives a surface normal,
// the view ray refracts through it (Snell, one index per colour channel = dispersion), travels the slab's thickness
// and samples the blurred beach there; the glass absorbs by thickness (Beer-Lambert), scatters a little (frost),
// reflects the sky by Fresnel and catches a specular glint. Without WebGL2 the page keeps its normal look.
(function () {
    const MAX = 40;
    const video = document.getElementById("myVideo");
    const canvas = document.createElement("canvas");
    canvas.id = "glass";
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl || !video) return;
    // touch screens (iOS Safari above all) scroll the page on their own fast path, ahead of any script: a canvas
    // fixed to the screen then shows each card's glass where the card was a moment ago. There the canvas scrolls
    // with the page instead (moved to the current scroll at every draw, a margin taller than the screen, inside a
    // holder that clips it to the page), so the glass stays on its card; only the blurred beach can lag, unseen.
    // The bar, fixed to the screen there, is CSS glass (glass.css .touch-glass)
    const TOUCH = matchMedia("(hover: none)").matches;
    if (TOUCH) {
        const holder = document.createElement("div");
        holder.className = "glass-holder";
        holder.append(canvas);
        document.body.prepend(holder);
        document.documentElement.classList.add("touch-glass");
    } else {
        document.body.prepend(canvas);
    }
    document.documentElement.classList.add("glass-on");

    // each skill tile takes a faint tint of its logo (glass.css), so neighbours stand apart: the brand colour of a
    // masked logo, the average colour of a picture logo's coloured pixels, else a hue from the skill's name
    const tintOf = img => {
        try {
            const c = document.createElement("canvas");
            c.width = c.height = 16;
            const x = c.getContext("2d", { willReadFrequently: true });
            x.drawImage(img, 0, 0, 16, 16);
            const d = x.getImageData(0, 0, 16, 16).data;
            let r = 0, g = 0, b = 0, w = 0;
            for (let i = 0; i < d.length; i += 4) {
                const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
                const k = (d[i + 3] / 255) * ((mx - mn) / 255 + 0.05);   // coloured, opaque pixels count most
                r += d[i] * k; g += d[i + 1] * k; b += d[i + 2] * k; w += k;
            }
            return w > 0.5 ? `rgb(${r / w | 0}, ${g / w | 0}, ${b / w | 0})` : "";
        } catch (e) { return ""; }
    };
    const hueOf = text => `hsl(${[...text].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7)} 45% 50%)`;
    document.querySelectorAll(".skill").forEach(tile => {
        const ico = tile.querySelector(".ico");
        const set = c => tile.style.setProperty("--tint", c || hueOf(tile.textContent.trim()));
        const brand = ico && ico.style.getPropertyValue("--brand");
        if (brand) return set(brand);
        if (!ico || ico.tagName !== "IMG") return set("");
        if (ico.complete && ico.naturalWidth) set(tintOf(ico));
        else ico.addEventListener("load", () => set(tintOf(ico)), { once: true });
    });

    // the page's scrollbar as a glass rod over the beach (glass.css hides the browser's own one); drag to scroll
    if (matchMedia("(hover: hover)").matches) {
        const root = document.documentElement;
        const rod = document.createElement("div");
        rod.className = "rod";
        rod.setAttribute("aria-hidden", "true");
        document.body.append(rod);
        root.classList.add("has-rod");
        let h = 0, travel = 0;
        const place = () => {
            const total = root.scrollHeight, view = innerHeight;
            rod.hidden = total <= view + 1;
            if (rod.hidden) return;
            h = Math.max(44, view * view / total);
            travel = view - h - 8;
            rod.style.height = h + "px";
            rod.style.transform = `translateY(${4 + travel * scrollY / (total - view)}px)`;
        };
        addEventListener("scroll", place, { passive: true });
        addEventListener("resize", place);
        new ResizeObserver(place).observe(document.body);
        place();
        let grab = null;
        rod.addEventListener("pointerdown", e => {
            grab = { y: e.clientY, s: scrollY };
            rod.setPointerCapture(e.pointerId);
            rod.classList.add("dragging");
            e.preventDefault();
        });
        rod.addEventListener("pointermove", e => {
            if (!grab) return;
            const per = (root.scrollHeight - innerHeight) / Math.max(travel, 1);
            scrollTo(0, grab.s + (e.clientY - grab.y) * per);
        });
        const drop = () => { grab = null; rod.classList.remove("dragging"); };
        rod.addEventListener("pointerup", drop);
        rod.addEventListener("pointercancel", drop);
    }

    // Tints = the colour the glass passes at its base thickness, density = how strongly it absorbs,
    // milk = how much frost scatters (keeps the ink readable), milkColor = the colour of that frost.
    const KINDS = {
        sage:  { tint: [0.80, 0.90, 0.78], density: 1.0, milk: 0.66, milkColor: [0.93, 0.96, 0.90] },
        sand:  { tint: [0.98, 0.86, 0.62], density: 1.0, milk: 0.66, milkColor: [0.99, 0.95, 0.85] },
        sea:   { tint: [0.70, 0.88, 0.88], density: 1.0, milk: 0.66, milkColor: [0.90, 0.96, 0.95] },
        paper: { tint: [0.93, 0.92, 0.87], density: 0.8, milk: 0.68, milkColor: [0.97, 0.96, 0.92] },
        green: { tint: [0.30, 0.62, 0.50], density: 1.3, milk: 0.42, milkColor: [0.08, 0.30, 0.24] },
        tab:   { tint: [0.95, 0.93, 0.87], density: 0.6, milk: 0.62, milkColor: [0.98, 0.96, 0.91] },
        tabOn: { tint: [0.99, 0.88, 0.68], density: 0.8, milk: 0.62, milkColor: [0.99, 0.94, 0.84] },
        arrow: { tint: [0.34, 0.66, 0.54], density: 1.2, milk: 0.40, milkColor: [0.10, 0.34, 0.28] },
    };
    const kindOf = el => el.classList.contains("tab") ? (el.classList.contains("active") ? "tabOn" : "tab")
        : el.classList.contains("arrow") ? "arrow" : el.classList.contains("contact-card") || el.classList.contains("bar") ? "green"
        : ["sage", "sand", "sea"].find(k => el.classList.contains(k)) || "paper";

    const vs = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

    const fs = `#version 300 es
precision highp float;
uniform sampler2D uTex;     // the beach, cover-fitted and Gaussian-blurred, in screen space (blur passes below)
uniform sampler2D uFrost;   // the same, blurred again: what the frosted glass shows
uniform vec2 uRes;
uniform float uDpr;
uniform int uCount;
uniform vec4 uRect[${MAX}];   // x, y, w, h in device px from the top left
uniform vec4 uTint[${MAX}];   // rgb, density
uniform vec4 uMilk[${MAX}];   // rgb, amount
uniform vec4 uMisc[${MAX}];   // radius, hover 0..1, -, -
uniform vec2 uMouse;         // the pointer, device px from the top left
uniform float uClear;        // 1 = touch: the page shows the beach (the CSS video); draw only slabs and shadows
uniform float uMouseOn;      // 0 = no pointer (touch, left the window), 1 = pointer in play
out vec4 o;

float sdRR(vec2 p, vec2 c, vec2 b, float r) {
    vec2 q = abs(p - c) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// the blurred beach at p; f = 0..1 blends toward the frosted copy (both made by the blur passes below)
vec3 beach(vec2 p, float f) {
    vec2 uv = vec2(p.x, uRes.y - p.y) / uRes;
    vec3 a = texture(uTex, uv).rgb;
    return f <= 0.0 ? a : mix(a, texture(uFrost, uv).rgb, f);
}

// golden-hour light: a low warm amber, not white
const vec3 SUN = vec3(1.0, 0.74, 0.40);

// the light: the pointer, hovering above the glass (the sun from the top left when there is no pointer)
vec3 lightDir(vec2 p) {
    vec3 sun = normalize(vec3(-0.45, -0.75, 0.55));
    vec3 cur = normalize(vec3(uMouse - p, 220.0 * uDpr));
    return normalize(mix(sun, cur, uMouseOn));
}
// its light on the beach: a wide warm pool and a small bright core
vec3 glow(vec2 q, float core) {
    if (uMouseOn <= 0.0) return vec3(0.0);
    vec2 d = q - uMouse;
    float r2 = dot(d, d), D = uDpr;
    return uMouseOn * SUN *
        (0.05 * exp(-r2 / (2.0 * pow(130.0 * D, 2.0))) + core * exp(-r2 / (2.0 * pow(16.0 * D, 2.0))));
}

float sdOf(int i, vec2 p) {
    vec4 R = uRect[i];
    return sdRR(p, R.xy + R.zw * 0.5, R.zw * 0.5, uMisc[i].x);
}

// one slab of glass seen at p (d = p's signed distance to its outline)
vec3 glassAt(int i, vec2 p, float d) {
    float D = uDpr;
    vec4 R = uRect[i];
    vec2 c = R.xy + R.zw * 0.5, b = R.zw * 0.5;
    float rad = uMisc[i].x, hover = uMisc[i].y;

    // bevel: the surface rises as h(x) = 1 - exp(-x / W), x px in from the edge, so its slope fades out
    // smoothly instead of stopping at a set width; small slabs (the arrows) get a narrower, thinner bevel
    // the bevel follows a rounder copy of the outline (corner radius at least 4 W): on the real one the
    // slope direction flips along each corner's diagonal, which drew a crease the light picked out
    float W = min(12.0 * D, min(b.x, b.y) * 0.4);
    float rs = min(max(rad, 4.0 * W), min(b.x, b.y));
    float x = max(-sdRR(p, c, b, rs), 0.0);
    float H = 2.4 * W;
    float fall = exp(-x / W);
    float h = 1.0 - fall;
    float slope = H / W * fall;
    vec2 e = vec2(0.5, 0.0);
    vec2 g = vec2(sdRR(p + e.xy, c, b, rs) - sdRR(p - e.xy, c, b, rs),
                  sdRR(p + e.yx, c, b, rs) - sdRR(p - e.yx, c, b, rs));
    float gl = length(g);                             // 0 on a card's centre lines: no slope there anyway
    g = gl > 1e-4 ? g / gl : vec2(0.0);               // points outward
    vec3 n = normalize(vec3(g * slope, 1.0));
    float thick = 2.2 * W + H * h;

    // refraction per channel: crown glass dispersion, exaggerated so it reads on screen; the pointer's
    // light on the beach is bent the same way, so its glow slides around the edges as it moves
    vec3 I = vec3(0.0, 0.0, -1.0);
    vec3 etas = vec3(1.0 / 1.48, 1.0 / 1.52, 1.0 / 1.57);
    float frost = 0.35 + 0.65 * (1.0 - exp(-x / (1.6 * W)));
    vec3 seen;
    for (int k = 0; k < 3; k++) {
        vec3 r = refract(I, n, etas[k]);
        vec2 off = r.xy / max(-r.z, 0.2) * thick * 3.2;
        seen[k] = beach(p + off, frost)[k] + glow(p + off, 0.12)[k];
    }

    // absorption through the path length, then the frost's own scattered light
    vec4 T = uTint[i], M = uMilk[i];
    float path = thick / (2.2 * W) / max(n.z, 0.3);
    vec3 glass = seen * pow(T.rgb, vec3(T.a * path));
    glass = mix(glass, M.rgb, M.a * (0.55 + 0.45 * h));   // denser frost inside (text), clearer bevel
    glass += 0.05 * (1.0 - clamp((p.y - R.y) / max(R.w, 1.0), 0.0, 1.0)) * (0.6 + 0.4 * M.a);

    // Fresnel reflection of a pale sky; glint and rim light on the bevel that faces the light
    vec3 L = lightDir(p);
    float F = 0.04 + 0.96 * pow(1.0 - n.z, 5.0);
    glass = mix(glass, vec3(1.0, 0.93, 0.80), F * 0.65);
    vec3 Hv = normalize(L + vec3(0.0, 0.0, 1.0));
    float spec = pow(max(dot(n, Hv), 0.0), 14.0) * exp(-x / (2.0 * W));
    glass += spec * (0.09 + 0.05 * hover + 0.08 * uMouseOn) * SUN;
    float lit = dot(g, normalize(L.xy + 1e-5));
    // every bevel that faces the light glows along its whole length, strongest at the very edge
    glass += pow(max(lit, 0.0), 1.5) * fall * (0.04 + 0.06 * uMouseOn) * SUN;
    float rim = exp(-max(-d, 0.0) / (1.2 * D));
    glass += rim * max(lit, 0.0) * (0.18 + 0.07 * uMouseOn) * mix(SUN, vec3(1.0), 0.4);
    glass *= 1.0 - rim * max(-lit, 0.0) * 0.3;
    return glass;
}

// a slab's soft contact shadow, thrown away from the light
float shadowOf(int i, vec2 p) {
    float D = uDpr;
    vec4 R = uRect[i];
    vec2 c = R.xy + R.zw * 0.5;
    float lift = 1.0 + uMisc[i].y;
    vec2 away = mix(vec2(0.0, 1.0), normalize(c - uMouse + 1e-3), uMouseOn);
    float ds = sdRR(p - away * 3.5 * D * lift, c, R.zw * 0.5, uMisc[i].x);
    return 0.18 * (1.0 - smoothstep(-1.5 * D, 8.0 * D * lift, ds));
}

void main() {
    float D = uDpr;
    vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);

    // the open beach, a thin sand veil, the pointer's warm pool of light, the slabs' shadows
    vec3 col = mix(beach(p, 0.0), vec3(0.91, 0.88, 0.81), 0.10) + glow(p, 0.0);
    // slabs come in page order, so one that sits on another (an arrow on its card) comes later: top = last
    int top = -1, under = -1;
    float dTop = 1e9, dUnder = 1e9, shade = 1.0;
    for (int i = 0; i < ${MAX}; i++) {
        if (i >= uCount) break;
        float d = sdOf(i, p);
        if (d < 0.75 * D) { under = top; dUnder = dTop; top = i; dTop = d; }
        else shade *= 1.0 - shadowOf(i, p);
    }
    // premultiplied: on touch the open beach is left clear (only the shadows' black at their strength)
    vec4 acc = uClear > 0.5 ? vec4(0.0, 0.0, 0.0, 1.0 - shade) : vec4(col * shade, 1.0);
    if (under >= 0) {
        vec3 gu = glassAt(under, p, dUnder) * (1.0 - shadowOf(top, p));
        acc = mix(acc, vec4(gu, 1.0), 1.0 - smoothstep(-0.75 * D, 0.75 * D, dUnder));
    }
    if (top >= 0) acc = mix(acc, vec4(glassAt(top, p, dTop), 1.0), 1.0 - smoothstep(-0.75 * D, 0.75 * D, dTop));
    o = acc;
}`;

    // pass 1: the video, cover-fitted to the window, into a quarter-size buffer (mip level = no aliasing)
    const fsCover = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexSize, uOut;
uniform vec2 uView;          // the box the video covers (the screen; on touch its tallest height), buffer px
uniform float uOff, uZoom;   // touch: buffer rows above the screen; the CSS video's scale(1.06)
out vec4 o;
void main() {
    vec2 q = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y - uOff);
    float scale = max(uView.x / uTexSize.x, uView.y / uTexSize.y) * uZoom;
    vec2 uv = (q - uView * 0.5) / (uTexSize * scale) + 0.5;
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
    // the blur is a share of the picture's shown width, not screen pixels: an ultrawide stretches the 640 px video
    // five times and a phone shows a narrow slice of it, so a fixed pixel blur looked weak on one, heavy on the other
    const BLUR_FRAC = 0.0065;   // Gaussian sigma of the open beach (10 css px on a 1440 x 900 screen)
    const FROST_FRAC = 0.0088;  // the frost's extra sigma on top of that (glass as frosted as before: 17 px total)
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
    const main = program(fs, ["uTex", "uRes", "uDpr", "uCount", "uRect", "uTint", "uMilk", "uMisc", "uMouse", "uMouseOn", "uFrost", "uClear"]);
    const cover = program(fsCover, ["uTex", "uTexSize", "uOut", "uView", "uOff", "uZoom"]);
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

    // gapless loop: <video loop> jumps back to the start at the end and stalls a few frames there. A twin copy
    // waits paused on its first frame; when the playing one reaches its last frame the twin starts, the canvas
    // switches to it, and the other rewinds to wait for the next round. The file's own ending already dissolves
    // into its opening, so the switch lands on the next frame
    let playing = video, waiting = null;
    video.classList.add("beach-on");
    video.loop = false;
    video.addEventListener("loadedmetadata", () => {
        if (waiting || !video.currentSrc) return;
        waiting = document.createElement("video");
        Object.assign(waiting, { muted: true, playsInline: true, preload: "auto", src: video.currentSrc });
        waiting.className = "video-twin";
        waiting.setAttribute("aria-hidden", "true");
        document.body.append(waiting);
        waiting.load();
    });
    window.glassVideo = () => playing;                 // for checks from the console: which copy is drawn
    function loopIfDue() {
        if (!playing.duration || (playing.paused && !playing.ended)) return;
        if (!playing.ended && playing.duration - playing.currentTime > 0.05) return;
        if (!waiting || waiting.readyState < 2) {              // twin not ready yet: a plain rewind
            if (playing.ended) { playing.currentTime = 0; playing.play().catch(() => {}); }
            return;
        }
        waiting.play().catch(() => {});
        const done = playing;
        playing = waiting;
        waiting = done;
        done.pause();
        done.currentTime = 0;
        if (TOUCH) { playing.classList.add("beach-on"); done.classList.remove("beach-on"); }
    }

    // two quarter-size buffers to ping-pong the blur through; rebuilt when the window changes size
    const fbos = [0, 1, 2].map(() => ({ fb: gl.createFramebuffer(), tex: gl.createTexture(), w: 0, h: 0 }));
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
        gl.uniform2f(cover.u.uView, viewW * dpr / DOWN, viewH * dpr / DOWN);
        gl.uniform1f(cover.u.uOff, margin * dpr / DOWN);
        gl.uniform1f(cover.u.uZoom, TOUCH ? 1.06 : 1.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(blur.p);
        gl.uniform1i(blur.u.uSrc, 0);
        const pass = (src, dst, dir, sigma) => {
            gl.uniform1f(blur.u.uSigma, Math.min(sigma * dpr / DOWN, 13));
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[dst].fb);
            gl.bindTexture(gl.TEXTURE_2D, fbos[src].tex);
            gl.uniform2f(blur.u.uDir, dir[0], dir[1]);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        const shown = Math.max(viewW, viewH * texW / texH) * (TOUCH ? 1.06 : 1);   // the picture's width, css px
        pass(0, 1, [1, 0], BLUR_FRAC * shown);  // the open beach: 0 -> 1 across, 1 -> 0 down
        pass(1, 0, [0, 1], BLUR_FRAC * shown);
        pass(0, 1, [1, 0], FROST_FRAC * shown); // the frost: blurred once more into 2
        pass(1, 2, [0, 1], FROST_FRAC * shown);
        if (TOUCH) {                            // the CSS video (the page's beach there) gets the same blur
            const css = (BLUR_FRAC * shown / 1.06).toFixed(1) + "px";
            if (css !== beachBlur) { root.style.setProperty("--beach-blur", css); beachBlur = css; }
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return [fbos[0].tex, fbos[2].tex];
    }

    const rects = new Float32Array(MAX * 4), tints = new Float32Array(MAX * 4),
          milks = new Float32Array(MAX * 4), misc = new Float32Array(MAX * 4);
    const hover = new WeakMap();
    let dpr = 1, lastMask = "";

    // the pointer as the light: follows a mouse or pen, fades out on touch or when it leaves the window
    const mouse = { x: innerWidth * 0.25, y: innerHeight * 0.1, on: 0, want: 0 };
    addEventListener("pointermove", e => {
        if (e.pointerType === "touch") { mouse.want = 0; return; }
        mouse.x = e.clientX; mouse.y = e.clientY; mouse.want = 1;
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { mouse.want = 0; });
    addEventListener("blur", () => { mouse.want = 0; });

    let margin = 0;                                        // touch: canvas rows above and below the screen
    let viewW = innerWidth, viewH = innerHeight, beachBlur = "";
    const root = document.documentElement;
    // touch: the screen's tallest height (browser bars hidden), so their sliding never resizes the beach
    const lvh = document.createElement("div");
    lvh.style.cssText = "position:fixed;top:0;height:100lvh;width:0;visibility:hidden;pointer-events:none";
    if (TOUCH) document.body.append(lvh);
    function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, TOUCH ? 1.25 : 1.5);   // mostly blur: plenty, and cheaper
        viewW = root.clientWidth;
        viewH = TOUCH ? (lvh.offsetHeight || innerHeight) : innerHeight;
        margin = TOUCH ? Math.round(viewH * 0.35) : 0;
        const cssW = viewW, cssH = viewH + 2 * margin;
        const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w; canvas.height = h;
            if (TOUCH) { canvas.style.width = cssW + "px"; canvas.style.height = cssH + "px"; }
        }
    }

    function collect() {
        let n = 0;
        // slabs in stacking order: later ones lie on top (an arrow on its card); the tab bar, sticky over
        // the cards when scrolled, always last, and its tabs on it
        const bar = document.querySelector(".bar");
        const els = [...document.querySelectorAll(".nameplate, .tab-pane.active .card, .tab-pane.active .card-head .arrow"),
                     ...(TOUCH ? [] : [bar, ...bar.querySelectorAll(".tab")])];
        const br = bar.getBoundingClientRect();
        let over = false;
        for (const el of els) {
            if (n >= MAX) break;
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.bottom < -margin - 60 || r.top > innerHeight + margin + 60) continue;
            if (!bar.contains(el) && r.top < br.bottom && r.bottom > br.top && r.left < br.right && r.right > br.left) over = true;
            const k = KINDS[kindOf(el)];
            rects.set([r.left * dpr, (r.top + margin) * dpr, r.width * dpr, r.height * dpr], n * 4);
            tints.set([...k.tint, k.density], n * 4);
            milks.set([...k.milkColor, k.milk], n * 4);
            // hover eases in and out so the glint and the lift move rather than jump
            const target = el.matches(":hover") || el.matches(":focus-within") ? 1 : 0;
            const hv = (hover.get(el) || 0) + (target - (hover.get(el) || 0)) * 0.15;
            hover.set(el, hv);
            // the etched text's lit lip: away from the light (sun up-left, or the pointer 220 px above the page);
            // shorter when the light is overhead. Written only when it moves, to spare style work
            if (!el.classList.contains("arrow")) {
                const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
                let ax = 0.45, ay = 0.75;
                if (mouse.on > 0.01) {
                    const dx = cx - mouse.x, dy = cy - mouse.y, d = Math.hypot(dx, dy) || 1;
                    const tilt = d / Math.hypot(d, 220);
                    ax = ax * (1 - mouse.on) + dx / d * tilt * mouse.on;
                    ay = ay * (1 - mouse.on) + dy / d * tilt * mouse.on;
                }
                const len = Math.hypot(ax, ay) || 1, k = 0.7 + 0.5 * Math.min(len, 1);
                const ex = (ax / len * k).toFixed(1), ey = (ay / len * k).toFixed(1);
                if (el.dataset.ex !== ex || el.dataset.ey !== ey) {
                    el.dataset.ex = ex; el.dataset.ey = ey;
                    el.style.setProperty("--ex", ex);
                    el.style.setProperty("--ey", ey);
                }
            }
            const rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
            misc.set([rad * dpr, hv, 0, 0], n * 4);
            n++;
        }
        // the canvas cannot bend the page's own text and pictures: while the bar lies over the cards, they fade
        // out as they slide under it (a mask on main), so the bar shows only glass (not while a viewer is open)
        const main = document.getElementById("main");
        let mask = "";
        if (over && !TOUCH && !document.body.classList.contains("modal-open")) {
            const mr = main.getBoundingClientRect(), t = br.top - mr.top, b = br.bottom - mr.top;
            mask = `linear-gradient(to bottom, #000 ${t - 10}px, transparent ${t + 2}px, transparent ${b - 2}px, #000 ${b + 10}px)`;
        }
        if (mask !== lastMask) {
            main.style.webkitMaskImage = main.style.maskImage = mask;
            lastMask = mask;
        }
        return n;
    }

    function frame() {
        resize();
        loopIfDue();
        if (playing.readyState >= 2 && !playing.paused) upload(playing, playing.videoWidth, playing.videoHeight);
        if (texW) {
            const n = collect();
            const [blurred, frosted] = blurBeach();
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.useProgram(main.p);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, frosted);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, blurred);
            gl.uniform1i(U.uTex, 0);
            gl.uniform1i(U.uFrost, 1);
            gl.uniform2f(U.uRes, canvas.width, canvas.height);
            gl.uniform1f(U.uDpr, dpr);
            gl.uniform1i(U.uCount, n);
            gl.uniform4fv(U.uRect, rects);
            gl.uniform4fv(U.uTint, tints);
            gl.uniform4fv(U.uMilk, milks);
            gl.uniform4fv(U.uMisc, misc);
            mouse.on += (mouse.want - mouse.on) * 0.12;
            gl.uniform2f(U.uMouse, mouse.x * dpr, (mouse.y + margin) * dpr);
            gl.uniform1f(U.uMouseOn, mouse.on);
            gl.uniform1f(U.uClear, TOUCH ? 1 : 0);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            if (TOUCH) canvas.style.transform = `translateY(${scrollY - margin}px)`;   // with the frame just drawn
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();

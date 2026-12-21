// to tell you the truth... I don't quite understand all of this plumbing stuff.
// I watched a tutorial (yeah, after about 6 years of coding I still watch tutorials... what a shame.)
// but then I decided to just copy some generic pre-made buttons from those typical library websites.
// I wish I could tell you I understand, but I don't. I just know I got my
// config I can edit and that's about it.

(() => {
    'use strict';

    /* ================= CONFIG ================= */
    const CFG = {
        START: 10,                 // number shown on day 1
        START_DATE: '2026-12-11',  // date (YYYY-MM-DD) that day 1 begins at 00:00
        TIMEZONE: null,            // null = each visitor's local midnight; or e.g. 'Europe/Budapest'
        // hours into the "0" day (Dec 21) before the message takes over.
        // 11 = 11:00 AM on Dec 21. Days still flip at midnight; only the
        // "0" → message swap is moved off the day boundary.
        ZERO_HOURS: 10.45,
        BG_SAT_START: .35,         // background saturation on day 1; ramps to 1 by the zero day
        MESSAGE: `Finally we're reunited!.\nI'm glad you're here again.`,
    };
    /* ========================================= */

    const DAY = 864e5, HOUR = 36e5;
    const $ = (s, r = document) => r.querySelector(s);
    const q = new URLSearchParams(location.search);

    const START = CFG.START;
    const ZERO_H = q.has('zero') ? +q.get('zero') : CFG.ZERO_HOURS;

    /* ---------- clock ---------- */
    const parseWall = s => {
        const m = String(s).match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?)?/);
        return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
    };

    const zoned = () => {
        const p = {};
        new Intl.DateTimeFormat('en-CA', {
            timeZone: CFG.TIMEZONE || undefined, hourCycle: 'h23',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
        }).formatToParts(new Date()).forEach(x => { p[x.type] = +x.value; });
        return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    };

    const clock = { manual: false, w0: 0, r0: 0, speed: 1 };
    const now = () => clock.manual ? clock.w0 + (Date.now() - clock.r0) * clock.speed : zoned();
    const setWall = ms => { clock.w0 = ms; clock.r0 = Date.now(); clock.manual = true; };
    const setSpeed = s => { setWall(now()); clock.speed = s; };
    const goLive = () => { clock.manual = false; clock.speed = 1; };

    const startWall = parseWall(q.get('startdate') || CFG.START_DATE) ?? parseWall('2026-12-11');
    if (q.has('now')) { const w = parseWall(q.get('now')); if (w != null) setWall(w); }
    if (q.has('speed') && clock.manual) clock.speed = Math.max(0, +q.get('speed') || 1);

    /* ---------- what exists at a given moment ---------- */
    const entriesAt = w => {
        const el = w - startWall;
        const d = Math.max(0, Math.floor(el / DAY));
        const hasMsg = el >= START * DAY + ZERO_H * HOUR;
        const list = [];
        for (let i = 0; i <= Math.min(d, START); i++) {
            if (hasMsg && START - i === 0) continue;   // retire the "0" tab once the message lands
            list.push({ type: 'num', n: START - i, day: i + 1 });
        }
        if (hasMsg) list.push({ type: 'msg' });
        return list;
    };

    /* ---------- DOM ---------- */
    const svg = $('#numeral'), numText = $('#n'), msgEl = $('#message');
    const tabs = $('#tabs'), row = $('.tabrow', tabs), caption = $('#caption');
    const prev = $('.prev', tabs), next = $('.next', tabs);
    msgEl.textContent = CFG.MESSAGE;
    msgEl.style.whiteSpace = 'pre-line';

    const pad = n => String(n).padStart(2, '0');
    let view = 0, follow = true, tabSig = null, shownKey = null, swapToken = 0, list = [];
    let bgSat = CFG.BG_SAT_START;

    const go = i => {
        view = Math.max(0, Math.min(list.length - 1, i));
        follow = view === list.length - 1;
        render();
    };

    const buildTabs = () => {
        row.textContent = '';
        list.forEach((e, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = e.type === 'msg' ? 'tab is-msg' : 'tab';
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-label', e.type === 'msg' ? 'Message' : 'Day ' + e.day);
            b.addEventListener('click', () => go(i));
            row.appendChild(b);
        });
    };

    const swap = async entry => {
        const key = entry.type === 'num' ? 'n' + entry.n : 'msg';
        if (key === shownKey) return;
        const first = shownKey === null;
        const wasMsg = shownKey === 'msg';
        shownKey = key;
        const token = ++swapToken;

        if (entry.type === 'msg') {
            // The "0" stays on stage, but SUPER DIM and gently out of focus,
            // while the message fades in on top of it.
            svg.getAnimations().forEach(a => a.cancel());
            svg.hidden = false;
            svg.classList.remove('is-zero');
            svg.classList.add('is-dim');
            numText.textContent = '0';
            svg.setAttribute('aria-label', '0');
            msgEl.hidden = false;
            if (!first) {
                msgEl.animate(
                    [{ opacity: 0, filter: 'blur(14px)', transform: 'scale(.96)' },
                    { opacity: 1, filter: 'blur(0)', transform: 'scale(1)' }],
                    { duration: 480, easing: 'cubic-bezier(.2,.7,.2,1)' });
            }
            return;
        }

        // Going back to a number: fade the message out first, then un-dim the numeral.
        if (wasMsg && !msgEl.hidden) {
            const anim = msgEl.animate(
                [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(14px)' }],
                { duration: 260, fill: 'forwards' });
            await anim.finished.catch(() => { });
            if (token !== swapToken) return;
            msgEl.hidden = true;
            msgEl.getAnimations().forEach(a => a.cancel());
        }

        svg.getAnimations().forEach(a => a.cancel());
        svg.hidden = false;
        svg.classList.remove('is-dim');
        numText.textContent = entry.n;
        svg.setAttribute('aria-label', String(entry.n));
        svg.classList.toggle('is-zero', entry.n === 0);
        // Coming from a message, the CSS transition on #numeral handles the
        // un-dim reveal; only num→num swaps get a bespoke cross-fade.
        if (!first && !wasMsg) {
            svg.animate(
                [{ opacity: 0, filter: 'blur(14px)', transform: 'scale(.96)' },
                { opacity: 1, filter: 'blur(0)', transform: 'scale(1)' }],
                { duration: 480, easing: 'cubic-bezier(.2,.7,.2,1)' });
        }
    };

    function render() {
        // Rebuild the picker whenever the *structure* changes, not just its length.
        // Day 11 ("0") and the message share the last slot, so list.length stays
        // identical when the message unlocks — that's why the "0" tab lingered.
        const sig = list.map(e => e.type === 'msg' ? 'msg' : e.day + '.' + e.n).join(',');
        if (sig !== tabSig) { buildTabs(); tabSig = sig; }

        tabs.hidden = caption.hidden = list.length < 2;
        [...row.children].forEach((b, i) => b.setAttribute('aria-selected', i === view));
        prev.disabled = view === 0;
        next.disabled = view === list.length - 1;
        const e = list[view];
        caption.textContent = (e.type === 'msg' ? 'MESSAGE' : 'DAY ' + pad(e.day)) +
            (view === list.length - 1 ? '  /  LIVE' : '');
        swap(e);
    }

    prev.addEventListener('click', () => go(view - 1));
    next.addEventListener('click', () => go(view + 1));
    addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft') go(view - 1);
        else if (e.key === 'ArrowRight') go(view + 1);
        else if (e.key === 'D' && e.shiftKey) $('#debug').hidden = !$('#debug').hidden;
    });
    addEventListener('contextmenu', e => e.preventDefault());

    function tick() {
        const w = now();
        list = entriesAt(w);
        const days = Math.floor(Math.max(0, w - startWall) / DAY);
        bgSat = CFG.BG_SAT_START + (1 - CFG.BG_SAT_START) * Math.min(1, days / START);
        if (follow || view > list.length - 1) { view = list.length - 1; follow = true; }
        render();
        if (!$('#debug').hidden) {
            const e = entriesAt(w), last = e[e.length - 1];
            $('#dbgread').textContent =
                new Date(w).toISOString().slice(0, 19).replace('T', ' ') + '\n' +
                (clock.manual ? 'TEST CLOCK x' + clock.speed : 'REAL TIME') + '\n' +
                'latest: ' + (last.type === 'msg' ? 'message' : 'day ' + last.day + ' (' + last.n + ')');
        }
    }

    /* ---------- test panel ---------- */
    const speeds = [1, 60, 600, 3600];
    $('#debug').addEventListener('click', ev => {
        const act = ev.target.dataset?.act;
        if (!act) return;
        const w = now();
        if (act === 'day-') setWall(w - DAY);
        if (act === 'day+') setWall(w + DAY);
        if (act === 'hour+') setWall(w + HOUR);
        if (act === 'midnight') setWall(Math.floor(w / DAY) * DAY + DAY - 10000);
        if (act === 'zero') setWall(startWall + START * DAY + 2000);
        if (act === 'msg') setWall(startWall + START * DAY + ZERO_H * HOUR - 10000);
        if (act === 'speed') { setSpeed(speeds[(speeds.indexOf(clock.speed) + 1) % speeds.length]); ev.target.textContent = 'speed x' + clock.speed; }
        if (act === 'live') { goLive(); $('[data-act=speed]').textContent = 'speed'; }
        tick();
    });
    if (q.has('debug')) $('#debug').hidden = false;

    tick();
    setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) svg.pauseAnimations?.();

    /* ================= background: slow red/black silk (WebGL) ================= */
    const canvas = $('#bg');
    const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) { document.body.classList.add('nogl'); return; }

    const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const fs = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 r; uniform float t; uniform float sat;

vec2 bend(vec2 p){
  for(int i=0;i<4;i++){
    float k=float(i)+1.;
    p+=vec2(sin(p.y*.9*k+t*.07*k+k*1.3), cos(p.x*.8*k-t*.06*k+k*2.1))*(.62/k);
  }
  return p;
}
float H(vec2 p){
  vec2 q=bend(p);
  return .5+.5*sin(q.x*1.35+q.y*.8);
}
void main(){
  vec2 uv=gl_FragCoord.xy/r;
  vec2 p=(uv-.5)*vec2(r.x/r.y,1.)*2.6;
  float e=.02;
  float h=H(p);
  vec2 g=vec2(H(p+vec2(e,0.))-h,H(p+vec2(0.,e))-h)/e;
  vec3 n=normalize(vec3(-g*.28,1.));
  vec3 l=normalize(vec3(-.45,.55,.7));
  float dif=clamp(dot(n,l),0.,1.);
  float spec=pow(clamp(dot(n,normalize(l+vec3(0.,0.,1.))),0.,1.),28.);
  float fold=smoothstep(.0,1.,dif);

  vec3 c=mix(vec3(.008,.002,.004),vec3(.34,.012,.032),fold*fold);
  c+=vec3(.95,.10,.10)*spec*.42;
  c+=vec3(.30,.01,.03)*pow(1.-n.z,1.4)*.55;

  float lum = dot(c, vec3(.299, .587, .114));
  c = mix(vec3(lum), c, sat);

  float v=1.-smoothstep(.3,1.,length(uv-.5)*1.45);
  c*=mix(.35,1.,v);
  gl_FragColor=vec4(c,1.);
}`;

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { document.body.classList.add('nogl'); return; }
    gl.useProgram(prog);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(prog, 'r'),
        uT = gl.getUniformLocation(prog, 't'),
        uS = gl.getUniformLocation(prog, 'sat');

    const fit = () => {
        canvas.width = Math.ceil(innerWidth * .5);
        canvas.height = Math.ceil(innerHeight * .5);
        gl.viewport(0, 0, canvas.width, canvas.height);
    };
    addEventListener('resize', fit);
    fit();

    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? .15 : 1;
    const t0 = performance.now();
    const frame = ts => {
        gl.uniform2f(uR, canvas.width, canvas.height);
        gl.uniform1f(uT, (ts - t0) / 1000 * calm + 20);
        gl.uniform1f(uS, bgSat);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
})();

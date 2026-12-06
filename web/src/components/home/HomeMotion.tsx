"use client";

import { useEffect } from "react";
import { trackLandingEvent, type LandingEventName } from "@/lib/landing-analytics";

type Props = Record<string, string>;

/** data-track names in the homepage markup, mapped to the existing landing events. */
const TRACKED: Record<string, [LandingEventName, Props]> = {
  nav_cta: ["waitlist_cta_clicked", { location: "header" }],
  menu_cta: ["waitlist_cta_clicked", { location: "menu" }],
  nav_how: ["product_cta_clicked", { action: "how_it_works", location: "header" }],
  hero_cta: ["hero_cta_clicked", { location: "hero" }],
  hero_how: ["product_cta_clicked", { action: "how_it_works", location: "hero" }],
  social_instagram: ["social_clicked", { platform: "Instagram" }],
  social_linkedin: ["social_clicked", { platform: "LinkedIn" }],
};

const SHADER = [
  "precision mediump float;uniform vec2 r;uniform float t;",
  "vec3 C0=vec3(1.,.66,.56),C1=vec3(1.,.84,.30),C2=vec3(.45,.91,.68),C3=vec3(.42,.80,1.),W=vec3(1.);",
  "vec3 ramp(float v){v=clamp(v,0.,1.)*3.;if(v<1.)return mix(C0,C1,smoothstep(0.,1.,v));if(v<2.)return mix(C1,C2,smoothstep(1.,2.,v));return mix(C2,C3,smoothstep(2.,3.,v));}",
  "void main(){vec2 uv=gl_FragCoord.xy/r;vec2 q=uv*vec2(r.x/r.y,1.)*1.1;float s=t*.06;",
  "for(int i=1;i<5;i++){float f=float(i);q.x+=.40/f*sin(f*1.8*q.y+s*1.3+f*.7);q.y+=.40/f*cos(f*1.5*q.x-s+f*1.9);}",
  "float v=.5+.5*sin(q.x*1.1+q.y*.8+s);float w=.5+.5*cos(q.x*.7-q.y*1.3-s*.7);",
  "vec3 col=ramp(mix(v,uv.x*.9+.05,.35));col=mix(col,W,.06+.16*w);",
  "col=mix(col,W,smoothstep(.45,0.,uv.y)*.45);gl_FragColor=vec4(col,1.);}",
].join("");

/**
 * Everything that moves on the homepage: the hero glow, the dashboard film, the small
 * looping scenes, scroll reveals, the sticky story window and the footer logo. It works on
 * the server-rendered markup inside #kv-home and undoes everything when the page unmounts.
 * With reduced motion it shows the final state of each scene instead.
 */
export default function HomeMotion() {
  useEffect(() => {
    const root = document.getElementById("kv-home");
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cleanups: Array<() => void> = [];
    let disposed = false;
    const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel);
    const $$ = <T extends Element = HTMLElement>(sel: string) => Array.from(root.querySelectorAll<T>(sel));

    function listen<K extends keyof DocumentEventMap>(target: Document, type: K, fn: (e: DocumentEventMap[K]) => void): void;
    function listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (e: WindowEventMap[K]) => void): void;
    function listen(target: Document | Window, type: string, fn: (e: Event) => void) {
      target.addEventListener(type, fn);
      cleanups.push(() => target.removeEventListener(type, fn));
    }
    function observe(cb: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      const io = new IntersectionObserver(cb, options);
      cleanups.push(() => io.disconnect());
      return io;
    }

    /* ---------- Analytics: clicks on [data-track] ---------- */
    const onClick = (event: MouseEvent) => {
      const el = (event.target as Element | null)?.closest<HTMLElement>("[data-track]");
      const entry = el && TRACKED[el.dataset.track ?? ""];
      if (entry) trackLandingEvent(entry[0], entry[1]);
    };
    root.addEventListener("click", onClick);
    cleanups.push(() => root.removeEventListener("click", onClick));

    /* ---------- Shared helpers ---------- */
    const timers = new Set<number>();
    cleanups.push(() => timers.forEach((id) => window.clearTimeout(id)));
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });
    type Point = { x: number; y: number };
    function glide(host: HTMLElement, cur: HTMLElement, target: Element, ms: number, fx = 0.5, fy = 0.55) {
      const hr = host.getBoundingClientRect();
      const t = target.getBoundingClientRect();
      const x = t.left - hr.left + t.width * fx;
      const y = t.top - hr.top + t.height * fy;
      cur.style.transition = `transform ${ms}ms cubic-bezier(.45,0,.15,1), opacity 300ms ease, scale 160ms ease`;
      cur.style.transform = `translate(${x}px,${y}px)`;
      cur.classList.add("on");
      return sleep(ms).then((): Point => ({ x, y }));
    }
    function place(host: HTMLElement, cur: HTMLElement, fx: number, fy: number) {
      const hr = host.getBoundingClientRect();
      cur.classList.remove("on");
      cur.style.transition = "none";
      cur.style.transform = `translate(${hr.width * fx}px,${hr.height * fy}px)`;
      void cur.offsetWidth;
    }
    function burst(host: HTMLElement, p: Point, color?: string) {
      const b = document.createElement("span");
      b.className = "burst";
      b.style.left = `${p.x}px`;
      b.style.top = `${p.y}px`;
      if (color) b.style.setProperty("--bc", color);
      for (let i = 0; i < 8; i++) {
        const line = document.createElement("i");
        line.style.setProperty("--a", `${i * 45}deg`);
        b.appendChild(line);
      }
      host.appendChild(b);
      window.setTimeout(() => b.remove(), 800);
    }
    async function press(cur: HTMLElement, el?: Element | null) {
      cur.classList.add("down");
      el?.classList.add("pressed");
      await sleep(170);
      cur.classList.remove("down");
      el?.classList.remove("pressed");
      await sleep(160);
    }
    /** Run a scene in a loop while it is on screen; stop cleanly when it leaves. */
    function loopWhileVisible(el: Element, scene: (alive: () => boolean) => Promise<void>, threshold = 0.35) {
      let visible = false;
      let running = false;
      const alive = () => visible && !document.hidden && !disposed;
      const run = async () => {
        if (running) return;
        running = true;
        while (alive()) await scene(alive);
        running = false;
      };
      observe((entries) => {
        visible = entries[0].isIntersecting;
        if (visible) void run();
      }, { threshold }).observe(el);
      listen(document, "visibilitychange", () => {
        if (!document.hidden && visible) void run();
      });
    }

    /* ---------- The living gradient (WebGL, low resolution, paused off screen) ---------- */
    (function glow() {
      const c = $<HTMLCanvasElement>("#glow");
      if (!c) return;
      const gl = c.getContext("webgl", { antialias: false, premultipliedAlpha: false, alpha: false });
      if (!gl) {
        c.style.display = "none";
        return;
      }
      const shader = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const pr = gl.createProgram()!;
      gl.attachShader(pr, shader(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"));
      gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, SHADER));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
        c.style.display = "none";
        return;
      }
      gl.useProgram(pr);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, "p");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const uR = gl.getUniformLocation(pr, "r");
      const uT = gl.getUniformLocation(pr, "t");
      const scale = 0.5;
      const t0 = performance.now();
      let visible = true;
      let raf = 0;
      let last = 0;
      const size = () => {
        const w = Math.max(2, Math.round(c.clientWidth * scale));
        const h = Math.max(2, Math.round(c.clientHeight * scale));
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
          gl.viewport(0, 0, w, h);
        }
      };
      const draw = (now: number) => {
        size();
        gl.uniform2f(uR, c.width, c.height);
        gl.uniform1f(uT, (now - t0) / 1000 + 40);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      const loop = (now: number) => {
        raf = 0;
        if (!visible || document.hidden || disposed) return;
        if (now - last > 33) {
          draw(now);
          last = now;
        }
        raf = requestAnimationFrame(loop);
      };
      cleanups.push(() => cancelAnimationFrame(raf));
      draw(performance.now());
      if (reduce) return;
      observe((entries) => {
        visible = entries[0].isIntersecting;
        if (visible && !raf) raf = requestAnimationFrame(loop);
      }).observe(c);
      listen(document, "visibilitychange", () => {
        if (!document.hidden && visible && !raf) raf = requestAnimationFrame(loop);
      });
      listen(window, "resize", () => draw(performance.now()));
    })();

    /* ---------- Hero: a tutor's morning, on a loop ---------- */
    (function hero() {
      const stage = $("#hero-stage");
      const win = stage?.querySelector<HTMLElement>(".win");
      const cur = $("#cursor");
      const row = $("#live-row");
      const btn = $("#join-btn");
      const title = $("#hero-title");
      const run = $("#h-run");
      if (!stage || !win || !cur || !row || !btn || !title || !run) return;
      if (reduce) {
        win.classList.add("hero-live", "hero-attn", "hero-sum");
        return;
      }
      const reset = () => {
        win.classList.remove("in-class", "hero-live");
        row.classList.remove("picked");
        title.textContent = "Kanvise · Dashboard";
        win.querySelectorAll(".who").forEach((w) => w.classList.remove("on"));
        win.querySelectorAll(".app2 .tile[data-t]").forEach((t) => t.classList.remove("here"));
        run.textContent = "0 min";
      };
      let first = true;
      loopWhileVisible(stage, async (alive) => {
        reset();
        if (first) {
          await sleep(900);
          win.classList.add("hero-attn");
          await sleep(700);
          win.classList.add("hero-sum");
          first = false;
        }
        await sleep(900);
        if (!alive()) return;
        win.classList.add("hero-live"); // Starting soon becomes Live
        await sleep(1000);
        if (!alive()) return;
        place(win, cur, 0.58, 0.96);
        let p = await glide(win, cur, row.querySelector(".lrow__n") ?? row, 1400, 0.3, 0.5);
        await press(cur);
        row.classList.add("picked"); // click the lesson: it highlights
        burst(win, p);
        await sleep(700);
        if (!alive()) return;
        p = await glide(win, cur, btn, 1100);
        await press(cur, btn); // click Join: the classroom opens
        burst(win, p, "var(--indigo)");
        await sleep(450);
        if (!alive()) return;
        cur.classList.remove("on");
        win.classList.add("in-class");
        title.textContent = "Classroom · Cell structure";
        for (let i = 0; i < 5; i++) {
          // students arrive one by one
          await sleep(i ? 750 : 1100);
          if (!alive()) return;
          win.querySelector(`.who[data-s="${i}"]`)?.classList.add("on");
          win.querySelector(`.app2 .tile[data-t="${i}"]`)?.classList.add("here");
        }
        await sleep(900);
        run.textContent = "1 min";
        await sleep(3200);
        if (!alive()) return;
        win.classList.remove("in-class");
        title.textContent = "Kanvise · Dashboard";
        await sleep(1400);
      }, 0.3);
    })();

    /* ---------- Copy-link card: the cursor copies, the button turns green ---------- */
    (function copyCard() {
      const btn = $("#copy-btn");
      const host = btn?.closest<HTMLElement>(".bc__ui");
      const cur = $("#copy-cursor");
      const label = btn?.querySelector("span");
      if (!btn || !host || !cur || !label) return;
      if (reduce) {
        btn.classList.add("ok");
        label.textContent = "Copied";
        return;
      }
      loopWhileVisible(host, async (alive) => {
        btn.classList.remove("ok");
        label.textContent = "Copy";
        place(host, cur, 0.35, 1.05);
        await sleep(1000);
        if (!alive()) return;
        const p = await glide(host, cur, btn, 1300);
        await press(cur, btn);
        btn.classList.add("ok");
        label.textContent = "Copied";
        burst(host, p, "var(--success)");
        await sleep(900);
        cur.classList.remove("on");
        await sleep(4200);
      }, 0.5);
    })();

    /* ---------- One-to-one or groups: switch every 8 seconds ---------- */
    (function seg() {
      const s = $("#seg");
      if (!s || reduce) return;
      loopWhileVisible(s, async (alive) => {
        await sleep(8000);
        if (alive()) s.classList.toggle("grp");
      }, 0.5);
    })();

    /* ---------- Recording: a slow, believable playhead ---------- */
    (function player() {
      const t = $("#ptime");
      if (!t || reduce) return;
      let sec = 0;
      loopWhileVisible(t, async (alive) => {
        await sleep(1000);
        if (!alive()) return;
        sec = (sec + 23) % 3480;
        t.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} / 58:00`;
      }, 0.5);
    })();

    /* ---------- Six apps → one place: the scattered apps gather into one window ---------- */
    (function apps() {
      const a = $("#apps");
      if (!a) return;
      if (reduce) {
        a.classList.add("together");
        return;
      }
      loopWhileVisible(a, async (alive) => {
        a.classList.remove("together");
        await sleep(3000);
        if (!alive()) return;
        a.classList.add("together");
        await sleep(5600);
      }, 0.4);
    })();

    /* ---------- Footer: the logo builds itself when the footer scrolls into view ---------- */
    (function footLogo() {
      const v = $<HTMLVideoElement>("#foot-logo");
      if (!v) return;
      v.muted = true;
      if (reduce) {
        v.poster = "/home/kanvise-logo-reveal-end.jpg";
        v.removeAttribute("src");
        v.load();
        return;
      }
      // Plays once per page load. Scrolling away pauses it and coming back resumes it;
      // once it has finished it stays on the final logo until the page is reloaded.
      const io = observe((entries) => {
        entries.forEach((e) => {
          if (v.ended) return;
          if (e.isIntersecting) v.play()?.catch(() => undefined);
          else v.pause();
        });
      }, { threshold: 0.5 });
      io.observe(v);
      const done = () => io.disconnect();
      v.addEventListener("ended", done, { once: true });
      cleanups.push(() => v.removeEventListener("ended", done));
    })();

    /* ---------- Reveals: hidden only once this script is running, so the HTML stays readable without it ---------- */
    if (!reduce && "IntersectionObserver" in window) {
      root.dataset.motion = "on";
      cleanups.push(() => delete root.dataset.motion);
      const io = observe((entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          en.target.classList.add("is-in");
          io.unobserve(en.target);
        });
      }, { rootMargin: "0px 0px -10% 0px", threshold: 0.12 });
      $$("[data-reveal]").forEach((el) => io.observe(el));
    }

    /* ---------- Stories: the sticky window follows the step you are reading ---------- */
    (function stories() {
      const steps = $$(".step");
      const stage = $("#sticky-stage");
      if (!steps.length || !stage) return;
      const wide = window.matchMedia("(min-width: 1024px)");
      let current = -1;
      const play = (el: Element) => {
        el.classList.remove("play");
        void (el as HTMLElement).offsetWidth;
        el.classList.add("play");
      };
      const show = (i: number) => {
        if (i === current) return;
        current = i;
        steps.forEach((s, k) => s.classList.toggle("on", k === i));
        // the desktop window shows a copy of the step's own scene; screen readers get the step text
        stage.innerHTML = steps[i].querySelector(".step__scene")?.innerHTML ?? "";
        const w = stage.querySelector(".win");
        if (w && !reduce) play(w);
        else w?.classList.add("play");
      };
      const sio = observe((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting && wide.matches) show(Number((en.target as HTMLElement).dataset.step));
        });
      }, { rootMargin: "-45% 0px -45% 0px" });
      steps.forEach((s) => sio.observe(s));
      if (wide.matches) show(0);
      // on phones each step shows its own scene, which plays as it scrolls in
      const mio = observe((entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting || wide.matches) return;
          en.target.querySelector(".win")?.classList.add("play");
          mio.unobserve(en.target);
        });
      }, { threshold: 0.25 });
      steps.forEach((s) => {
        const scene = s.querySelector(".step__scene");
        if (scene) mio.observe(scene);
      });
      const onChange = () => {
        current = -1;
        if (wide.matches) show(0);
      };
      wide.addEventListener("change", onChange);
      cleanups.push(() => {
        wide.removeEventListener("change", onChange);
        stage.innerHTML = "";
      });
    })();

    return () => {
      disposed = true;
      cleanups.forEach((fn) => fn());
    };
  }, []);

  return null;
}

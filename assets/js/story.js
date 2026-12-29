// Page choreography: camera "shots" per section, text reveals, magnetic buttons, cursor, details.
(function () {
  gsap.registerPlugin(ScrollTrigger);
  var reduceCount = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // count the company figures up from zero the first time they scroll into view
  document.querySelectorAll("[data-count]").forEach(function (el) {
    var end = parseFloat(el.dataset.count), dec = +(el.dataset.dec || 0), suf = el.dataset.suffix || "";
    var fmt = function (v) { return v.toFixed(dec) + suf; };
    if (reduceCount) return;
    var o = { v: 0 }; el.textContent = fmt(0);
    ScrollTrigger.create({ trigger: el, start: "top 88%", once: true, onEnter: function () {
      gsap.to(o, { v: end, duration: 1.8 + Math.min(end, 300) / 400, ease: "power3.out", onUpdate: function () { el.textContent = fmt(dec ? o.v : Math.round(o.v)); }, onComplete: function () { el.textContent = fmt(end); } });
    } });
  });
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(pointer: fine)").matches;

  // ---- camera and jet shots, one per section ----
  var BASE = { cx: -5.5, cy: 1.8, cz: 11, tx: -3.2, ty: 0.4, tz: 0, fov: 36, jx: 0, jy: 0, jz: 0, roll: -0.15, pitch: 0, yaw: 0, boost: 0.25 };
  function shot(o) { var r = {}; for (var k in BASE) r[k] = BASE[k]; for (var j in o) r[j] = o[j]; return r; }
  var TAU = Math.PI * 2;
  var SHOTS = [
    /* hero       */ shot({}),
    /* about      */ shot({ cx: -13, cy: 1.2, cz: -2, tx: 0, ty: 0.4, tz: -4.5, roll: 0.25, boost: 0.2 }),
    /* experience */ shot({ cx: 6, cy: 2.5, cz: -8, tx: -5.5, ty: 0.3, tz: 1, roll: -0.35, yaw: -0.15, boost: 0.35 }),
    /* company    */ shot({ cx: 0, cy: 9, cz: -9, tx: 0, ty: -4.5, tz: 3, roll: 0.5, yaw: -0.2, boost: 0.6, fov: 40 }),
    /* skills     */ shot({ cx: 0, cy: -3.2, cz: 10, tx: 0, ty: 1.4, tz: 0, roll: 0, fov: 40, boost: 0.25 }),
    /* project 1  */ shot({ cx: -3, cy: 6, cz: -11, tx: -2.8, ty: 0.5, tz: 2, roll: TAU, boost: 0.6 }),
    /* project 2  */ shot({ cx: -2.5, cy: 3, cz: 13, tx: -2.8, ty: 0.3, tz: 0, roll: TAU - 0.35, pitch: -0.05, boost: 0.3 }),
    /* project 3  */ shot({ cx: -4, cy: -2, cz: -11, tx: -2.8, ty: 0.6, tz: 2, roll: TAU + 0.3, boost: 0.5 }),
    /* workshop   */ shot({ cx: 0, cy: 10, cz: -7, tx: 0, ty: 0, tz: -2.5, roll: TAU + 0.9, yaw: 0.25, boost: 0.7, fov: 40 }),
    /* contact    */ shot({ cx: 0.5, cy: 0.8, cz: -9, tx: 4.6, ty: 0.6, tz: 6, jz: 3, pitch: -0.15, roll: TAU, boost: 1 })
  ];
  var STATE = window.STATE = shot({});

  var secs = Array.prototype.slice.call(document.querySelectorAll("[data-sec]"));
  var links = Array.prototype.slice.call(document.querySelectorAll(".top nav a"));
  var NAV = ["", "about", "experience", "company", "skills", "work", "work", "work", "workshop", "contact"];

  // ---- split display headings into masked lines ----
  document.querySelectorAll("[data-lines]").forEach(function (el) {
    el.setAttribute("aria-label", el.textContent.replace(/\s+/g, " ").trim());
    el.innerHTML = el.innerHTML.split(/<br\s*\/?>/i).map(function (line) {
      return '<span class="ln" aria-hidden="true"><span>' + line.trim() + "</span></span>";
    }).join("");
  });

  function setActive(i) {
    links.forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + NAV[i]); });
  }

  function buildScroll() {
    secs.forEach(function (sec, i) {
      var lines = sec.querySelectorAll("[data-lines] .ln > span");
      var bits = sec.querySelectorAll("[data-reveal]");
      var tl = gsap.timeline({ paused: true })
        .fromTo(lines, { yPercent: 128 }, { yPercent: 0, duration: 1.1, ease: "expo.out", stagger: 0.08 }, 0)
        .fromTo(bits, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: "power3.out", stagger: 0.07 }, 0.15);
      ScrollTrigger.create({
        trigger: sec, start: "top 62%", end: "bottom 38%",
        onEnter: function () { tl.play(); setActive(i); },
        onEnterBack: function () { tl.play(); setActive(i); },
        onLeaveBack: function () { if (i > 0) tl.reverse(); }
      });
      if (i === 0) tl.play();
      if (i > 0) {
        gsap.timeline({ scrollTrigger: { trigger: sec, start: "top bottom", end: "top top", scrub: reduce ? true : 1.2 } })
          .fromTo(STATE, SHOTS[i - 1], Object.assign({}, SHOTS[i], { ease: "power1.inOut", immediateRender: false, duration: 1 }));
      }
    });
    var bar = document.getElementById("progress");
    ScrollTrigger.create({ start: 0, end: "max", onUpdate: function (self) { bar.style.transform = "scaleX(" + self.progress + ")"; } });
  }

  // ---- project details open in place ----
  document.querySelectorAll(".toggle").forEach(function (b) {
    b.addEventListener("click", function () {
      var more = document.getElementById(b.getAttribute("aria-controls"));
      var open = !more.classList.contains("open");
      more.classList.toggle("open", open);
      b.setAttribute("aria-expanded", String(open));
      b.querySelector("span").textContent = open ? "Close" : "Details";
      setTimeout(function () { ScrollTrigger.refresh(); }, 650);
    });
  });

  // ---- instrument readout ----
  var readout = document.getElementById("readout");
  (function tick() {
    var h = window.HUD;
    if (h) readout.textContent = "Mach " + h.spd.toFixed(2) + " · " + Math.round(h.alt).toLocaleString("en-US") + " ft · heading " + String(Math.round(h.hdg)).padStart(3, "0");
    setTimeout(tick, 120);
  })();

  // ---- the page is lit by the sun of the 3D scene ----
  // every plate, tile and button learns where the sun stands seen from itself; only what is on screen is updated
  var plates = document.querySelectorAll(".btn, .logo, .net-row li, .display .ln > span"), lit = new Set();
  if ("IntersectionObserver" in window) {
    var eye = new IntersectionObserver(function (es) { es.forEach(function (e) { lit[e.isIntersecting ? "add" : "delete"](e.target); }); }, { rootMargin: "80px" });
    plates.forEach(function (el) { eye.observe(el); });
    var lightNow = function () {
      var l = window.LIGHT;
      if (l && !document.hidden) {
        var X = l.x * innerWidth, Y = l.y * innerHeight, all = [];
        lit.forEach(function (el) { all.push([el, el.getBoundingClientRect()]); });
        all.forEach(function (a) {
          var r = a[1], x = X - r.left, y = Y - r.top, dx = r.width / 2 - x, dy = r.height / 2 - y, d = Math.hypot(dx, dy) || 1, st = a[0].style;
          st.setProperty("--lx", x.toFixed(0) + "px"); st.setProperty("--ly", y.toFixed(0) + "px");
          st.setProperty("--sx", (dx / d).toFixed(2)); st.setProperty("--sy", (dy / d).toFixed(2));
        });
        document.documentElement.style.setProperty("--warm", l.warm.toFixed(2));
      }
      setTimeout(function () { requestAnimationFrame(lightNow); }, 90);
    };
    lightNow();
  }
  // tiles lean towards the pointer, like plates on a hinge
  if (fine && !reduce) document.querySelectorAll(".net-row li, .logo").forEach(function (el) {
    el.addEventListener("pointermove", function (e) { var r = el.getBoundingClientRect(); el.style.setProperty("--rx", ((0.5 - (e.clientY - r.top) / r.height) * 16).toFixed(1) + "deg"); el.style.setProperty("--ry", (((e.clientX - r.left) / r.width - 0.5) * 16).toFixed(1) + "deg"); });
    el.addEventListener("pointerleave", function () { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
  });

  // ---- magnetic elements and cursor (mouse and trackpad only) ----
  if (fine && !reduce) {
    document.body.classList.add("has-cursor");
    var cur = document.querySelector(".cursor"), dot = cur.querySelector(".dot"), ring = cur.querySelector(".ring");
    var mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my;
    addEventListener("pointermove", function (e) { mx = e.clientX; my = e.clientY; cur.classList.add("live"); });
    document.addEventListener("pointerleave", function () { cur.classList.remove("live"); });
    (function follow() {
      rx += (mx - rx) * 0.18; ry += (my - ry) * 0.18;
      dot.style.transform = "translate(" + mx + "px," + my + "px)";
      ring.style.transform = "translate(" + rx + "px," + ry + "px)";
      requestAnimationFrame(follow);
    })();
    document.querySelectorAll("[data-magnetic]").forEach(function (el) {
      var inner = el.querySelector("span") || el.querySelector("svg");
      var strength = el.classList.contains("btn") ? 0.35 : 0.25;
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        gsap.to(el, { x: dx * strength, y: dy * strength, duration: 0.5, ease: "power3.out" });
        if (inner) gsap.to(inner, { x: dx * strength * 0.5, y: dy * strength * 0.5, duration: 0.5, ease: "power3.out" });
      });
      el.addEventListener("pointerenter", function () { cur.classList.add("hover"); });
      el.addEventListener("pointerleave", function () {
        cur.classList.remove("hover");
        gsap.to(el, { x: 0, y: 0, duration: 0.9, ease: "elastic.out(1, 0.35)" });
        if (inner) gsap.to(inner, { x: 0, y: 0, duration: 0.9, ease: "elastic.out(1, 0.35)" });
      });
    });
  }

  // ---- boot, then the jet dives in ----
  var fill = document.getElementById("boot-fill"), log = document.getElementById("boot-log");
  var steps = ["Pre-flight checks", "Engines spooling", "Systems nominal", "Cleared for takeoff"];
  function start() {
    if (start.done) return; start.done = true;
    Object.assign(STATE, SHOTS[0], { jy: 12, jz: 26, jx: -6, pitch: 0.7, roll: -TAU - 1.2, boost: 1, fov: 30 });
    gsap.timeline({ onComplete: function () { document.body.classList.remove("booting"); buildScroll(); ScrollTrigger.refresh(); } })
      .to(fill, { width: "100%", duration: reduce ? 0.1 : 1.2, ease: "power2.inOut", onUpdate: function () {
        log.textContent = steps[Math.min(steps.length - 1, Math.floor(this.progress() * steps.length))];
      } })
      .to("#boot", { opacity: 0, duration: 0.7, onComplete: function () { document.getElementById("boot").style.display = "none"; } })
      .to(STATE, { jy: 0, jz: 0, jx: 0, duration: reduce ? 0.01 : 2.6, ease: "power3.out" }, "<-0.2")
      .to(STATE, { pitch: 0, roll: SHOTS[0].roll, duration: reduce ? 0.01 : 2.8, ease: "power2.out" }, "<")
      .to(STATE, { fov: SHOTS[0].fov, boost: SHOTS[0].boost, duration: 2.2, ease: "power2.inOut" }, "<0.6");
  }
  if (window.ROBOT_READY) start(); else window.addEventListener("robot-ready", start);
  setTimeout(start, 5000);
})();

// Shared, framework-independent decoration for the workspace and Django docs.
let sceneId = 0;

function randomSequence() {
  let seed = 160640020;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function moon(id) {
  const random = randomSequence();
  // Craters: a few large basins, more medium ones and many small pits. Each is
  // foreshortened toward the limb; light comes from the upper right (the drawing
  // is mirrored, so on screen it is the upper left), so the
  // inner wall facing it is in shadow and the opposite wall and outer crest are lit.
  const craters = Array.from({ length: 34 }, (_, index) => {
    const size =
      index < 4
        ? 7 + random() * 5
        : index < 14
          ? 3 + random() * 2.4
          : 1 + random() * 1.6;
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * (78 - size);
    const x = 100 + Math.cos(angle) * distance;
    const y = 100 + Math.sin(angle) * distance;
    const fore = Math.max(0.35, Math.sqrt(1 - (distance / 80) ** 2));
    const turn = (angle * 180) / Math.PI;
    const rim = Math.max(0.35, size * 0.14).toFixed(2);
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)}) scale(${fore.toFixed(3)} 1) rotate(${(-turn).toFixed(1)})">
      <circle r="${size.toFixed(2)}" fill="#3a3e41" opacity=".16"/>
      <circle r="${size.toFixed(2)}" fill="url(#${id}-crater)"/>
      <circle r="${size.toFixed(2)}" fill="none" stroke="#f6f6f1" stroke-opacity=".26" stroke-width="${rim}" pathLength="100" stroke-dasharray="42 58" stroke-dashoffset="-66"/>
    </g>`;
  }).join("");
  return `<div class="iz2-moon-wrap"><svg class="iz2-moon" viewBox="0 0 200 200" focusable="false">
    <defs>
      <radialGradient id="${id}-light" cx="70%" cy="30%" r="85%">
        <stop stop-color="#ecece7"/><stop offset=".42" stop-color="#bcbeba"/><stop offset=".78" stop-color="#7f8383"/><stop offset="1" stop-color="#4c5053"/>
      </radialGradient>
      <radialGradient id="${id}-halo" r="50%">
        <stop offset=".78" stop-color="#e4e7ea" stop-opacity="0"/><stop offset=".8" stop-color="#e4e7ea" stop-opacity=".09"/>
        <stop offset=".86" stop-color="#e4e7ea" stop-opacity=".025"/><stop offset="1" stop-color="#e4e7ea" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${id}-limb" r="50%">
        <stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/>
      </radialGradient>
      <linearGradient id="${id}-crater" x1="1" y1="0" x2="0" y2="1">
        <stop stop-color="#1d2124" stop-opacity=".5"/><stop offset=".55" stop-color="#5b6062" stop-opacity=".06"/><stop offset="1" stop-color="#f1f1ec" stop-opacity=".22"/>
      </linearGradient>
      <clipPath id="${id}-disc"><circle cx="100" cy="100" r="80"/></clipPath>
      <filter id="${id}-relief" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".032" numOctaves="5" seed="11"/>
        <feDiffuseLighting surfaceScale="2.4" lighting-color="#ffffff"><feDistantLight azimuth="-45" elevation="46"/></feDiffuseLighting>
        <feColorMatrix type="saturate" values="0"/>
      </filter>
      <filter id="${id}-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="5"/><feColorMatrix type="saturate" values="0"/></filter>
      <filter id="${id}-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>
      <filter id="${id}-terminator" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="12"/></filter>
      <filter id="${id}-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2"/></filter>
    </defs>
    <g transform="translate(200 0) scale(-1 1)"><!-- mirrored: lit from the upper left -->
    <circle class="iz2-moon__halo" cx="100" cy="100" r="100" fill="url(#${id}-halo)"/>
    <g clip-path="url(#${id}-disc)">
      <circle cx="100" cy="100" r="80" fill="url(#${id}-light)"/>
      <rect x="20" y="20" width="160" height="160" filter="url(#${id}-relief)" opacity=".6" style="mix-blend-mode:overlay"/>
      <g fill="#40464a" opacity=".5" filter="url(#${id}-soft)">
        <path d="M66 48c9-14 32-13 39-2s-3 20-12 22-8 17-23 13-17-22-4-33Z"/>
        <path d="M112 56c11-11 29-4 33 8s-8 17-9 26-16 18-25 8 4-19-3-26Z"/>
        <path d="M78 96c17-10 32-4 35 9s-10 16-7 26-15 21-27 10-19-35-1-45Z"/>
        <path d="M44 92c10-6 20 0 22 11s-6 20-16 16-17-19-6-27Z"/>
        <path d="M120 120c8-5 18 0 19 9s-7 14-14 11-12-14-5-20Z"/>
      </g>
      ${craters}
      <rect x="20" y="20" width="160" height="160" filter="url(#${id}-grain)" opacity=".1" style="mix-blend-mode:overlay"/>
      <circle cx="100" cy="100" r="80" fill="url(#${id}-limb)"/>
      <circle class="iz2-moon__shade" cx="-7" cy="197" r="110" fill="#0c0c0d" opacity=".84" filter="url(#${id}-terminator)"/>
    </g>
    <path d="M142 33a80 80 0 0 1 30 108" fill="none" stroke="#f4f5f3" stroke-opacity=".55" stroke-width="1.2" filter="url(#${id}-glow)"/>
    </g>
  </svg></div>`;
}

export function mountCosmicScene(host, { stars = false } = {}) {
  const scene = document.createElement("div");
  scene.className = "iz2-cosmos";
  scene.dataset.active = "false";
  scene.setAttribute("aria-hidden", "true");
  scene.innerHTML = moon(`iz2-cosmos-${++sceneId}`);
  const random = randomSequence();
  const field = document.createElement("div");
  field.className = "iz2-cosmos__stars";
  // API uses this lightweight field; React retains its existing WebGL stars.
  for (let index = 0; index < (stars ? 150 : 18); index++) {
    const star = document.createElement("i");
    star.className = `iz2-cosmos__star${index % 13 === 0 ? " iz2-cosmos__star--bright" : ""}`;
    const size = index % 13 === 0 ? 2.4 : 0.7 + random() * 1.3;
    star.style.cssText = `left:${random() * 100}%;top:${random() * 100}%;width:${size}px;height:${size}px;--star-alpha:${0.25 + random() * 0.5};--star-period:${6 + random() * 9}s;--star-delay:${-random() * 20}s`;
    field.append(star);
  }
  scene.append(field);
  const constellations = document.createElement("div");
  constellations.className = "iz2-cosmos__constellations";
  constellations.innerHTML = `<svg viewBox="0 0 180 120" class="iz2-constellation iz2-constellation--one"><path d="m8 88 43-48 48 21 23-46 46 40M51 40l13 65 35-44"/><g><circle cx="8" cy="88" r="1.6"/><circle cx="51" cy="40" r="2"/><circle cx="99" cy="61" r="1.5"/><circle cx="122" cy="15" r="1.8"/><circle cx="168" cy="55" r="1.4"/><circle cx="64" cy="105" r="1.3"/></g></svg>
    <svg viewBox="0 0 180 120" class="iz2-constellation iz2-constellation--two"><path d="m15 44 53-23 22 57 61 21M90 78l47-53"/><g><circle cx="15" cy="44" r="1.3"/><circle cx="68" cy="21" r="1.7"/><circle cx="90" cy="78" r="2"/><circle cx="151" cy="99" r="1.4"/><circle cx="137" cy="25" r="1.3"/></g></svg>`;
  scene.append(constellations);
  // Soft graphite nebula behind, film grain and a vignette toward the edges.
  scene.insertAdjacentHTML(
    "afterbegin",
    '<div class="iz2-cosmos__nebula"><i></i><i></i><i></i></div>',
  );
  scene.insertAdjacentHTML(
    "beforeend",
    '<div class="iz2-cosmos__grain"></div><div class="iz2-cosmos__vignette"></div>',
  );
  host.append(scene);
  let active = false;
  let destroyed = false;
  // Parallax: layers ease toward the pointer and page scroll while motion is on;
  // with motion off the moon simply scrolls away with the page.
  const target = { x: 0, y: 0 };
  const current = { x: 0, y: 0, scroll: window.scrollY || 0 };
  let parallaxFrame = null;
  const applyParallax = () => {
    scene.style.setProperty("--cosmos-x", current.x.toFixed(4));
    scene.style.setProperty("--cosmos-y", current.y.toFixed(4));
    scene.style.setProperty("--cosmos-scroll", current.scroll.toFixed(1));
  };
  const stepParallax = () => {
    parallaxFrame = null;
    if (destroyed) return;
    const scroll = window.scrollY || 0;
    if (!active) {
      current.x = 0;
      current.y = 0;
      current.scroll = scroll;
      applyParallax();
      return;
    }
    current.x += (target.x - current.x) * 0.08;
    current.y += (target.y - current.y) * 0.08;
    current.scroll += (scroll - current.scroll) * 0.16;
    applyParallax();
    if (
      Math.abs(target.x - current.x) +
        Math.abs(target.y - current.y) +
        Math.abs(scroll - current.scroll) / 400 >
      0.001
    )
      requestParallax();
  };
  const requestParallax = () => {
    if (parallaxFrame === null && typeof requestAnimationFrame === "function")
      parallaxFrame = requestAnimationFrame(stepParallax);
  };
  const onPointer = (event) => {
    if (!active || event.pointerType === "touch") return;
    target.x = (event.clientX / Math.max(innerWidth, 1)) * 2 - 1;
    target.y = (event.clientY / Math.max(innerHeight, 1)) * 2 - 1;
    requestParallax();
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  const onScroll = () => (active ? requestParallax() : stepParallax());
  window.addEventListener("scroll", onScroll, { passive: true });
  applyParallax();
  const events = new Set();
  const mobile = () => window.matchMedia("(max-width: 767px)").matches;
  const schedules = [
    {
      type: "meteor",
      remaining: 11000 + Math.random() * 6000,
      timer: null,
      started: 0,
    },
    {
      type: "asteroid",
      remaining: 29000 + Math.random() * 14000,
      timer: null,
      started: 0,
    },
  ];

  function openPath(dx, dy) {
    const styles = new Map();
    const clear = (x, y) => {
      if (x < 8 || y < 8 || x > innerWidth - 8 || y > innerHeight - 8)
        return false;
      let element = document.elementFromPoint?.(x, y);
      if (
        element?.closest(
          "a, button, input, select, textarea, h1, h2, h3, p, label",
        )
      )
        return false;
      while (element && element !== document.body) {
        if (!styles.has(element))
          styles.set(element, getComputedStyle(element));
        const style = styles.get(element);
        const channels = style.backgroundColor.match(/[\d.]+/g) ?? [];
        const alpha =
          channels.length === 4
            ? Number(channels[3])
            : channels.length === 3
              ? 1
              : 0;
        if (alpha > 0.6 || style.backgroundImage !== "none") return false;
        element = element.parentElement;
      }
      return true;
    };
    // Check only when an event starts, not every frame. Prefer the upper sky;
    // if content fills it, use another open area or skip this occurrence.
    for (let attempt = 0; attempt < 48; attempt++) {
      const x = innerWidth * (0.25 + Math.random() * 0.68);
      const y =
        innerHeight * (0.09 + Math.random() * (attempt < 28 ? 0.16 : 0.77));
      if ([0, 0.25, 0.5, 0.75, 1].every((t) => clear(x + dx * t, y + dy * t)))
        return { x, y };
    }
    return null;
  }

  function launch(type) {
    if (!scene.animate) return;
    const meteor = type === "meteor";
    const item = document.createElement("i");
    item.className = `iz2-cosmos__${type}`;
    const fromRight = Math.random() > 0.5;
    const dx =
      (meteor ? -1 : fromRight ? -1 : 1) *
      (mobile() ? 120 : meteor ? 260 + Math.random() * 140 : 160);
    const dy = meteor
      ? (mobile() ? 30 : 55) + Math.random() * 45
      : -15 + Math.random() * 30;
    const path = openPath(dx, dy);
    if (!path) return;
    item.style.top = `${path.y}px`;
    item.style.left = `${path.x}px`;
    const angle = meteor ? (Math.atan2(-dy, -dx) * 180) / Math.PI : -20;
    scene.append(item);
    const transform = (fraction, rotation) =>
      `translate(${dx * fraction}px, ${dy * fraction}px) rotate(${rotation}deg)`;
    const animation = item.animate(
      [
        { transform: transform(0, angle), opacity: 0 },
        {
          transform: transform(0.15, angle),
          opacity: meteor ? 0.65 : 0.48,
          offset: 0.15,
        },
        {
          transform: transform(0.72, meteor ? angle : 50),
          opacity: meteor ? 0.45 : 0.48,
          offset: 0.72,
        },
        { transform: transform(1, meteor ? angle : 85), opacity: 0 },
      ],
      {
        duration: meteor
          ? 1800 + Math.random() * 900
          : 22000 + Math.random() * 8000,
        easing: "linear",
      },
    );
    const event = { item, animation };
    events.add(event);
    animation.onfinish = () => {
      events.delete(event);
      item.remove();
    };
  }
  function schedule(job) {
    job.started = performance.now();
    job.timer = window.setTimeout(() => {
      job.timer = null;
      if (!active || destroyed) return;
      launch(job.type);
      job.remaining =
        job.type === "meteor"
          ? 10000 + Math.random() * 10000
          : (mobile() ? 65000 : 42000) + Math.random() * 20000;
      schedule(job);
    }, job.remaining);
  }
  return {
    setActive(value) {
      if (destroyed || active === value) return;
      active = value;
      scene.dataset.active = String(active);
      // Without motion the layers settle at once; with motion, frames are
      // requested only by pointer or scroll movement.
      if (!active) {
        if (parallaxFrame !== null) cancelAnimationFrame(parallaxFrame);
        parallaxFrame = null;
        stepParallax();
      }
      for (const event of events)
        active ? event.animation.play() : event.animation.pause();
      for (const job of schedules) {
        if (active) schedule(job);
        else if (job.timer !== null) {
          clearTimeout(job.timer);
          job.timer = null;
          job.remaining = Math.max(
            0,
            job.remaining - (performance.now() - job.started),
          );
        }
      }
    },
    destroy() {
      destroyed = true;
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("scroll", onScroll);
      if (parallaxFrame !== null) cancelAnimationFrame(parallaxFrame);
      for (const job of schedules) clearTimeout(job.timer);
      for (const event of events) {
        event.animation.cancel();
        event.item.remove();
      }
      events.clear();
      scene.remove();
    },
  };
}

// A quiet star field for the standalone API docs (the React app draws its own
// WebGL stars). Stars are static dots; with motion on, a few twinkle in CSS.
// No moon, constellations, meteors, grain or parallax: nothing competes with text.

function randomSequence(seed = 20250915) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function mountCosmicScene(host, { stars = false } = {}) {
  const scene = document.createElement("div");
  scene.className = "iz2-cosmos";
  scene.dataset.active = "false";
  scene.setAttribute("aria-hidden", "true");
  const random = randomSequence();
  const field = document.createElement("div");
  field.className = "iz2-cosmos__stars";
  for (let index = 0; index < (stars ? 120 : 18); index++) {
    const star = document.createElement("i");
    const bright = index % 13 === 0;
    star.className = `iz2-cosmos__star${bright ? " iz2-cosmos__star--bright" : ""}`;
    const size = bright ? 2.2 : 0.7 + random() * 1.2;
    star.style.cssText = `left:${random() * 100}%;top:${random() * 100}%;width:${size}px;height:${size}px;--star-alpha:${0.2 + random() * 0.45};--star-period:${6 + random() * 9}s;--star-delay:${-random() * 20}s`;
    field.append(star);
  }
  scene.append(field);
  host.append(scene);
  let destroyed = false;
  return {
    setActive(value) {
      if (destroyed) return;
      scene.dataset.active = String(Boolean(value));
    },
    destroy() {
      destroyed = true;
      scene.remove();
    },
  };
}

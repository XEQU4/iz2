/*
 * IZ2 presentation around the bundled Swagger UI. It never sends API requests
 * and never changes the OpenAPI schema: it reads the loaded spec through
 * Swagger's selectors, adds labels, counts and the schema's summaries next to
 * Swagger's own elements, drives Swagger's own resource filter and animates
 * opening and closing when decorative motion is on.
 */
(() => {
  "use strict";
  const root = document.getElementById("swagger-ui");
  const toc = document.getElementById("api-docs-toc");
  const status = document.querySelector(".api-docs-status");
  if (!root || !toc || !status) return;

  /* One display name per schema tag, used in the sidebar and the headings. */
  const sections = {
    account: ["Account", "Your profile, password and saved graph views."],
    clusters: [
      "Relationship groups",
      "Saved groups with their graphs, analyses and explanations.",
    ],
    Jobs: [
      "Background jobs",
      "Staff recalculation and explanation jobs, and their saved status.",
    ],
    Companies: ["Companies", "Saved company records."],
    Contracts: ["Contracts", "Saved procurement contracts."],
    People: ["People & roles", "People with their director and owner roles."],
    overview: ["Overview", "Saved totals for the workspace overview."],
    session: ["Session", "Sign-in state, CSRF bootstrap, login and sign-up."],
    snapshots: ["Snapshots", "Immutable graph snapshots and their evidence."],
  };

  const labelFor = (tag) => sections[tag]?.[0] ?? tag;
  const swagger = () => (typeof ui === "undefined" ? null : ui);

  /*
   * Endpoint counts per tag, read once from the loaded schema JSON (not from
   * the rendered or filtered DOM), so every sidebar item always has its count.
   */
  const METHODS = ["get", "put", "post", "delete", "options", "head", "patch"];
  let countCache = null;
  const counts = () => {
    if (countCache) return countCache;
    const result = new Map();
    try {
      const paths = swagger()?.specSelectors.specJson().get("paths");
      paths?.forEach((operations) => {
        operations?.forEach((operation, method) => {
          if (!METHODS.includes(method)) return;
          const tags = operation?.get?.("tags");
          (tags?.size ? tags.toArray() : ["default"]).forEach((tag) => {
            result.set(String(tag), (result.get(String(tag)) ?? 0) + 1);
          });
        });
      });
    } catch {}
    if (result.size) countCache = result;
    return result;
  };
  const schemaCount = () => {
    try {
      return (
        swagger()?.specSelectors.specJson().getIn(["components", "schemas"])
          ?.size ?? 0
      );
    } catch {
      return 0;
    }
  };

  const plural = (count) => (count === 1 ? "endpoint" : "endpoints");

  const firstSentence = (text) => {
    const clean = String(text || "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return "";
    const match = clean.match(/^.+?[.!?](?=\s|$)/);
    return (match ? match[0] : clean).replace(/\.$/, "");
  };

  /* The schema's summary; without one, the first sentence of its description. */
  const describe = (path, method) => {
    try {
      const operation = swagger()
        ?.specSelectors.specJson()
        .getIn(["paths", path, method]);
      const summary = String(operation?.get("summary") ?? "").trim();
      return summary || firstSentence(operation?.get("description"));
    } catch {
      return "";
    }
  };

  /* ---------------------------------------------------------------- motion */
  const MOTION_KEY = "iz2.motion-enabled.v1";
  const motionButton = document.querySelector(".api-docs-motion");
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let motionAllowed = true;
  try {
    motionAllowed = localStorage.getItem(MOTION_KEY) !== "false";
  } catch {}
  const applyMotion = () => {
    const enabled = motionAllowed && !motionQuery.matches;
    document.documentElement.dataset.apiMotion = enabled ? "on" : "off";
    if (!motionButton) return;
    motionButton.classList.toggle("is-on", enabled);
    motionButton.setAttribute("aria-pressed", String(enabled));
    motionButton.setAttribute(
      "aria-label",
      enabled ? "Pause decorative animations" : "Enable decorative animations",
    );
    motionButton.disabled = motionQuery.matches;
    motionButton.title = motionQuery.matches
      ? "Reduced motion follows your device settings"
      : enabled
        ? "Pause animations"
        : "Enable animations";
  };
  motionButton?.addEventListener("click", () => {
    motionAllowed = !motionAllowed;
    try {
      localStorage.setItem(MOTION_KEY, String(motionAllowed));
    } catch {}
    applyMotion();
  });
  motionQuery.addEventListener("change", applyMotion);
  window.addEventListener("storage", (event) => {
    if (event.key === MOTION_KEY) {
      motionAllowed = event.newValue !== "false";
      applyMotion();
    }
  });
  applyMotion();

  /* ---------------------------------------------------------------- search */
  const search = document.querySelector(".api-docs-search");
  const searchInput = document.getElementById("api-docs-filter");
  const announce = document.getElementById("api-docs-announce");
  const say = (message) => {
    if (!announce) return;
    announce.textContent = "";
    requestAnimationFrame(() => {
      announce.textContent = message;
    });
  };

  const initializeSwagger = () => {
    const instance = swagger();
    if (!instance?.fn) return;
    // Swagger's resource-filter hook, without replacing its bootstrap.
    // https://github.com/swagger-api/swagger-ui/blob/main/docs/customization/plug-points.md#fnopsfilter
    instance.fn.opsFilter = (taggedOps, phrase) => {
      const query = String(phrase).trim().toLowerCase();
      return taggedOps.filter((operations, tag) =>
        [String(tag), labelFor(tag)].some((label) =>
          label.toLowerCase().includes(query),
        ),
      );
    };
    // The page's own search field drives Swagger's filter state; Swagger's
    // input stays as the fallback when its layout actions are missing.
    if (search && searchInput && instance.layoutActions?.updateFilter) {
      search.hidden = false;
      document.body.dataset.search = "page";
      searchInput.addEventListener("input", () => {
        instance.layoutActions.updateFilter(searchInput.value);
      });
      searchInput.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && searchInput.value) {
          searchInput.value = "";
          instance.layoutActions.updateFilter("");
        }
      });
      document.addEventListener("keydown", (event) => {
        const target = event.target;
        if (
          event.key !== "/" ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          (target instanceof HTMLElement &&
            (target.isContentEditable ||
              /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))
        )
          return;
        event.preventDefault();
        searchInput.focus();
      });
    }
    scheduleRefresh();
  };

  /* ------------------------------------------------------- decoration ---- */
  const span = (className, text) => {
    const element = document.createElement("span");
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  /* A section heading: display name, one-line description, endpoint count. */
  const decorateHeading = (heading, total) => {
    const tag = heading.dataset.tag;
    const anchor = heading.querySelector(":scope > a.nostyle");
    if (!tag || !anchor) return;
    let head = anchor.querySelector(":scope > .api-docs-tag-head");
    if (!head) {
      head = span("api-docs-tag-head");
      head.append(
        span("api-docs-tag-name", labelFor(tag)),
        span("api-docs-tag-text", sections[tag]?.[1] ?? ""),
      );
      anchor.append(head);
      heading.dataset.decorated = "true";
    }
    let count = heading.querySelector(":scope > .api-docs-tag-count");
    if (total !== undefined) {
      if (!count) {
        count = span("api-docs-tag-count");
        const button = heading.querySelector(":scope > button");
        heading.insertBefore(count, button);
      }
      count.textContent = `${total} ${plural(total)}`;
    }
  };

  /* An endpoint row: highlighted path parameters and a short summary. */
  const decorateOperation = (block) => {
    const summary = block.querySelector(":scope > .opblock-summary");
    const pathHost = summary?.querySelector(".opblock-summary-path[data-path]");
    const wrapper = summary?.querySelector(
      ".opblock-summary-path-description-wrapper",
    );
    if (!summary || !pathHost || !wrapper) return;
    const anchor = pathHost.querySelector("a.nostyle");
    if (anchor && !anchor.querySelector(".api-docs-path")) {
      const path = pathHost.dataset.path;
      const display = span("api-docs-path");
      for (const part of path.split(/(\{[^}]+\})/)) {
        if (!part) continue;
        if (part.startsWith("{")) {
          display.append(span("api-docs-path-param", part));
        } else {
          // Break opportunities after each slash, as Swagger's own <wbr>s.
          part.split("/").forEach((piece, index) => {
            if (index > 0) {
              display.append("/");
              display.append(document.createElement("wbr"));
            }
            if (piece) display.append(piece);
          });
        }
      }
      anchor.append(display);
      pathHost.dataset.decorated = "true";
    }
    if (!wrapper.querySelector(":scope > .api-docs-op-summary")) {
      const method = [...block.classList]
        .find((name) => name.startsWith("opblock-") && name !== "opblock")
        ?.slice("opblock-".length);
      const text = describe(pathHost.dataset.path, method);
      if (text) wrapper.append(span("api-docs-op-summary", text));
    }
  };

  /* Swagger's copy button copies the path; confirm it visibly and aloud. */
  root.addEventListener("click", (event) => {
    const button = event.target.closest?.(
      ".opblock-summary .copy-to-clipboard button",
    );
    if (!button) return;
    const host = button.closest(".copy-to-clipboard");
    host.dataset.copied = "true";
    clearTimeout(Number(host.dataset.copyTimer || 0));
    host.dataset.copyTimer = String(
      setTimeout(() => {
        host.dataset.copied = "leaving";
        host.dataset.copyTimer = String(
          setTimeout(() => {
            delete host.dataset.copied;
          }, 200),
        );
      }, 1400),
    );
    say("Path copied");
  });

  /* --------------------------------------------------------------- schemas */
  const decorateModels = () => {
    const control = root.querySelector("section.models .models-control");
    if (!control || control.querySelector(".api-docs-tag-head")) return;
    const total = schemaCount();
    if (!total) return;
    const head = span("api-docs-tag-head");
    head.append(
      span("api-docs-tag-name", "Schemas"),
      span("api-docs-tag-text", "Request and response shapes used above."),
    );
    const count = span(
      "api-docs-tag-count",
      `${total} ${total === 1 ? "schema" : "schemas"}`,
    );
    const icon = control.querySelector(":scope > svg");
    control.insertBefore(head, icon);
    control.insertBefore(count, icon);
    control.dataset.decorated = "true";
  };

  /* ---------------------------------------------------------------- motion */
  const motionOn = () => document.documentElement.dataset.apiMotion === "on";
  /* Page position from layout (offsets), unaffected by reveal transforms. */
  const pageTop = (element) => {
    let top = 0;
    for (let node = element; node; node = node.offsetParent)
      top += node.offsetTop;
    return top;
  };
  // A sidebar jump waits for its section to finish opening, then settles.
  let pendingJump = null;
  const jumpTo = (target, behavior) => {
    jumpUntil = performance.now() + 1200;
    window.scrollTo({ top: pageTop(target) - headerOffset(), behavior });
  };
  const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
  const EASE_IN_OUT = "cubic-bezier(0.4, 0, 0.2, 1)";

  /* Hero heading: the workspace's letter reveal and glyph frame on hover. */
  const title = document.querySelector(".api-docs-title");
  if (title && !title.dataset.glyphs) {
    const text = title.textContent.replace(/\s+/g, " ").trim();
    const segments = [...title.childNodes].map((node) => ({
      text: node.textContent.replace(/\s+/g, " "),
      accent: node.nodeType === 1 && node.classList.contains("api-docs-accent"),
    }));
    const glyphs = document.createElement("span");
    glyphs.className = "api-docs-glyphs";
    glyphs.setAttribute("aria-hidden", "true");
    let index = 0;
    let word = null;
    segments.forEach(({ text: chunk, accent }, segment) => {
      const characters = Array.from(segment === 0 ? chunk.trimStart() : chunk);
      characters.forEach((character) => {
        if (/\s/.test(character)) {
          word = null;
          glyphs.append(" ");
          return;
        }
        if (!word) {
          word = span("api-docs-word");
          glyphs.append(word);
        }
        const glyph = span(
          "api-docs-glyph" + (accent ? " api-docs-glyph--accent" : ""),
          character,
        );
        glyph.style.setProperty(
          "--glyph-delay",
          `${Math.min(index++ * 23, 1150)}ms`,
        );
        word.append(glyph);
      });
    });
    title.setAttribute("aria-label", text);
    title.replaceChildren(glyphs);
    title.dataset.glyphs = "true";
    title.dataset.reveal = motionOn() ? "run" : "done";
    setTimeout(
      () => {
        title.dataset.reveal = "done";
      },
      Math.min(Math.max(index - 1, 0) * 23, 1150) + 700,
    );
    title.addEventListener("pointerover", (event) => {
      const glyph = event.target.closest?.(".api-docs-glyph");
      if (!glyph || event.pointerType === "touch" || !motionOn()) return;
      title
        .querySelectorAll(".api-docs-glyph[data-selected]")
        .forEach((other) => other !== glyph && delete other.dataset.selected);
      const box = glyph.getBoundingClientRect();
      glyph.dataset.measure = `${glyph.textContent} / ${Math.round(box.width)} × ${Math.round(box.height)}`;
      glyph.dataset.selected = "true";
    });
    title.addEventListener("pointerleave", () => {
      title
        .querySelectorAll(".api-docs-glyph[data-selected]")
        .forEach((glyph) => delete glyph.dataset.selected);
    });
  }

  /* Sections and the Schemas block rise into view once, with a short stagger. */
  const revealObserver =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            let batch = 0;
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              entry.target.style.setProperty(
                "--api-reveal-delay",
                `${Math.min(batch++, 6) * 70}ms`,
              );
              entry.target.dataset.reveal = "shown";
              revealObserver.unobserve(entry.target);
            }
          },
          { rootMargin: "0px 0px -4% 0px" },
        )
      : null;
  const watchReveal = (element) => {
    if (element.dataset.reveal) return;
    if (!revealObserver || !motionOn()) {
      element.dataset.reveal = "shown";
      return;
    }
    element.dataset.reveal = "pending";
    revealObserver.observe(element);
  };

  /*
   * Opening and closing. Swagger mounts a panel when a section, operation or
   * the Schemas block opens and unmounts it when it closes. A new panel grows
   * from zero height; a closing click is held until the panel has shrunk,
   * then passed on unchanged so Swagger closes it as usual.
   */
  const PANEL_PARENTS = ".opblock, .opblock-tag-section, section.models";
  const isPanel = (node) =>
    node instanceof HTMLElement &&
    node.parentElement?.matches(PANEL_PARENTS) &&
    !node.matches("h3, h4, noscript, .opblock-summary");
  const growPanel = (panel) => {
    if (!motionOn() || panel.dataset.grown) return;
    panel.dataset.grown = "true";
    const height = panel.scrollHeight;
    if (!height) return;
    panel.style.overflow = "hidden";
    const animation = panel.animate(
      [
        { height: "0px", opacity: 0 },
        { height: `${height}px`, opacity: 1 },
      ],
      { duration: Math.min(520, 240 + height * 0.12), easing: EASE_OUT },
    );
    const done = () => {
      panel.style.overflow = "";
      const jump = pendingJump && document.getElementById(pendingJump);
      if (jump && panel.parentElement?.contains(jump)) {
        pendingJump = null;
        jumpTo(jump);
      }
    };
    animation.onfinish = done;
    animation.oncancel = done;
  };
  new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes) if (isPanel(node)) growPanel(node);
  }).observe(root, { childList: true, subtree: true });

  let passThrough = false;
  const openPanel = (target) => {
    const control = target.closest(
      ".opblock-summary-control, .opblock-control-arrow",
    );
    if (control) {
      const block = control.closest(".opblock");
      return block?.classList.contains("is-open")
        ? [...block.children].find(isPanel)
        : null;
    }
    const heading = target.closest(".opblock-tag");
    if (heading)
      return heading.dataset.isOpen === "true"
        ? [...heading.parentElement.children].find(isPanel)
        : null;
    const models = target.closest(".models-control");
    if (models)
      return models.getAttribute("aria-expanded") === "true"
        ? [...models.closest("section.models").children].find(isPanel)
        : null;
    return null;
  };
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (passThrough || !motionOn() || !(target instanceof Element)) return;
      if (!root.contains(target) || target.closest(".copy-to-clipboard"))
        return;
      const panel = openPanel(target);
      if (!panel || panel.dataset.closing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      panel.dataset.closing = "true";
      const height = panel.offsetHeight;
      panel.style.overflow = "hidden";
      const animation = panel.animate(
        [
          { height: `${height}px`, opacity: 1 },
          { height: "0px", opacity: 0 },
        ],
        {
          duration: Math.min(380, 180 + height * 0.08),
          easing: EASE_IN_OUT,
          fill: "forwards",
        },
      );
      animation.onfinish = () => {
        passThrough = true;
        try {
          target.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              view: window,
            }),
          );
        } finally {
          passThrough = false;
        }
        // If Swagger kept the panel, show it again rather than hide it.
        setTimeout(() => {
          if (!panel.isConnected) return;
          animation.cancel();
          panel.style.overflow = "";
          delete panel.dataset.closing;
        }, 120);
      };
    },
    true,
  );

  /* A schema row changes height in place: ease between the two heights. */
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (passThrough || !motionOn() || !(target instanceof Element)) return;
      if (!target.closest(".model-box-control, .model-toggle")) return;
      const row = target.closest("section.models .model-container");
      if (!row) return;
      const before = row.offsetHeight;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const after = row.offsetHeight;
          if (Math.abs(after - before) < 2) return;
          row.style.overflow = "hidden";
          const animation = row.animate(
            [{ height: `${before}px` }, { height: `${after}px` }],
            {
              duration: Math.min(460, 220 + Math.abs(after - before) * 0.12),
              easing: EASE_OUT,
            },
          );
          const done = () => {
            row.style.overflow = "";
          };
          animation.onfinish = done;
          animation.oncancel = done;
        }),
      );
    },
    true,
  );

  /* ---------------------------------------------------------------- toc --- */
  let headings = [];
  let active = null;
  let frame = null;
  let signature = null;
  let selectedTag = null;
  let filterValue = "";
  let versionShown = false;
  // A sidebar jump scrolls the page itself; that scroll keeps the choice.
  let jumpUntil = 0;
  // Swagger opens a deep link (#/tag/operationId) but its scroll ignores the
  // sticky header and lands before the page settles; finish it here once.
  let pendingLink = null;
  const readLink = () => {
    const parts = decodeURIComponent(location.hash.slice(2)).split("/");
    if (!location.hash.startsWith("#/") || !parts[0]) return null;
    return parts[1]
      ? { id: `operations-${parts[0]}-${parts[1]}`, body: true }
      : { id: `operations-tag-${parts[0]}`, body: false };
  };
  pendingLink = readLink();
  const settleLink = () => {
    if (!pendingLink) return;
    const target = document.getElementById(pendingLink.id);
    if (!target || (pendingLink.body && !target.querySelector(".opblock-body")))
      return;
    pendingLink = null;
    setTimeout(() => {
      jumpTo(target, "auto");
    }, 120);
  };
  const links = new Map();
  /* One highlight that slides between sidebar items as the page scrolls. */
  const indicator = span("api-docs-toc-indicator");
  indicator.setAttribute("aria-hidden", "true");
  const moveIndicator = () => {
    const link = links.get(active);
    if (!link || !link.isConnected) {
      indicator.style.opacity = "0";
      return;
    }
    indicator.style.opacity = "1";
    indicator.style.height = `${link.offsetHeight}px`;
    indicator.style.transform = `translateY(${link.offsetTop}px)`;
    if (!toc.dataset.indicator)
      requestAnimationFrame(() => {
        toc.dataset.indicator = "ready";
      });
  };

  const setActive = (id) => {
    if (id === active) return;
    active = id;
    for (const [key, link] of links) {
      if (key === id) {
        link.dataset.active = "true";
        link.setAttribute("aria-current", "location");
        if (window.matchMedia("(max-width: 900px)").matches) {
          link.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      } else {
        delete link.dataset.active;
        link.removeAttribute("aria-current");
      }
    }
    moveIndicator();
  };

  const headerOffset = () =>
    (document.querySelector(".api-docs-header")?.offsetHeight ?? 0) +
    (window.matchMedia("(max-width: 900px)").matches
      ? (document.querySelector(".api-docs-toc-nav")?.offsetHeight ?? 0)
      : 0) +
    24;

  const updateActive = () => {
    const limit = headerOffset() + 16;
    let current = headings[0];
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top <= limit) current = heading;
      else break;
    }
    // At the end of the page the last sections cannot reach the top.
    const end =
      window.innerHeight + window.scrollY >=
      document.documentElement.scrollHeight - 4;
    if (end && window.scrollY > 0) {
      const visible = headings.filter(
        (heading) => heading.getBoundingClientRect().top < window.innerHeight,
      );
      current = visible.at(-1) ?? current;
    }
    setActive(current?.id ?? null);
  };

  const openSection = (heading) => {
    heading = document.getElementById(heading.id) || heading;
    selectedTag = heading.dataset.tag;
    if (heading.dataset.isOpen !== "true") {
      const button = heading.querySelector("button");
      if (button) button.click();
      else heading.click();
    }
    requestAnimationFrame(() => {
      const target =
        root.querySelector('[id="' + CSS.escape(heading.id) + '"]') || heading;
      pendingJump = motionOn() ? target.id : null;
      jumpTo(target);
      const button = target.querySelector("button");
      if (button) button.focus({ preventScroll: true });
      setActive(target.id);
    });
  };

  const refresh = () => {
    frame = null;
    headings = [...root.querySelectorAll(".opblock-tag[id]")];
    const filter = root.querySelector(".filter-container input");
    if (filter) {
      filter.setAttribute("aria-label", "Filter API resources");
      filter.setAttribute("placeholder", "Filter resources by name…");
    }
    const totals = counts();
    if (headings.length) {
      status.dataset.state = "ready";
      status.textContent = "Reference ready";
    } else if (root.querySelector(".errors-wrapper")) {
      status.dataset.state = "error";
      status.textContent = "Reference unavailable";
    } else {
      status.textContent =
        status.dataset.state === "ready"
          ? "Reference ready"
          : "Loading reference…";
    }

    if (!versionShown) {
      try {
        const instance = swagger();
        const version = instance?.specSelectors.version();
        if (version) {
          const target = document.querySelector("[data-api-version]");
          if (target) target.textContent = String(version);
          versionShown = true;
        }
      } catch {}
    }

    for (const heading of headings)
      decorateHeading(heading, totals.get(heading.dataset.tag));
    for (const block of root.querySelectorAll(".opblock[id]"))
      decorateOperation(block);
    decorateModels();
    // Row order inside each list, for the staggered arrival of new rows.
    for (const list of root.querySelectorAll(
      ".opblock-tag-section, section.models",
    ))
      list
        .querySelectorAll(".opblock, .model-container")
        .forEach((row, index) => {
          if (!row.style.getPropertyValue("--api-i"))
            row.style.setProperty("--api-i", String(Math.min(index, 14)));
        });
    for (const section of root.querySelectorAll(
      ".opblock-tag-section, section.models",
    ))
      watchReveal(section);

    const nextFilterValue = searchInput?.value ?? filter?.value ?? "";
    if (nextFilterValue !== filterValue) {
      filterValue = nextFilterValue;
      selectedTag = null;
    }
    const nextSignature =
      headings.map((heading) => heading.id).join("|") + `#${totals.size}`;
    // Counts come from the schema; a rebuilt list must keep them.
    if (nextSignature !== signature) {
      signature = nextSignature;
      links.clear();
      toc.replaceChildren(indicator);
      delete toc.dataset.indicator;
      for (const heading of headings) {
        const tag = heading.dataset.tag || heading.textContent.trim();
        const link = document.createElement("a");
        link.className = "api-docs-toc-link";
        link.href = "#" + encodeURIComponent(heading.id);
        link.append(span("api-docs-toc-name", labelFor(tag)));
        const total = totals.get(tag);
        if (total !== undefined) {
          const count = span("api-docs-toc-count", String(total));
          count.setAttribute("aria-label", `${total} ${plural(total)}`);
          link.append(count);
        }
        link.addEventListener("click", (event) => {
          event.preventDefault();
          openSection(heading);
        });
        toc.append(link);
        links.set(heading.id, link);
      }
      if (!headings.length) {
        const message = document.createElement("p");
        message.className = "api-docs-loading";
        message.textContent = filterValue
          ? "No matching resources."
          : "Reference sections will appear here.";
        toc.append(message);
      }
      active = null;
    }
    settleLink();
    if (selectedTag) {
      const selected = headings.find(
        (heading) => heading.dataset.tag === selectedTag,
      );
      if (selected) setActive(selected.id);
    } else {
      updateActive();
    }
  };

  const scheduleRefresh = () => {
    if (frame === null) frame = requestAnimationFrame(refresh);
  };
  const observer = new MutationObserver(scheduleRefresh);
  observer.observe(root, { childList: true, subtree: true });
  window.addEventListener(
    "scroll",
    () => {
      if (performance.now() > jumpUntil) selectedTag = null;
      scheduleRefresh();
    },
    { passive: true },
  );
  window.addEventListener(
    "resize",
    () => {
      moveIndicator();
      scheduleRefresh();
    },
    { passive: true },
  );
  window.addEventListener(
    "pagehide",
    () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    },
    { once: true },
  );
  scheduleRefresh();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeSwagger, {
      once: true,
    });
  } else {
    initializeSwagger();
  }
})();

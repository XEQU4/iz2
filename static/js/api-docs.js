/*
 * IZ2 presentation around the bundled Swagger UI. It never sends API requests
 * and never changes the OpenAPI schema: it reads the loaded spec through
 * Swagger's selectors, adds labels, counts and short summaries next to
 * Swagger's own elements, and drives Swagger's own resource filter.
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

  /*
   * Short summaries shown next to each path, keyed by operationId. The schema
   * declares none; these are presentation text only. An unknown operation
   * falls back to the first sentence of its schema description.
   */
  const summaries = {
    account_password_create: "Change your password",
    account_profile_retrieve: "Read your profile",
    account_profile_partial_update: "Change your username",
    account_views_list: "List your saved graph views",
    clusters_list: "List relationship groups",
    clusters_retrieve: "Read one relationship group",
    clusters_analyses_list: "List saved analysis versions",
    clusters_analyses_retrieve: "Read one analysis version",
    clusters_analyses_explanations_list: "List explanations of a version",
    clusters_analyses_explanations_retrieve: "Read one saved explanation",
    clusters_analysis_retrieve: "Read the current saved analysis",
    clusters_graph_retrieve: "Read the group graph",
    clusters_snapshots_list: "List graph snapshots of a group",
    clusters_view_retrieve: "Read your saved graph view",
    clusters_view_update: "Save your graph view",
    clusters_view_destroy: "Delete your saved graph view",
    clusters_explanations_create: "Request a saved explanation · staff",
    clusters_recalculate_create: "Recalculate from saved evidence · staff",
    explanations_experimental_estimate_retrieve:
      "Read an experimental estimate · staff",
    jobs_analysis_retrieve: "Read an analysis job",
    jobs_graph_retrieve: "Read a graph job",
    jobs_ingestion_list: "List ingestion runs",
    jobs_ingestion_retrieve: "Read one ingestion run",
    companies_list: "List companies",
    companies_retrieve: "Read one company",
    contracts_list: "List contracts",
    contracts_retrieve: "Read one contract",
    people_list: "List people",
    people_retrieve: "Read one person",
    directorships_list: "List director roles",
    ownerships_list: "List owner roles",
    overview_retrieve: "Read workspace totals",
    session_retrieve: "Read session and CSRF token",
    session_login_create: "Sign in",
    session_logout_create: "Sign out",
    session_register_create: "Create an account",
    snapshots_retrieve: "Read one snapshot",
    snapshots_evidence_list: "List snapshot evidence",
    snapshots_evidence_retrieve: "Read one evidence record",
  };

  const labelFor = (tag) => sections[tag]?.[0] ?? tag;
  const swagger = () => (typeof ui === "undefined" ? null : ui);

  /* Endpoint counts per tag, from the loaded spec (not the rendered DOM). */
  const counts = () => {
    const result = new Map();
    try {
      swagger()
        ?.specSelectors.taggedOperations()
        .forEach((value, tag) => {
          result.set(String(tag), value.get("operations").size);
        });
    } catch {}
    return result;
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

  const describe = (operationId, path, method) => {
    if (summaries[operationId]) return summaries[operationId];
    try {
      return firstSentence(
        swagger()
          ?.specSelectors.specJson()
          .getIn(["paths", path, method, "description"]),
      );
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
  const svg = (paths) => {
    const element = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg",
    );
    element.setAttribute("viewBox", "0 0 24 24");
    element.setAttribute("aria-hidden", "true");
    for (const d of paths) {
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      path.setAttribute("d", d);
      element.append(path);
    }
    return element;
  };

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
      const [, operationId] = block.id.match(/^operations-[^-]+-(.+)$/) || [];
      const method = [...block.classList]
        .find((name) => name.startsWith("opblock-") && name !== "opblock")
        ?.slice("opblock-".length);
      const text = describe(operationId, pathHost.dataset.path, method);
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
        delete host.dataset.copied;
      }, 1600),
    );
    say("Path copied");
  });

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
      const top =
        target.getBoundingClientRect().top + window.scrollY - headerOffset();
      jumpUntil = performance.now() + 1200;
      window.scrollTo({ top, behavior: "auto" });
    }, 120);
  };
  const links = new Map();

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
      const top =
        target.getBoundingClientRect().top + window.scrollY - headerOffset();
      jumpUntil = performance.now() + 1200;
      window.scrollTo({ top });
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
        const description = instance?.specSelectors.info()?.get("description");
        if (version) {
          const target = document.querySelector("[data-api-version]");
          if (target) target.textContent = String(version);
          const note = document.querySelector(".api-docs-hero-note");
          if (note && description) {
            note.textContent = String(description).trim();
            note.hidden = false;
          }
          versionShown = true;
        }
      } catch {}
    }

    for (const heading of headings)
      decorateHeading(heading, totals.get(heading.dataset.tag));
    for (const block of root.querySelectorAll(".opblock[id]"))
      decorateOperation(block);

    const nextFilterValue = searchInput?.value ?? filter?.value ?? "";
    if (nextFilterValue !== filterValue) {
      filterValue = nextFilterValue;
      selectedTag = null;
    }
    const nextSignature =
      headings.map((heading) => heading.id).join("|") + `#${totals.size}`;
    if (nextSignature !== signature) {
      signature = nextSignature;
      links.clear();
      toc.replaceChildren();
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
  window.addEventListener("resize", scheduleRefresh, { passive: true });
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

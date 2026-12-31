(() => {
  // Once installed, this service worker fetches fresh HTML, JS, CSS and JSON
  // on each navigation rather than serving an outdated browser-cached copy.
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
        .then(registration => registration.update())
        .catch(error => console.info("Automatic freshness is unavailable.", error));
    });
  }

  const publications = window.PublicationRules.normalizePublications(window.PUBLICATIONS || []);
  window.PUBLICATIONS = publications;
  const list = document.querySelector("#publication-list");
  const collaborationList = document.querySelector("#collaboration-list");
  const search = document.querySelector("#publication-search");
  const firstAuthorFilter = document.querySelector("#first-author-filter");
  const titleFilter = document.querySelector("#publication-title-filter");
  const count = document.querySelector("#result-count");
  const empty = document.querySelector("#empty-state");
  const typeFilters = [...document.querySelectorAll(".type-filter")];
  const yearFilters = [...document.querySelectorAll(".year-filter")];
  const spatialToggle = document.querySelector(".spatial-toggle");
  const spatialToggleLabel = spatialToggle?.querySelector("strong");
  const spatialStage = document.querySelector(".home-hero");
  const spatialLab = document.querySelector(".home-visual");
  const labNodes = [...document.querySelectorAll(".lab-node")];
  const labReadoutIndex = document.querySelector("#lab-readout-index");
  const labReadoutTitle = document.querySelector("#lab-readout-title");
  const labReadoutCopy = document.querySelector("#lab-readout-copy");
  const labReadout = document.querySelector("#lab-readout");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const typeLabels = { journal: "Journal", conference: "Conference", patent: "Patent", advanced: "Advanced stage" };
  let activeFilter = "all";
  let activeYear = "all";
  let activeAuthor = "all";
  let activeTitle = "all";
  let scholarArticles = null; // null = no verified Scholar snapshot loaded yet.

  const readSpatialPreference = () => {
    try {
      return window.localStorage.getItem("spatial-interface") !== "off";
    } catch (_error) {
      return true;
    }
  };

  const setSpatialMode = enabled => {
    document.body.dataset.spatial = enabled ? "on" : "off";
    if (!spatialToggle) return;
    spatialToggle.setAttribute("aria-pressed", String(enabled));
    spatialToggle.setAttribute("aria-label", `${enabled ? "Turn off" : "Turn on"} spatial depth`);
    if (spatialToggleLabel) spatialToggleLabel.textContent = enabled ? "Depth on" : "Depth off";
  };

  setSpatialMode(readSpatialPreference());

  spatialToggle?.addEventListener("click", () => {
    const enabled = document.body.dataset.spatial !== "on";
    setSpatialMode(enabled);
    try {
      window.localStorage.setItem("spatial-interface", enabled ? "on" : "off");
    } catch (_error) {
      // The control still works for this page view when storage is unavailable.
    }
  });

  if (spatialStage && window.matchMedia("(pointer: fine)").matches) {
    const resetSpatialPosition = () => {
      spatialStage.style.setProperty("--look-x", "0px");
      spatialStage.style.setProperty("--look-y", "0px");
      spatialStage.style.setProperty("--tilt-x", "0deg");
      spatialStage.style.setProperty("--tilt-y", "0deg");
    };
    spatialStage.addEventListener("pointermove", event => {
      if (document.body.dataset.spatial !== "on" || reducedMotion.matches) return;
      const bounds = spatialStage.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width - .5;
      const y = (event.clientY - bounds.top) / bounds.height - .5;
      spatialStage.style.setProperty("--look-x", `${(x * 10).toFixed(2)}px`);
      spatialStage.style.setProperty("--look-y", `${(y * 8).toFixed(2)}px`);
      spatialStage.style.setProperty("--tilt-x", `${(x * 2.4).toFixed(2)}deg`);
      spatialStage.style.setProperty("--tilt-y", `${(y * -1.8).toFixed(2)}deg`);
    }, { passive: true });
    spatialStage.addEventListener("pointerleave", resetSpatialPosition);
    reducedMotion.addEventListener?.("change", resetSpatialPosition);
  }

  const labModes = {
    sense: {
      index: "Layer 01 · Sense",
      title: "Characterise perception workloads",
      copy: "Profile datasets, temporal behaviour, and model bottlenecks before committing to hardware."
    },
    compute: {
      index: "Layer 02 · Compute",
      title: "Explore precision and compute primitives",
      copy: "Map mixed-precision arithmetic, SIMD execution, CORDIC datapaths, and efficient memory movement."
    },
    integrate: {
      index: "Layer 03 · Integrate",
      title: "Build accelerator-ready RISC-V systems",
      copy: "Connect specialised engines, memory, control, and software into deployable XR and Edge-AI SoCs."
    }
  };

  const selectLabMode = mode => {
    const content = labModes[mode];
    if (!content || !spatialLab) return;
    spatialLab.dataset.labMode = mode;
    labNodes.forEach(node => {
      const active = node.dataset.labMode === mode;
      node.classList.toggle("active", active);
      node.setAttribute("aria-selected", String(active));
      node.tabIndex = active ? 0 : -1;
    });
    if (labReadoutIndex) labReadoutIndex.textContent = content.index;
    if (labReadoutTitle) labReadoutTitle.textContent = content.title;
    if (labReadoutCopy) labReadoutCopy.textContent = content.copy;
    if (labReadout) labReadout.setAttribute("aria-labelledby", `lab-mode-${mode}`);
  };

  labNodes.forEach((node, index) => {
    node.addEventListener("click", () => selectLabMode(node.dataset.labMode));
    node.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? labNodes.length - 1 : (index + delta + labNodes.length) % labNodes.length;
      labNodes[nextIndex].focus();
      selectLabMode(labNodes[nextIndex].dataset.labMode);
    });
  });
  selectLabMode(spatialLab?.dataset.labMode || "sense");

  const depthPointer = window.matchMedia("(pointer: fine)");
  const enableDepthCards = (root = document) => {
    const cards = [...root.querySelectorAll(".focus-card, .silicon-card, .research-method, .collaboration-card")];
    cards.forEach(card => {
      card.classList.add("vr-depth-card");
      if (card.dataset.vrReady || !depthPointer.matches) return;
      card.dataset.vrReady = "true";
      const reset = () => {
        card.style.setProperty("--vr-rx", "0deg");
        card.style.setProperty("--vr-ry", "0deg");
        card.style.setProperty("--vr-light-x", "50%");
        card.style.setProperty("--vr-light-y", "45%");
      };
      card.addEventListener("pointermove", event => {
        if (document.body.dataset.spatial !== "on" || reducedMotion.matches) return;
        const bounds = card.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width;
        const y = (event.clientY - bounds.top) / bounds.height;
        card.style.setProperty("--vr-rx", `${((.5 - y) * 2.4).toFixed(2)}deg`);
        card.style.setProperty("--vr-ry", `${((x - .5) * 3).toFixed(2)}deg`);
        card.style.setProperty("--vr-light-x", `${(x * 100).toFixed(1)}%`);
        card.style.setProperty("--vr-light-y", `${(y * 100).toFixed(1)}%`);
      }, { passive: true });
      card.addEventListener("pointerleave", reset);
      reducedMotion.addEventListener?.("change", reset);
    });
  };

  const normalizeTitle = (value = "") => String(value)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  const titleTokens = value => new Set(normalizeTitle(value)
    .split(" ")
    .filter(token => token.length > 2 && !["the", "and", "for", "with", "from"].includes(token)));

  const findScholarArticle = title => {
    if (!Array.isArray(scholarArticles)) return null;
    const normalized = normalizeTitle(title);
    const compact = normalized.replaceAll(" ", "");
    const titleKey = normalizeTitle(title.split(":", 1)[0]);
    const exact = scholarArticles.find(article => {
      const candidate = normalizeTitle(article.title);
      return candidate === normalized || candidate.replaceAll(" ", "") === compact;
    });
    if (exact) return exact;

    const namedMatch = titleKey.length >= 4
      ? scholarArticles.find(article => normalizeTitle(article.title.split(":", 1)[0]) === titleKey)
      : null;
    if (namedMatch) return namedMatch;

    const expectedTokens = titleTokens(title);
    let best = null;
    let bestScore = 0;
    scholarArticles.forEach(article => {
      const candidateTokens = titleTokens(article.title);
      const overlap = [...expectedTokens].filter(token => candidateTokens.has(token)).length;
      const score = overlap / Math.max(expectedTokens.size, candidateTokens.size, 1);
      if (score > bestScore) {
        best = article;
        bestScore = score;
      }
    });
    return bestScore >= .82 ? best : null;
  };

  const totals = publications.reduce((result, publication) => {
    result.all += 1;
    result[publication.type] = (result[publication.type] || 0) + 1;
    return result;
  }, { all: 0 });

  const paperTotal = publications.filter(publication => publication.type === "journal" || publication.type === "conference").length;
  const patentTotal = publications.filter(publication => publication.type === "patent").length;
  const heroPublicationTotal = document.querySelector("#hero-publication-total");
  const paperTotalElement = document.querySelector("#paper-total");
  const patentTotalElement = document.querySelector("#patent-total");
  const paperBreakdownElement = document.querySelector("#paper-breakdown");
  if (heroPublicationTotal) heroPublicationTotal.textContent = totals.all;
  if (paperTotalElement) paperTotalElement.textContent = paperTotal;
  if (paperBreakdownElement) paperBreakdownElement.textContent = `${totals.journal || 0} journals · ${totals.conference || 0} conferences`;
  if (patentTotalElement) patentTotalElement.textContent = patentTotal;

  const updateVisitorCount = async () => {
    const visitorCount = document.querySelector("#visitor-count");
    if (!visitorCount) return;
    try {
      const response = await fetch("https://countapi.mileshilliard.com/api/v1/hit/mukullokhande99-github-io", { cache: "no-store" });
      if (!response.ok) throw new Error(`Visitor counter request failed: ${response.status}`);
      const data = await response.json();
      const value = Number(data.value ?? data.count);
      if (Number.isFinite(value) && value >= 0) visitorCount.textContent = Math.trunc(value).toLocaleString("en-US");
      else throw new Error("Visitor counter returned an invalid value.");
    } catch (error) {
      visitorCount.textContent = "—";
      console.info("Visitor counter is temporarily unavailable.", error);
    }
  };

  const updateScholarMetrics = async () => {
    const metricSources = [
      "https://raw.githubusercontent.com/mukullokhande99/mukullokhande99.github.io/master/data/scholar-metrics.json",
      "data/scholar-metrics.json"
    ];
    const targets = {
      citations: document.querySelector("#citation-total"),
      h_index: document.querySelector("#h-index-total"),
      i10_index: document.querySelector("#i10-index-total")
    };

    try {
      let metrics = null;
      for (const source of metricSources) {
        try {
          const response = await fetch(source, { cache: "no-store" });
          if (!response.ok) throw new Error(`Scholar metrics request failed: ${response.status}`);
          const candidate = await response.json();
          const validTotals = ["citations", "h_index", "i10_index"].every(key =>
            Number.isInteger(candidate?.[key]) && candidate[key] >= 0
          );
          const checkedAt = new Date(candidate?.synced_at || candidate?.updated_at);
          if (candidate?.profile_id !== "qqAsAJ4AAAAJ" ||
              !validTotals || !Array.isArray(candidate.articles) ||
              Number.isNaN(checkedAt.getTime())) {
            throw new Error("Invalid or mismatched Google Scholar snapshot.");
          }
          metrics = candidate;
          break;
        } catch (sourceError) {
          console.info(`Could not load Scholar metrics from ${source}.`, sourceError);
        }
      }
      if (!metrics) throw new Error("No valid Scholar metrics source was available.");

      scholarArticles = metrics.articles.filter(article =>
        article && typeof article.title === "string" &&
        Number.isInteger(article.citations) && article.citations >= 0
      );
      Object.entries(targets).forEach(([key, element]) => {
        if (element) element.textContent = metrics[key].toLocaleString("en-US");
      });

      // This is the last successful site-side synchronization, not
      // Google Scholar's internal indexing/update timestamp.
      const syncedAt = new Date(metrics.synced_at || metrics.updated_at);
      const syncLabel = document.querySelector("#scholar-updated-at");
      if (syncLabel) {
        const date = new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
          hour: "2-digit", minute: "2-digit", hourCycle: "h23"
        }).format(syncedAt);
        const overdue = Date.now() - syncedAt.getTime() > 48 * 60 * 60 * 1000;
        syncLabel.textContent = `Last synced ${date} IST${overdue ? " · overdue" : ""}`;
        syncLabel.title = "Last successful site sync from Google Scholar via SerpApi; this is not Scholar's internal update time.";
        syncLabel.classList.toggle("is-overdue", overdue);
      }
      render();
    } catch (error) {
      // Keep the dated server-rendered snapshot instead of falsely
      // presenting its last known counts as freshly synchronized.
      console.info("Google Scholar sync could not be loaded; showing dated fallback.", error);
    }
  };

  // Publication author lists are comma-separated strings, in credited order.
  const firstAuthorOf = publication => String(publication.authors || "").split(",")[0].trim();

  // Group papers by publication venue instead of their individual titles.
  // Conference locations/dates and journal issue metadata are not part of a venue.
  const venueOf = publication => {
    const venue = String(publication.venue || "").trim();
    if (publication.type === "patent") return "Patent applications";
    if (/Transactions on Very Large Scale Integration/i.test(venue)) return "IEEE Transactions on VLSI Systems (TVLSI)";
    if (/Transactions on Nanotechnology/i.test(venue)) return "IEEE Transactions on Nanotechnology";
    if (/Transactions on Computer-Aided Design/i.test(venue)) return "IEEE Transactions on Computer-Aided Design (TCAD)";
    if (/Transactions on Computers/i.test(venue)) return "IEEE Transactions on Computers";
    if (/Embedded Systems Letters/i.test(venue)) return "IEEE Embedded Systems Letters";
    if (/Journal of Systems Architecture/i.test(venue)) return "Journal of Systems Architecture";
    if (/Integration, the VLSI Journal/i.test(venue)) return "Integration, the VLSI Journal";
    if (/VLSI Design and.*Embedded Systems \(VLSI-D\)/i.test(venue)) return "International Conference on VLSI Design (VLSI-D)";
    if (/Quality Electronic Design|\bISQED\b/i.test(venue)) return "International Symposium on Quality Electronic Design (ISQED)";
    if (/\b(?:VLSI Design and Test|VDAT)\b/i.test(venue)) return "VLSI Design and Test (VDAT)";
    if (/Smart Electronic(?:s)? Systems|\biSES\b/i.test(venue)) return "International Symposium on Smart Electronic Systems (iSES)";
    if (/\bAICAS\b/i.test(venue)) return "IEEE International Conference on Artificial Intelligence Circuits and Systems (AICAS)";
    if (/\bIATMSI\b/i.test(venue)) return "IEEE International Conference on Interdisciplinary Approaches in Technology and Management for Social Innovation (IATMSI)";
    if (/International Conference on Microelectronics/i.test(venue)) return "International Conference on Microelectronics";
    if (/Industrial and Information Systems/i.test(venue)) return "International Conference on Industrial and Information Systems";
    if (/Emerging Electronics/i.test(venue)) return "International Conference on Emerging Electronics";
    if (/Microwaves, Antennas and Propagation/i.test(venue)) return "IEEE Microwaves, Antennas and Propagation Conference";
    if (/Asia Pacific Conference on Circuits and Systems/i.test(venue)) return "IEEE Asia Pacific Conference on Circuits and Systems (APCCAS)";
    if (/Computer Society Annual Symposium on VLSI/i.test(venue)) return "IEEE Computer Society Annual Symposium on VLSI (ISVLSI)";
    if (/International Symposium on Circuits and Systems/i.test(venue)) return "IEEE International Symposium on Circuits and Systems (ISCAS)";
    return venue.split(",")[0].trim();
  };

  // Both dropdowns are facets of the selected publication type and year.
  // Reset selections that are no longer available when the scope changes.
  const updateDropdownOptions = () => {
    const scope = publications.filter(publication =>
      (activeFilter === "all" || publication.type === activeFilter) &&
      (activeYear === "all" || publication.year === Number(activeYear))
    );
    if (activeAuthor !== "all" && !scope.some(publication => firstAuthorOf(publication) === activeAuthor)) activeAuthor = "all";
    const authorScope = scope.filter(publication => activeAuthor === "all" || firstAuthorOf(publication) === activeAuthor);
    if (activeTitle !== "all" && !authorScope.some(publication => venueOf(publication) === activeTitle)) activeTitle = "all";

    const authorCounts = new Map();
    scope.filter(publication => activeTitle === "all" || venueOf(publication) === activeTitle).forEach(publication => {
      const author = firstAuthorOf(publication);
      if (author) authorCounts.set(author, (authorCounts.get(author) || 0) + 1);
    });
    firstAuthorFilter.replaceChildren(new Option("All", "all"));
    [...authorCounts.keys()].sort((a, b) => a.localeCompare(b)).forEach(author => {
      firstAuthorFilter.add(new Option(`${author} (${authorCounts.get(author)})`, author));
    });
    firstAuthorFilter.value = activeAuthor;

    const venueCounts = new Map();
    authorScope.forEach(publication => {
      const venue = venueOf(publication);
      venueCounts.set(venue, (venueCounts.get(venue) || 0) + 1);
    });
    titleFilter.replaceChildren(new Option("All", "all"));
    [...venueCounts.keys()].sort((a, b) => a.localeCompare(b)).forEach(venue => {
      titleFilter.add(new Option(`${venue} (${venueCounts.get(venue)})`, venue));
    });
    titleFilter.value = activeTitle;
  };

  const updateFilterCounts = () => {
    typeFilters.forEach(button => {
      const type = button.dataset.filter;
      const total = publications.filter(publication =>
        (type === "all" ? true : publication.type === type) &&
        (activeYear === "all" || publication.year === Number(activeYear)) &&
        (activeAuthor === "all" || firstAuthorOf(publication) === activeAuthor) &&
        (activeTitle === "all" || venueOf(publication) === activeTitle)
      ).length;
      button.querySelector("span").textContent = total;
    });
    yearFilters.forEach(button => {
      const year = button.dataset.year;
      const total = publications.filter(publication =>
        (year === "all" || publication.year === Number(year)) &&
        (activeFilter === "all" ? true : publication.type === activeFilter) &&
        (activeAuthor === "all" || firstAuthorOf(publication) === activeAuthor) &&
        (activeTitle === "all" || venueOf(publication) === activeTitle)
      ).length;
      button.querySelector("span").textContent = total;
    });
  };

  const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);

  const monthNumbers = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const publicationTimestamp = publication => {
    const dateMatch = publication.venue.match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(?:(\d{1,2})(?:\s*[–-]\s*\d{1,2})?,?\s+)?(\d{4})\b/i);
    if (!dateMatch) return Date.UTC(publication.year, 0, 1);
    return Date.UTC(Number(dateMatch[3]), monthNumbers[dateMatch[1].slice(0, 3).toLowerCase()], Number(dateMatch[2] || 1));
  };

  const collaboratorProfiles = [
    {
      name: "Mr. Akash Sankhe",
      aliases: ["Akash Sankhe"],
      rankPriority: 2,
      affiliation: "Analog Devices India Pvt. Ltd.",
      affiliationUrl: "https://www.analog.com/",
      logoDomain: "analog.com",
      logoCode: "ADI"
    },
    {
      name: "Prof. Adam Teman",
      aliases: ["Adam Teman"],
      rankPriority: 0,
      affiliation: "Bar-Ilan University, Israel",
      affiliationUrl: "https://www.eng.biu.ac.il/temanad/",
      logoDomain: "biu.ac.il",
      logoCode: "BIU"
    },
    {
      name: "Mr. Omkar Kokane",
      aliases: ["Omkar Kokane", "Omkar Rajesh Kokane"],
      rankPriority: 3,
      affiliation: "University of Bologna, Italy",
      affiliationUrl: "https://www.unibo.it/sitoweb/omkar.kokane2/en",
      logoDomain: "unibo.it",
      logoCode: "UNIBO"
    },
    {
      name: "Dr. Ratko Pilipović",
      aliases: ["Ratko Pilipović", "Ratko Pilipovic"],
      rankPriority: 1,
      affiliation: "University of Ljubljana, Slovenia",
      affiliationUrl: "https://fri.uni-lj.si/en/about-faculty/employees/ratko-pilipovic",
      logoDomain: "uni-lj.si",
      logoCode: "UL"
    },
    {
      name: "Dr. Narendra S. Dhakad",
      aliases: ["Narendra S. Dhakad", "Narendra Singh Dhakad", "Narendra Dhakad"],
      rankPriority: 8,
      affiliation: "Intel, Bengaluru",
      affiliationUrl: "https://www.intel.com/",
      logoDomain: "intel.com",
      logoCode: "INTEL"
    },
    {
      name: "Dr. Isuru S. Dasanayake",
      aliases: ["Isuru S. Dasanayake", "Isuru Dasanayake"],
      rankPriority: 9,
      affiliation: "University of Peradeniya, Sri Lanka",
      affiliationUrl: "https://web2.ee.pdn.ac.lk/people/IsuruD",
      logoDomain: "pdn.ac.lk",
      logoCode: "UOP"
    },
    {
      name: "Prof. Akash Kumar",
      aliases: ["Akash Kumar"],
      rankPriority: 5,
      affiliation: "Ruhr University Bochum, Germany",
      affiliationUrl: "https://etit.ruhr-uni-bochum.de/en/esys/team/prof-dr-akash-kumar/",
      logoDomain: "ruhr-uni-bochum.de",
      logoCode: "RUB"
    },
    {
      name: "Dr. Saptarshi Ghosh",
      aliases: ["Saptarshi Ghosh"],
      rankPriority: 7,
      affiliation: "Indian Institute of Technology Indore",
      affiliationUrl: "https://people.iiti.ac.in/~sghosh/",
      logoDomain: "iiti.ac.in",
      logoCode: "IITI"
    },
    {
      name: "Prof. Alberto Bosio",
      aliases: ["Alberto Bosio"],
      rankPriority: 6,
      affiliation: "École Centrale de Lyon, France",
      affiliationUrl: "https://edeea.universite-lyon.fr/m-alberto-bosio--21773.kjsp",
      logoDomain: "ec-lyon.fr",
      logoCode: "ECL"
    }
  ];

  const renderCollaborations = () => {
    if (!collaborationList) return;

    const rankedCollaborators = collaboratorProfiles.map((profile, profileOrder) => {
      const aliases = profile.aliases.map(alias => window.PublicationRules.canonicalizeAuthors(alias));
      const works = publications.filter(publication => publication.authors.split(",").some(author => aliases.includes(author.trim())))
        .sort((a, b) => publicationTimestamp(b) - publicationTimestamp(a));
      const publishedCount = works.filter(publication => publication.type !== "advanced").length;
      const advancedCount = works.length - publishedCount;
      return { ...profile, works, publishedCount, advancedCount, profileOrder };
    }).sort((a, b) => {
      const aPriority = a.rankPriority ?? Number.MAX_SAFE_INTEGER;
      const bPriority = b.rankPriority ?? Number.MAX_SAFE_INTEGER;
      return aPriority - bPriority ||
        b.works.length - a.works.length ||
        a.profileOrder - b.profileOrder;
    });

    collaborationList.innerHTML = rankedCollaborators.map((profile, index) => {
      const countParts = [`${profile.publishedCount} published`];
      if (profile.advancedCount) countParts.push(`${profile.advancedCount} advanced-stage`);
      const logoUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(profile.logoDomain)}&sz=128`;
      const sharedWork = profile.works.length > 1
        ? `<ol class="collaboration-publications">${profile.works.map(publication => {
            const workTitle = publication.url
              ? `<a href="${escapeHTML(publication.url)}" target="_blank" rel="noreferrer">${escapeHTML(publication.title)}<span aria-hidden="true">↗</span></a>`
              : `<span>${escapeHTML(publication.title)}</span>`;
            return `<li><div>${workTitle}<small>${publication.year} · ${escapeHTML(typeLabels[publication.type])}</small></div></li>`;
          }).join("")}</ol>`
        : "";

      return `<article class="collaboration-card reveal">
        <div class="collaboration-rank"><strong>${String(index + 1).padStart(2, "0")}</strong><span>${countParts.join(" · ")}</span></div>
        <header class="collaboration-header">
          <div><h3>${escapeHTML(profile.name)}</h3><a href="${escapeHTML(profile.affiliationUrl)}" target="_blank" rel="noreferrer">${escapeHTML(profile.affiliation)}<span aria-hidden="true">↗</span></a></div>
          <a class="affiliation-logo" href="${escapeHTML(profile.affiliationUrl)}" target="_blank" rel="noreferrer" aria-label="Visit ${escapeHTML(profile.affiliation)}"><span>${escapeHTML(profile.logoCode)}</span><img src="${escapeHTML(logoUrl)}" alt="" width="64" height="64" loading="lazy" referrerpolicy="no-referrer"></a>
        </header>
        ${sharedWork ? `<div class="collaboration-work"><p>Shared work</p>${sharedWork}</div>` : ""}
      </article>`;
    }).join("");

    const updateCollaborationLayout = () => {
      const styles = window.getComputedStyle(collaborationList);
      const rowHeight = Number.parseFloat(styles.gridAutoRows);
      const rowGap = Number.parseFloat(styles.rowGap) || 0;
      const cards = collaborationList.querySelectorAll(".collaboration-card");

      if (!Number.isFinite(rowHeight)) {
        cards.forEach(card => { card.style.gridRowEnd = "auto"; });
        return;
      }

      cards.forEach(card => {
        const span = Math.ceil((card.getBoundingClientRect().height + rowGap) / (rowHeight + rowGap));
        card.style.gridRowEnd = `span ${span}`;
      });
    };

    window.requestAnimationFrame(updateCollaborationLayout);
    if ("ResizeObserver" in window) {
      const layoutObserver = new ResizeObserver(() => window.requestAnimationFrame(updateCollaborationLayout));
      collaborationList.querySelectorAll(".collaboration-card").forEach(card => layoutObserver.observe(card));
    } else {
      window.addEventListener("resize", updateCollaborationLayout);
    }
  };

  const render = () => {
    const query = search.value.trim().toLowerCase();
    const matches = publications.filter(publication => {
      const isType = activeFilter === "all" ? true : publication.type === activeFilter;
      const isYear = activeYear === "all" || publication.year === Number(activeYear);
      const isAuthor = activeAuthor === "all" || firstAuthorOf(publication) === activeAuthor;
      const isTitle = activeTitle === "all" || venueOf(publication) === activeTitle;
      const haystack = [publication.title, publication.authors, publication.venue, publication.year, publication.status, publication.indexing, publication.quartile, publication.impactFactor].join(" ").toLowerCase();
      return isType && isYear && isAuthor && isTitle && haystack.includes(query);
    }).sort((a, b) => publicationTimestamp(b) - publicationTimestamp(a));

    count.textContent = `${matches.length} ${matches.length === 1 ? "work" : "works"}`;
    empty.hidden = matches.length !== 0;
    list.innerHTML = matches.map((publication) => {
      const link = publication.url
        ? `<a class="pub-link" href="${escapeHTML(publication.url)}" target="_blank" rel="noreferrer" aria-label="Open ${escapeHTML(publication.title)}">↗</a>`
        : `<span class="pub-link disabled" aria-hidden="true">·</span>`;
      const journalIndexing = publication.type === "journal" || publication.type === "advanced"
        ? `<div class="pub-indexing"><span>Venue indexing</span><strong>${escapeHTML(publication.indexing || "NR")}</strong></div>`
        : "";
      const metricItems = [];
      if (publication.type === "journal" || publication.type === "advanced") {
        metricItems.push(`<span class="pub-metric"><span>Quartile range</span><strong>${escapeHTML(publication.quartile || "NR")}</strong></span>`);
        metricItems.push(`<span class="pub-metric"><span>Impact factor</span><strong>${escapeHTML(publication.impactFactor || "NR")}</strong></span>`);
      }
      if (publication.type === "journal" || publication.type === "conference") {
        const scholarArticle = findScholarArticle(publication.title);
        const citationCount = scholarArticle ? scholarArticle.citations.toLocaleString("en-US") : "—";
        const explanation = scholarArticle ? "" :
          ' title="Not available in the last successful Google Scholar article snapshot"';
        metricItems.push(`<span class="pub-metric pub-citation"${explanation}><span>Citation count:</span><strong>${escapeHTML(citationCount)}</strong></span>`);
      }
      const publicationMetrics = metricItems.length
        ? `<div class="pub-metrics" aria-label="Publication metrics">${metricItems.join("")}</div>`
        : "";
      const recording = publication.recordingUrl
        ? `<a class="pub-recording" href="${escapeHTML(publication.recordingUrl)}" target="_blank" rel="noreferrer"><span aria-hidden="true">▶</span> Recordings <i aria-hidden="true">↗</i></a>`
        : "";
      const statusClass = publication.status && /accepted/i.test(publication.status) ? " accepted" : "";
      return `<article class="publication-item">
        <div class="pub-meta"><span class="pub-year">${publication.year}</span><span class="pub-type">${typeLabels[publication.type]}</span></div>
        <div class="pub-main"><h3>${escapeHTML(publication.title)}</h3><p>${escapeHTML(publication.authors)}</p><p class="venue">${escapeHTML(publication.venue)}</p>${publication.status ? `<span class="pub-status${statusClass}">${escapeHTML(publication.status)}</span>` : ""}${recording}${journalIndexing}${publicationMetrics}</div>
        ${link}
      </article>`;
    }).join("");
    enableDepthCards(list);
  };

  typeFilters.forEach(button => button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    typeFilters.forEach(candidate => {
      const selected = candidate === button;
      candidate.classList.toggle("active", selected);
      candidate.setAttribute("aria-pressed", String(selected));
    });
    updateDropdownOptions();
    updateFilterCounts();
    render();
  }));

  yearFilters.forEach(button => button.addEventListener("click", () => {
    activeYear = button.dataset.year;
    yearFilters.forEach(candidate => {
      const selected = candidate === button;
      candidate.classList.toggle("active", selected);
      candidate.setAttribute("aria-pressed", String(selected));
    });
    updateDropdownOptions();
    updateFilterCounts();
    render();
  }));

  titleFilter.addEventListener("change", () => {
    activeTitle = titleFilter.value;
    updateDropdownOptions();
    updateFilterCounts();
    render();
  });

  search.addEventListener("input", render);
  firstAuthorFilter.addEventListener("change", () => {
    activeAuthor = firstAuthorFilter.value;
    updateDropdownOptions();
    updateFilterCounts();
    render();
  });

  const menuButton = document.querySelector(".menu-button");
  const nav = document.querySelector("#site-nav");
  menuButton.addEventListener("click", () => {
    const open = menuButton.getAttribute("aria-expanded") !== "true";
    menuButton.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("open", open);
  });
  nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
    menuButton.setAttribute("aria-expanded", "false");
    nav.classList.remove("open");
  }));
  // Keep the mobile menu aligned with viewport changes and keyboard navigation.
  const closeMobileMenu = () => {
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Open navigation");
    nav.classList.remove("open");
  };
  menuButton.addEventListener("click", () => {
    menuButton.setAttribute("aria-label", nav.classList.contains("open") ? "Close navigation" : "Open navigation");
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && nav.classList.contains("open")) {
      closeMobileMenu();
      menuButton.focus();
    }
  });
  document.addEventListener("click", event => {
    if (nav.classList.contains("open") && !nav.contains(event.target) && !menuButton.contains(event.target)) closeMobileMenu();
  });
  window.matchMedia("(min-width: 1051px)").addEventListener?.("change", event => {
    if (event.matches) closeMobileMenu();
  });

  const navTargets = [...nav.querySelectorAll('a[href^="#"]')]
    .map(link => ({ link, target: document.querySelector(link.getAttribute("href")) }))
    .filter(item => item.target);
  let navTicking = false;
  const updateActiveNav = () => {
    const headerOffset = document.querySelector(".site-header").offsetHeight + 72;
    const position = window.scrollY + headerOffset;
    let current = null;
    navTargets.forEach(item => {
      if (item.target.offsetTop <= position) current = item;
    });
    navTargets.forEach(item => {
      const active = item === current;
      item.link.classList.toggle("active", active);
      if (active) item.link.setAttribute("aria-current", "location");
      else item.link.removeAttribute("aria-current");
    });
    const activeIndex = Math.max(0, navTargets.indexOf(current));
    const routeProgress = navTargets.length > 1 ? activeIndex / (navTargets.length - 1) : 0;
    nav.style.setProperty("--route-progress", routeProgress.toFixed(2));
    navTicking = false;
  };
  const queueActiveNavUpdate = () => {
    if (!navTicking) {
      navTicking = true;
      window.requestAnimationFrame(updateActiveNav);
    }
  };
  window.addEventListener("scroll", queueActiveNavUpdate, { passive: true });
  window.addEventListener("resize", queueActiveNavUpdate);

  const scrollToHash = (hash = window.location.hash) => {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (!hash || hash === "#top") {
      window.scrollTo({ top: 0, behavior });
      return;
    }
    const target = document.querySelector(hash);
    if (target) target.scrollIntoView({ behavior, block: "start" });
  };

  document.querySelectorAll('a[href^="#"]').forEach(link => link.addEventListener("click", event => {
    const hash = link.getAttribute("href");
    if (!hash || !document.querySelector(hash === "#top" ? "#top" : hash)) return;
    event.preventDefault();
    if (window.location.hash !== hash) history.pushState(null, "", hash);
    scrollToHash(hash);
  }));

  window.addEventListener("hashchange", () => scrollToHash());
  window.addEventListener("load", () => {
    if (window.location.hash) window.setTimeout(() => scrollToHash(), 80);
    updateActiveNav();
  });

  renderCollaborations();

  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08, rootMargin: "0px 0px -35px" });

  document.querySelectorAll(".reveal").forEach(element => revealObserver.observe(element));
  document.querySelector("#year").textContent = new Date().getFullYear();
  enableDepthCards();
  updateScholarMetrics();
  // Recheck hourly in visible tabs; also refresh whenever a hidden tab resumes.
  window.setInterval(() => {
    if (!document.hidden) updateScholarMetrics();
  }, 60 * 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateScholarMetrics();
  });
  updateVisitorCount();
  updateDropdownOptions();
  updateFilterCounts();
  render();
})();

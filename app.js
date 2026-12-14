(function () {
  "use strict";

  const DB = {
    routes: Array.isArray(window.VMC_ROUTES) ? window.VMC_ROUTES : [],
    translations: window.VMC_TRANSLATIONS || {}
  };

  const routes = DB.routes;
  const stops = [...new Set(routes.flatMap(r => r.stops || []))];

  const state = {
    lang: localStorage.getItem("vmc-lang") || "en",
    mode: "fromto",
    filter: "all",
    selectedRoute: routes[0] || null,
    displayedRoutes: routes,
    mapStart: -1,
    mapEnd: -1,
    reversed: false,
    showAllLabels: false,
    activeSuggestionIdx: -1,
    activeInput: null,
    chatHistoryKey: "vmc-nova-chat-history-v2"
  };

  const $ = id => document.getElementById(id);
  const t = k => DB.translations[state.lang]?.[k] ?? DB.translations.en?.[k] ?? k;

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, m => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[m]));
  }

  function norm(s) {
    return String(s ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "")
      .trim();
  }

  function foldText(s) {
    return String(s ?? "")
      .toLocaleLowerCase()
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}]+/gu, "")
      .trim();
  }

  function stopText(s) {
    return state.lang === "en" ? s : (DB.translations.stopNames?.[s]?.[state.lang] || s);
  }

  function isEbus(route) {
    return Boolean(route && (route.ac === true || /ebus/i.test(route.type || "")));
  }

  // Index which routes serve each stop
  const stopRoutesMap = new Map();
  for (const r of routes) {
    for (const s of r.stops || []) {
      if (!stopRoutesMap.has(s)) stopRoutesMap.set(s, []);
      stopRoutesMap.get(s).push(r);
    }
  }

  // Same-stop terminal aliases used for direct route matching
  const directHubGroups = [
    ["Sayajigunj (Jan Mahel)", "Sayajigunj"],
    ["Kalaghoda Circle", "Kalaghoda"],
    ["Fatehgunj", "Fatehgunj Post Office"],
    ["Chhani Jakat Naka", "Chhani Jakatnaka Circle"],
    ["Abhilasha Circle", "Abhilasha"],
    ["Chanakya Puri Circle", "Chanakyapuri"],
    ["Por GIDC", "Por G.I.D.C."],
    ["Lalbagh Bridge", "Lalbagh SRP"],
    ["Kirti Stambh", "Kirti Stambh Three Roads"]
  ];
  const directHubLookup = new Map();
  directHubGroups.forEach((group, idx) => {
    group.forEach(name => directHubLookup.set(name, idx));
  });

  function directEquivalent(a, b) {
    if (a === b) return true;
    const ga = directHubLookup.get(a);
    const gb = directHubLookup.get(b);
    return ga !== undefined && ga === gb;
  }

  // Interchange hub equivalence (helps 1-transfer routing connect adjacent hub stops)
  const hubGroups = [
    ["Station", "Sayajigunj (Jan Mahel)", "Sayajigunj"],
    ...directHubGroups.slice(1)
  ];
  const hubLookup = new Map();
  hubGroups.forEach((group, idx) => {
    group.forEach(name => hubLookup.set(name, idx));
  });

  function stopsEquivalent(a, b) {
    if (a === b) return true;
    const ga = hubLookup.get(a);
    const gb = hubLookup.get(b);
    return ga !== undefined && ga === gb;
  }

  const aliases = {
    station: "Station",
    railwaystation: "Station",
    janmahal: "Sayajigunj (Jan Mahel)",
    janmahel: "Sayajigunj (Jan Mahel)",
    kalaghoda: "Kalaghoda Circle",
    kalaghodacircle: "Kalaghoda Circle",
    ktstambh: "Kirti Stambh",
    ktstamb: "Kirti Stambh",
    kirtistambh: "Kirti Stambh",
    ayappaground: "Ayappa Ground / Samras Boys Hostel",
    ayyappaground: "Ayappa Ground / Samras Boys Hostel",
    samrasboyshostel: "Ayappa Ground / Samras Boys Hostel",
    fatehganj: "Fatehgunj",
    fatehgunj: "Fatehgunj",
    deluxe: "Delux",
    delux: "Delux",
    abhilasha: "Abhilasha Circle",
    chanakyapuri: "Chanakya Puri Circle",
    sama: "Dumad / Sama Village",
    samavillage: "Dumad / Sama Village",
    varni: "Harni",
    varnivillage: "Harni",
    lalbagh: "Lalbagh Bridge",
    policehq: "Gujarat Police Station of Vadodara",
    ajwa: "Ajwa (Ajwa Garden)",
    ajwagarden: "Ajwa (Ajwa Garden)",
    sindhrot: "Sindhrot Bridge",
    padra: "Padra",
    ranoli: "Ranoli",
    nandesari: "Nandesari Chokdi",
    manjusar: "Manjusar GIDC Gate",
    por: "Por GIDC",
    porgidc: "Por GIDC",
    makarpura: "Makarpura Bus Depot",
    gotri: "Gotri Lake",
    gmers: "GMERS Hospital",
    airport: "Airport Circle"
  };

  function similarity(a, b) {
    const x = norm(a);
    const y = norm(b);
    const fx = foldText(a);
    const fy = foldText(b);
    if (!fx || !fy) return 0;
    if (x && y && (x === y || x.includes(y) || y.includes(x))) return x === y ? 1 : 0.94;
    if (fx === fy) return 1;
    if (fx.includes(fy) || fy.includes(fx)) return 0.94;
    const xa = String(a).toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const ya = String(b).toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (!xa.length || !ya.length) return 0;
    const lev = (p, q) => {
      const d = Array.from({ length: p.length + 1 }, (_, i) => i);
      for (let j = 1; j <= q.length; j++) {
        let prev = d[0];
        d[0] = j;
        for (let i = 1; i <= p.length; i++) {
          const old = d[i];
          d[i] = Math.min(d[i] + 1, d[i - 1] + 1, prev + (p[i - 1] === q[j - 1] ? 0 : 1));
          prev = old;
        }
      }
      return d[p.length];
    };
    let matched = 0;
    for (const token of xa) {
      let best = 0;
      for (const target of ya) {
        if (token === target || token.startsWith(target) || target.startsWith(token)) best = 1;
        else if (Math.max(token.length, target.length) >= 4) {
          best = Math.max(best, 1 - lev(token, target) / Math.max(token.length, target.length));
        }
      }
      matched += best;
    }
    return matched / Math.max(1, xa.length);
  }

  function canonicalStop(value) {
    const q = String(value || "").trim();
    const n = norm(q);
    if (!n) return "";
    for (const s of stops) {
      if (norm(s) === n) return s;
    }
    const fn = foldText(q);
    for (const s of stops) {
      const sn = DB.translations.stopNames?.[s];
      if (sn && Object.values(sn).some(v => foldText(v) === fn)) return s;
    }
    if (aliases[n] && stops.includes(aliases[n])) return aliases[n];
    let best = { s: "", score: 0 };
    for (const s of stops) {
      const score = similarity(q, s);
      if (score > best.score) best = { s, score };
    }
    return best.score >= 0.82 ? best.s : "";
  }

  function busFrequency(route) {
    const n = Array.isArray(route?.stops) ? route.stops.length : 0;
    if (n <= 5) return 30;
    if (n <= 9) return 45;
    if (n <= 15) return 60;
    return 75;
  }

  function busTiming(route) {
    if (!route) return { frequency: 60, next: 15 };
    const frequency = busFrequency(route);
    const key = `vmc-next-bus-${route.id}`;
    let next = Number(sessionStorage.getItem(key));
    if (!Number.isFinite(next) || next < 1 || next >= frequency) {
      next = Math.max(2, Math.floor(Math.random() * (frequency - 1)));
      try { sessionStorage.setItem(key, String(next)); } catch (e) {}
    }
    return { frequency, next };
  }

  function fareFor(km) {
    return km <= 3 ? 5 : 5 + Math.ceil((km - 3) / 1.5) * 2;
  }

  function estTravelMinutes(km, stopSpan, route) {
    if (!Number.isFinite(km) || km <= 0) return Math.max(4, stopSpan * 3);
    const avgKmh = isEbus(route) ? 22 : 19;
    return Math.max(4, Math.round((km / avgKmh) * 60 + stopSpan * 0.6));
  }

  function routeMatches(from, to) {
    const a = canonicalStop(from);
    const b = canonicalStop(to);
    if (!a || !b || directEquivalent(a, b)) return [];
    return routes
      .map(r => {
        let ai = r.stops.indexOf(a);
        if (ai < 0) ai = r.stops.findIndex(s => directEquivalent(s, a));
        let bi = r.stops.indexOf(b);
        if (bi < 0) bi = r.stops.findIndex(s => directEquivalent(s, b));
        return { r, ai, bi };
      })
      .filter(x => x.ai >= 0 && x.bi >= 0 && x.ai !== x.bi)
      .sort((x, y) => {
        const exactX = (x.r.stops[x.ai] === a ? 1 : 0) + (x.r.stops[x.bi] === b ? 1 : 0);
        const exactY = (y.r.stops[y.ai] === a ? 1 : 0) + (y.r.stops[y.bi] === b ? 1 : 0);
        return exactY - exactX || Math.abs(x.bi - x.ai) - Math.abs(y.bi - y.ai);
      });
  }

  function isStationHub(stopName) {
    return stopsEquivalent(stopName, "Station");
  }

  function transferMatches(from, to) {
    const a = canonicalStop(from);
    const b = canonicalStop(to);
    if (!a || !b || directEquivalent(a, b)) return [];
    const findIdx = (r, target) => {
      const exact = r.stops.indexOf(target);
      return exact >= 0 ? exact : r.stops.findIndex(s => directEquivalent(s, target));
    };
    const fromRoutes = routes.filter(r => findIdx(r, a) >= 0);
    const toRoutes = routes.filter(r => findIdx(r, b) >= 0);
    const candidates = [];

    for (const r1 of fromRoutes) {
      const i1 = findIdx(r1, a);
      for (const r2 of toRoutes) {
        if (r1.id === r2.id) continue;
        const i2 = findIdx(r2, b);
        for (let h1 = 0; h1 < r1.stops.length; h1++) {
          if (h1 === i1) continue;
          const hub1 = r1.stops[h1];
          for (let h2 = 0; h2 < r2.stops.length; h2++) {
            if (h2 === i2) continue;
            const hub2 = r2.stops[h2];
            if (!stopsEquivalent(hub1, hub2)) continue;
            const leg1Stops = Math.abs(h1 - i1);
            const leg2Stops = Math.abs(i2 - h2);
            const stationHub = isStationHub(hub1) && isStationHub(hub2);
            const r1Terminal = h1 === 0 || h1 === r1.stops.length - 1;
            const r2Terminal = h2 === 0 || h2 === r2.stops.length - 1;
            let score = leg1Stops + leg2Stops + (hub1 === hub2 ? 0 : 1);
            if (stationHub) {
              score -= 8;
              if (r1Terminal && r2Terminal) score -= 4;
            }
            candidates.push({
              r1, i1, h1, hub1,
              r2, h2, i2, hub2,
              stationHub,
              totalStops: leg1Stops + leg2Stops,
              score
            });
          }
        }
      }
    }

    candidates.sort((x, y) => x.score - y.score || x.totalStops - y.totalStops);
    const results = [];
    const seen = new Set();
    for (const c of candidates) {
      const key = `${c.r1.id}->${c.r2.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push(c);
        if (results.length >= 4) break;
      }
    }
    return results;
  }

  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function renderText() {
    $("brand").textContent = t("brand");
    $("tag").textContent = t("tag");
    $("liveNetworkLabel").textContent = t("liveNetwork");
    $("hero").textContent = t("hero");
    $("sub").textContent = t("sub");
    $("statRoutes").textContent = String(routes.length);
    $("statStops").textContent = String(stops.length);
    $("statEbuses").textContent = String(routes.filter(isEbus).length);
    $("statRoutesLabel").textContent = t("routesCount");
    $("statStopsLabel").textContent = t("stopsCount");
    $("statEbusesLabel").textContent = t("eBusFleet");
    $("popularTripsLabel").textContent = t("popularTrips");

    $("mFromTo").textContent = t("fromTo");
    $("mBus").textContent = t("busNo");
    $("mRoute").textContent = t("route");
    $("mNearby").textContent = t("nearby");

    $("available").textContent = t("available");
    $("filterAll").textContent = `${t("allBuses")} (${routes.length})`;
    $("filterEbus").textContent = `⚡ ${t("pmEbus")} (${routes.filter(isEbus).length})`;
    $("filterNonAc").textContent = `🚌 ${t("oldNonAc")} (${routes.filter(r => !isEbus(r)).length})`;

    $("fareTitle").textContent = t("fareTitle");
    $("distanceLabel").textContent = t("distance");
    $("estTimeLabel").textContent = t("estTime");
    $("fareLabel").textContent = t("fare");
    $("fareRuleText").textContent = t("fareRule");
    $("timelineHint").textContent = t("clickStopHint");
    $("reverseDirBtn").textContent = state.reversed ? `⇄ ${t("forwardRoute")}` : `⇄ ${t("reverseRoute")}`;

    $("smart").textContent = t("smart");
    $("smartSub").textContent = t("smartSub");
    $("timelineCard").textContent = t("stopTimeline");
    $("timelineSub").textContent = t("timeline");
    $("fareCard").textContent = t("fareRules");
    $("fareRuleCard").textContent = t("fareRule");

    $("botLauncherText").textContent = t("ai");
    $("sendChat").textContent = t("send");
    $("chatInput").placeholder = t("chatPlaceholder");
    $("novaBusTitle").textContent = "🚌 " + t("selectBus");
    $("novaBusBack").textContent = t("back");
    $("transit").textContent = t("transit");

    $("mapTitle").textContent = "🗺️ " + t("mapTitle");
    $("mapSub").textContent = t("mapSub");
    $("mapFitBtn").textContent = "⛶ " + t("fitRoute");
    $("mapLabelsBtn").textContent = state.showAllLabels ? "🏷️ " + t("hideLabels") : "🏷️ " + t("showAllLabels");
    $("mapLabelsBtn").classList.toggle("is-active", state.showAllLabels);
    $("mapLocateBtn").textContent = "📍 " + t("myLocation");
    $("nearbyBtn").textContent = "🧭 " + t("nearbyStops");

    $("theme").setAttribute("aria-label", t("theme"));
    $("lang").setAttribute("aria-label", t("language"));
    $("lang").options[0].text = "🌐 " + t("english");
    $("lang").options[1].text = "🌐 " + t("gujarati");
    $("lang").options[2].text = "🌐 " + t("hindi");
    document.documentElement.lang = state.lang;
    document.title = `${t("brand")} — ${t("tag")}`;
  }

  function renderPopularTrips() {
    const trips = [
      { from: "Station", to: "Por GIDC" },
      { from: "Ayappa Ground / Samras Boys Hostel", to: "Kirti Stambh" },
      { from: "Station", to: "Waghodia Road" },
      { from: "Sayajigunj (Jan Mahel)", to: "Ajwa (Ajwa Garden)" },
      { from: "Station", to: "Radhe Residency" }
    ];
    $("popularTrips").innerHTML = trips
      .map((tr, i) => `<button type="button" class="quick-chip" data-trip="${i}">${esc(stopText(tr.from))} → ${esc(stopText(tr.to))}</button>`)
      .join("");
    $("popularTrips").querySelectorAll("[data-trip]").forEach(btn => {
      btn.addEventListener("click", () => {
        const trip = trips[Number(btn.dataset.trip)];
        if (!trip) return;
        setMode("fromto", false);
        $("from").value = stopText(trip.from);
        $("from").dataset.canonical = trip.from;
        $("to").value = stopText(trip.to);
        $("to").dataset.canonical = trip.to;
        performSearch();
      });
    });
  }

  function renderInputs() {
    const area = $("searchArea");
    if (state.mode === "fromto") {
      area.classList.remove("single-input");
      area.innerHTML = `
        <div class="field">
          <span class="field-icon" aria-hidden="true">🟢</span>
          <input id="from" autocomplete="off" placeholder="${esc(t("from"))}">
        </div>
        <button id="swapBtn" type="button" class="swap-btn" title="${esc(t("swapStops"))}" aria-label="${esc(t("swapStops"))}">⇅</button>
        <div class="field">
          <span class="field-icon" aria-hidden="true">🔴</span>
          <input id="to" autocomplete="off" placeholder="${esc(t("to"))}">
        </div>
        <button id="searchBtn" type="button" class="searchbtn">${esc(t("search"))}</button>`;
    } else {
      area.classList.add("single-input");
      const ph = state.mode === "bus" ? t("busPlaceholder") : state.mode === "route" ? t("routePlaceholder") : t("nearbyPlaceholder");
      const icon = state.mode === "bus" ? "🚌" : state.mode === "route" ? "🛣️" : "📍";
      area.innerHTML = `
        <div class="field">
          <span class="field-icon" aria-hidden="true">${icon}</span>
          <input id="from" inputmode="text" autocomplete="off" placeholder="${esc(ph)}">
        </div>
        <button id="searchBtn" type="button" class="searchbtn">${esc(t("search"))}</button>`;
    }
    bindSearch();
  }

  function hideSuggestions() {
    state.activeSuggestionIdx = -1;
    $("suggestions").classList.add("hidden");
    $("suggestions").innerHTML = "";
  }

  function setMode(mode, resetList = true) {
    state.mode = mode;
    document.querySelectorAll(".mode").forEach(b => {
      const active = b.dataset.mode === mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    hideSuggestions();
    renderInputs();
    $("transferSection").classList.add("hidden");
    $("transferSection").innerHTML = "";
    if (resetList) {
      if (mode === "nearby") {
        $("busList").innerHTML = `<div class="meta" style="padding:12px">${esc(t("nearbyHint"))}</div>`;
      } else {
        renderList(routes);
      }
    }
  }

  function applySuggestion(btn, input) {
    if (!btn || !input) return;
    if (btn.dataset.bus) {
      input.value = btn.dataset.bus;
    } else if (btn.dataset.stop) {
      input.value = stopText(btn.dataset.stop);
      input.dataset.canonical = btn.dataset.stop;
    }
    hideSuggestions();
    input.focus({ preventScroll: true });
    if (state.mode !== "fromto" || ($("from")?.value.trim() && $("to")?.value.trim())) {
      performSearch();
    }
  }

  function showSuggestions(input) {
    state.activeInput = input;
    state.activeSuggestionIdx = -1;
    const q = input.value.trim();
    if (!q) {
      hideSuggestions();
      return;
    }
    const panel = $("suggestions");

    if (state.mode === "bus") {
      const list = routes
        .map(r => ({ r, score: Math.max(similarity(q, r.number), similarity(q, `${r.number} ${r.from} ${r.to}`)) }))
        .filter(x => x.score >= 0.35 || norm(x.r.number).startsWith(norm(q)))
        .sort((a, b) => {
          const ap = norm(a.r.number).startsWith(norm(q)) ? 1 : 0;
          const bp = norm(b.r.number).startsWith(norm(q)) ? 1 : 0;
          return bp - ap || b.score - a.score;
        })
        .slice(0, 8);
      if (!list.length) { hideSuggestions(); return; }
      panel.innerHTML = list.map(x => `
        <button type="button" class="suggestion" role="option" data-bus="${esc(x.r.number)}">
          <span class="suggestion-icon">${isEbus(x.r) ? "⚡" : "🚌"}</span>
          <span class="suggestion-main">
            <b>${esc(t("busNo"))} ${esc(x.r.number)}</b>
            <small>${esc(stopText(x.r.from))} → ${esc(stopText(x.r.to))} · ${x.r.stops.length} ${esc(t("stops"))}</small>
          </span>
          <span class="suggestion-badges">
            <span class="mini-bus-tag ${isEbus(x.r) ? "ebus" : ""}">${esc(x.r.type)}</span>
          </span>
        </button>`).join("");
      panel.classList.remove("hidden");
      panel.querySelectorAll("[data-bus]").forEach(btn => {
        btn.addEventListener("mousedown", e => { e.preventDefault(); applySuggestion(btn, input); });
      });
      return;
    }

    const list = stops
      .map(s => ({ s, score: Math.max(similarity(q, s), similarity(q, DB.translations.stopNames?.[s]?.[state.lang] || "")) }))
      .filter(x => x.score >= 0.35)
      .sort((a, b) => b.score - a.score)
      .slice(0, 7);
    if (!list.length) { hideSuggestions(); return; }

    panel.innerHTML = list.map(x => {
      const serving = stopRoutesMap.get(x.s) || [];
      const badges = serving.slice(0, 4).map(r =>
        `<span class="mini-bus-tag ${isEbus(r) ? "ebus" : ""}">${esc(r.number)}</span>`
      ).join("") + (serving.length > 4 ? `<span class="mini-bus-tag">+${serving.length - 4}</span>` : "");
      return `
        <button type="button" class="suggestion" role="option" data-stop="${esc(x.s)}">
          <span class="suggestion-icon">📍</span>
          <span class="suggestion-main">
            <b>${esc(stopText(x.s))}</b>
            <small>${state.lang !== "en" ? esc(x.s) : esc(t("stop"))}</small>
          </span>
          <span class="suggestion-badges">${badges}</span>
        </button>`;
    }).join("");

    panel.classList.remove("hidden");
    panel.querySelectorAll("[data-stop]").forEach(btn => {
      btn.addEventListener("mousedown", e => { e.preventDefault(); applySuggestion(btn, input); });
    });
  }

  function bindSearch() {
    const f = $("from");
    const to = $("to");
    [f, to].filter(Boolean).forEach(input => {
      input.addEventListener("input", () => {
        delete input.dataset.canonical;
        showSuggestions(input);
      });
      input.addEventListener("focus", () => showSuggestions(input));
      input.addEventListener("blur", () => setTimeout(hideSuggestions, 160));
      input.addEventListener("keydown", e => {
        const items = [...$("suggestions").querySelectorAll(".suggestion")];
        if (e.key === "ArrowDown" && items.length) {
          e.preventDefault();
          state.activeSuggestionIdx = (state.activeSuggestionIdx + 1) % items.length;
          items.forEach((el, i) => el.classList.toggle("is-active", i === state.activeSuggestionIdx));
          items[state.activeSuggestionIdx].scrollIntoView({ block: "nearest" });
          return;
        }
        if (e.key === "ArrowUp" && items.length) {
          e.preventDefault();
          state.activeSuggestionIdx = (state.activeSuggestionIdx - 1 + items.length) % items.length;
          items.forEach((el, i) => el.classList.toggle("is-active", i === state.activeSuggestionIdx));
          items[state.activeSuggestionIdx].scrollIntoView({ block: "nearest" });
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (state.activeSuggestionIdx >= 0 && items[state.activeSuggestionIdx]) {
            applySuggestion(items[state.activeSuggestionIdx], input);
          } else {
            hideSuggestions();
            performSearch();
          }
          return;
        }
        if (e.key === "Escape") hideSuggestions();
      });
    });

    if ($("swapBtn")) {
      $("swapBtn").addEventListener("click", () => {
        const a = $("from");
        const b = $("to");
        if (!a || !b) return;
        const tmpVal = a.value;
        const tmpCan = a.dataset.canonical || "";
        a.value = b.value;
        if (b.dataset.canonical) a.dataset.canonical = b.dataset.canonical;
        else delete a.dataset.canonical;
        b.value = tmpVal;
        if (tmpCan) b.dataset.canonical = tmpCan;
        else delete b.dataset.canonical;
        if (a.value.trim() && b.value.trim()) performSearch();
      });
    }

    $("searchBtn").addEventListener("click", e => {
      e.preventDefault();
      hideSuggestions();
      performSearch();
    });
  }

  const VADODARA_PLACES = {
    "lakshmi vilas palace": [22.2939, 73.1917],
    "laxmi vilas palace": [22.2939, 73.1917],
    "ms university": [22.3133, 73.1865],
    "maharaja sayajirao university": [22.3133, 73.1865],
    "sayaji baug": [22.3125, 73.1895],
    "kamati baug": [22.3125, 73.1895],
    "kamatibaug": [22.3125, 73.1895],
    "sursagar lake": [22.3005, 73.2044],
    "sursagar": [22.3005, 73.2044],
    "inorbit mall": [22.3220, 73.1658],
    "vadodara central bus stand": [22.3095, 73.1812],
    "gsrtc bus stand": [22.3095, 73.1812],
    "vadodara railway station": [22.3105, 73.1808],
    "vadodara junction": [22.3105, 73.1808],
    "kirti mandir": [22.2965, 73.1945],
    "baroda museum": [22.3128, 73.1892],
    "eme temple": [22.3282, 73.1912],
    "vadodara airport": [22.3362, 73.2263],
    "harni airport": [22.3362, 73.2263],
    "seven seas mall": [22.3168, 73.1932],
    "centre square mall": [22.3182, 73.1732],
    "taksh galaxy mall": [22.3008, 73.2368],
    "baps swaminarayan mandir atladara": [22.2738, 73.1538],
    "iskon temple": [22.3092, 73.1562],
    "iskcon temple": [22.3092, 73.1562],
    "dandia bazar": [22.2978, 73.1985],
    "karelibaug": [22.3175, 73.2015],
    "nizampura": [22.3270, 73.1820],
    "chhani": [22.3410, 73.1680],
    "sama": [22.3345, 73.2045],
    "makarpura": [22.2590, 73.1960],
    "gotri": [22.3128, 73.1490],
    "ellora park": [22.3195, 73.1630],
    "tandalja": [22.2885, 73.1565],
    "bhayli": [22.2898, 73.1380],
    "bhaili": [22.2898, 73.1380],
    "vasna road": [22.3015, 73.1510],
    "nava yard": [22.3210, 73.1800]
  };

  function inVadodaraBounds(lat, lon) {
    return lat >= 22.10 && lat <= 22.45 && lon >= 73.05 && lon <= 73.35;
  }

  async function geocodePlaceInVadodara(query) {
    const qNorm = norm(query);
    if (!qNorm) return null;
    for (const [k, coords] of Object.entries(VADODARA_PLACES)) {
      if (norm(k) === qNorm || similarity(query, k) >= 0.88) {
        return { lat: coords[0], lon: coords[1], label: query };
      }
    }
    const fetchWithTimeout = async url => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        return res.ok ? await res.json() : null;
      } catch (e) {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };
    const nom = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query + ", Vadodara, Gujarat, India")}&limit=3`
    );
    if (Array.isArray(nom)) {
      for (const item of nom) {
        const lat = Number(item.lat);
        const lon = Number(item.lon);
        if (inVadodaraBounds(lat, lon)) return { lat, lon, label: item.display_name || query };
      }
    }
    const ph = await fetchWithTimeout(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query + " Vadodara")}&limit=3`
    );
    if (ph && Array.isArray(ph.features)) {
      for (const f of ph.features) {
        const [lon, lat] = f.geometry?.coordinates || [];
        if (Number.isFinite(lat) && Number.isFinite(lon) && inVadodaraBounds(lat, lon)) {
          return { lat, lon, label: f.properties?.name || query };
        }
      }
    }
    return null;
  }

  async function resolveStopOrNearby(raw) {
    const q = String(raw || "").trim();
    if (!q) return { canonical: "" };
    const direct = canonicalStop(q);
    if (direct) return { canonical: direct };

    const geo = await geocodePlaceInVadodara(q);
    if (!geo) return { canonical: "", notWithin500m: { query: q } };

    const [nearest] = nearestStops(geo.lat, geo.lon, 1);
    if (!nearest) return { canonical: "", notWithin500m: { query: q } };
    const meters = Math.round(nearest.d * 1000);
    if (meters <= 500) {
      return {
        canonical: nearest.s,
        resolvedFromPlace: { query: q, stop: nearest.s, meters, lat: geo.lat, lon: geo.lon }
      };
    }
    return {
      canonical: "",
      notWithin500m: { query: q, nearest: nearest.s, meters, lat: geo.lat, lon: geo.lon }
    };
  }

  function formatTemplate(str, vars) {
    return String(str || "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));
  }

  function renderNearbyHintHtml(hints) {
    if (!hints.length) return "";
    return hints.map(h => {
      const msg = formatTemplate(t("nearest500mFound"), {
        place: h.query,
        stop: stopText(h.stop),
        meters: h.meters
      });
      const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.lat + "," + h.lon)}`;
      return `
        <div class="transfer-section is-nearby-hint">
          <div class="transfer-title">📍 ${esc(msg)}</div>
          <a class="gmaps-link" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer">🗺️ Google Maps</a>
        </div>`;
    }).join("");
  }

  function renderTransferStatus(kind, contentHtml, hints = []) {
    const box = $("transferSection");
    box.className = "transfer-section" + (kind ? ` ${kind}` : "");
    box.classList.remove("hidden");
    box.innerHTML = renderNearbyHintHtml(hints) + contentHtml;
  }

  function renderTransfers(transfers, fromRaw, toRaw, hints = []) {
    const box = $("transferSection");
    if (!transfers.length) {
      box.className = "transfer-section hidden";
      box.innerHTML = "";
      return;
    }
    const fromLabel = stopText(canonicalStop(fromRaw) || fromRaw);
    const toLabel = stopText(canonicalStop(toRaw) || toRaw);
    const primary = transfers[0];
    const explain = formatTemplate(t("noDirectExplain"), {
      from: fromLabel,
      to: toLabel,
      bus1: primary.r1.number,
      hub: stopText(primary.hub1),
      bus2: primary.r2.number,
      hub2: stopText(primary.hub2)
    });

    box.className = "transfer-section";
    box.classList.remove("hidden");
    box.innerHTML = `
      ${renderNearbyHintHtml(hints)}
      <div class="transfer-title">🔀 ${esc(t("noDirectTransferTitle"))}: ${esc(fromLabel)} → ${esc(toLabel)}</div>
      <p class="transfer-explain">${esc(explain)}</p>
      ${transfers.map((tr, idx) => `
        <div class="transfer-card">
          <div><strong>${esc(t("transferAt"))} ${esc(stopText(tr.hub1))}${tr.hub1 !== tr.hub2 ? ` / ${esc(stopText(tr.hub2))}` : ""}</strong> · ${tr.totalStops} ${esc(t("stops"))}</div>
          <div class="transfer-legs">
            <button type="button" class="transfer-leg-btn" data-tidx="${idx}" data-leg="1">${esc(t("step1Take"))} ${esc(tr.r1.number)}: ${esc(stopText(tr.r1.stops[tr.i1]))} → ${esc(stopText(tr.hub1))}</button>
            <button type="button" class="transfer-leg-btn" data-tidx="${idx}" data-leg="2">${esc(t("step2Take"))} ${esc(tr.r2.number)}: ${esc(stopText(tr.hub2))} → ${esc(stopText(tr.r2.stops[tr.i2]))}</button>
          </div>
        </div>
      `).join("")}`;

    box.querySelectorAll("[data-tidx]").forEach(btn => {
      btn.addEventListener("click", () => {
        const tr = transfers[Number(btn.dataset.tidx)];
        if (!tr) return;
        if (btn.dataset.leg === "1") {
          selectRoute(tr.r1.id, true, tr.i1, tr.h1);
        } else {
          selectRoute(tr.r2.id, true, tr.h2, tr.i2);
        }
      });
    });
  }

  function showNoBusBetween(fromLabel, toLabel, hints = []) {
    renderList([]);
    const msg = `${esc(t("noBusRunning"))} (${esc(fromLabel)} → ${esc(toLabel)})`;
    renderTransferStatus("is-empty", `<div class="transfer-title">🚫 ${msg}</div>`, hints);
    showSearchMessage(`<strong>🚫 ${esc(t("noBusRunning"))}</strong>`);
  }

  async function runPairSearch(fromRaw, toRaw) {
    const needsLookup = !canonicalStop(fromRaw) || !canonicalStop(toRaw);
    if (needsLookup) showSearchMessage(esc(t("searchingPlace")));

    const [resFrom, resTo] = await Promise.all([
      resolveStopOrNearby(fromRaw),
      resolveStopOrNearby(toRaw)
    ]);

    const hints = [];
    if (resFrom.resolvedFromPlace) hints.push(resFrom.resolvedFromPlace);
    if (resTo.resolvedFromPlace) hints.push(resTo.resolvedFromPlace);

    if (!resFrom.canonical || !resTo.canonical) {
      const missing = !resFrom.canonical ? resFrom.notWithin500m : resTo.notWithin500m;
      const msg = formatTemplate(t("noStopWithin500m"), { place: missing?.query || "" });
      renderList([]);
      renderTransferStatus("is-empty", `<div class="transfer-title">🚫 ${esc(msg)}</div>`, hints);
      showSearchMessage(`<strong>🚫 ${esc(msg)}</strong>`);
      focusResults();
      return;
    }

    const fromStop = resFrom.canonical;
    const toStop = resTo.canonical;
    const matches = routeMatches(fromStop, toStop);

    if (matches.length) {
      renderList(matches.map(x => x.r));
      renderTransferStatus(
        "is-direct",
        `<div class="transfer-title">✅ ${esc(t("directBusAvailable"))}: ${esc(stopText(fromStop))} → ${esc(stopText(toStop))}</div>`,
        hints
      );
      selectRoute(matches[0].r.id, false, matches[0].ai, matches[0].bi);
    } else {
      const transfers = transferMatches(fromStop, toStop);
      if (transfers.length) {
        const involved = [...new Map(transfers.flatMap(tr => [[tr.r1.id, tr.r1], [tr.r2.id, tr.r2]])).values()];
        renderList(involved);
        renderTransfers(transfers, fromStop, toStop, hints);
        selectRoute(transfers[0].r1.id, false, transfers[0].i1, transfers[0].h1);
      } else {
        showNoBusBetween(stopText(fromStop), stopText(toStop), hints);
      }
    }
    focusResults();
  }

  async function performSearch() {
    $("transferSection").className = "transfer-section hidden";
    $("transferSection").innerHTML = "";

    if (state.mode === "bus") {
      const q = norm($("from").value);
      if (!q) { renderList(routes); return; }
      const matches = routes.filter(r => norm(r.number) === q || norm(r.number).startsWith(q));
      renderList(matches);
      if (matches.length) selectRoute(matches[0].id, false, -1, -1);
      else showSearchMessage(t("noMatch"));
      focusResults();
      return;
    }

    if (state.mode === "route") {
      const raw = $("from").value.trim();
      if (!raw) { toast(t("askRoute")); return; }
      const exactBus = routes.find(r => norm(r.number) === norm(raw));
      if (exactBus) {
        renderList([exactBus]);
        selectRoute(exactBus.id, false, -1, -1);
        focusResults();
        return;
      }
      const parts = splitRouteQuery(raw);
      if (parts) {
        await runPairSearch(parts[0], parts[1]);
        return;
      }
      const preset = $("from").dataset.canonical;
      const res = preset ? { canonical: preset } : await resolveStopOrNearby(raw);
      if (!res.canonical) {
        const msg = formatTemplate(t("noStopWithin500m"), { place: raw });
        renderList([]);
        renderTransferStatus("is-empty", `<div class="transfer-title">🚫 ${esc(msg)}</div>`);
        showSearchMessage(`<strong>🚫 ${esc(msg)}</strong>`);
        focusResults();
        return;
      }
      const target = res.canonical;
      const hints = res.resolvedFromPlace ? [res.resolvedFromPlace] : [];
      const matches = routes.filter(r => r.stops.includes(target));
      renderList(matches);
      if (hints.length) {
        renderTransferStatus("is-direct", `<div class="transfer-title">✅ ${esc(stopText(target))} (${matches.length} ${esc(t("buses"))})</div>`, hints);
      }
      if (matches.length) {
        const idx = matches[0].stops.indexOf(target);
        selectRoute(matches[0].id, false, idx, idx);
      } else {
        showSearchMessage(t("noMatch"));
      }
      focusResults();
      return;
    }

    if (state.mode === "nearby") {
      const raw = $("from").value.trim();
      if (raw) {
        const preset = $("from").dataset.canonical;
        const res = preset ? { canonical: preset } : await resolveStopOrNearby(raw);
        if (!res.canonical) {
          const msg = formatTemplate(t("noStopWithin500m"), { place: raw });
          renderList([]);
          renderTransferStatus("is-empty", `<div class="transfer-title">🚫 ${esc(msg)}</div>`);
          showSearchMessage(`<strong>🚫 ${esc(msg)}</strong>`);
          focusResults();
          return;
        }
        const target = res.canonical;
        const hints = res.resolvedFromPlace ? [res.resolvedFromPlace] : [];
        const rs = routes.filter(r => r.stops.includes(target));
        renderList(rs);
        if (hints.length) {
          renderTransferStatus("is-direct", `<div class="transfer-title">✅ ${esc(stopText(target))} (${rs.length} ${esc(t("buses"))})</div>`, hints);
        }
        if (rs.length) {
          const r = rs[0];
          const i = r.stops.indexOf(target);
          selectRoute(r.id, false, i, i);
          focusResults();
        } else {
          showSearchMessage(t("noMatch"));
        }
      } else {
        window.vmcLocate?.();
      }
      return;
    }

    // fromto mode
    const fromEl = $("from");
    const toEl = $("to");
    const from = fromEl.dataset.canonical || fromEl.value.trim();
    const to = toEl.dataset.canonical || toEl.value.trim();
    if (!from && !to) {
      renderList(routes);
      if (routes.length) selectRoute(routes[0].id, false, -1, -1);
      return;
    }
    if (!from || !to) { toast(t("bothRequired")); return; }

    await runPairSearch(from, to);
  }

  function splitRouteQuery(raw) {
    const m = String(raw).match(/^(.+?)\s*(?:->|→|\bto\b|\bvia\b|થી|સુધી|से|तक)\s*(.+)$/i);
    return m ? [m[1].trim(), m[2].trim()] : null;
  }

  function showSearchMessage(html) {
    $("timeline").innerHTML = `<div class="meta" style="padding:10px">${html}</div>`;
  }

  function focusResults() {
    const panel = $("routePanel");
    const mapCard = $("mapCard");
    [panel, mapCard].forEach(el => {
      if (!el) return;
      el.classList.remove("result-focus");
      void el.offsetWidth;
      el.classList.add("result-focus");
    });
  }

  function applyFleetFilter(list) {
    if (state.filter === "ebus") return list.filter(isEbus);
    if (state.filter === "nonac") return list.filter(r => !isEbus(r));
    return list;
  }

  function renderList(list) {
    state.displayedRoutes = list;
    const filtered = applyFleetFilter(list);
    $("busCountBadge").textContent = String(filtered.length);
    $("resetSearchBtn")?.classList.toggle("hidden", list.length === routes.length);

    $("busList").innerHTML = filtered.length
      ? filtered.map(r => {
          const timing = busTiming(r);
          const ebus = isEbus(r);
          const selected = state.selectedRoute && state.selectedRoute.id === r.id;
          const dist = Array.isArray(r.distanceKm) ? `${r.distanceKm.at(-1)} km` : "";
          return `
            <article class="bus ${selected ? "selected" : ""}" data-route="${esc(r.id)}" tabindex="0">
              <div class="bushead">
                <div class="num ${ebus ? "is-ebus" : "is-nonac"}">${esc(r.number)}</div>
                <div class="bus-info">
                  <div class="bus-top-row">
                    <span class="fleet-pill ${ebus ? "ebus" : "nonac"}">${ebus ? "⚡ PM eBus" : "🚌 Non-AC"}</span>
                    <span class="meta">${r.stops.length} ${esc(t("stops"))}${dist ? ` · ${dist}` : ""}</span>
                  </div>
                  <h4>${esc(stopText(r.from))} ↔ ${esc(stopText(r.to))}</h4>
                  <div class="bus-timing-row">
                    <span>🕒 ${esc(t("frequency"))}: <strong>${timing.frequency} ${esc(t("minutes"))}</strong></span>
                    <span class="next-badge">~${timing.next} ${esc(t("minutes"))}</span>
                  </div>
                </div>
              </div>
            </article>`;
        }).join("")
      : `<div class="meta" style="padding:16px;text-align:center">${esc(t("noMatch"))}</div>`;

    $("busList").querySelectorAll("[data-route]").forEach(card => {
      const open = () => selectRoute(card.dataset.route, false, -1, -1);
      card.addEventListener("click", open);
      card.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  function renderRouteHeader(route) {
    if (!route) return;
    const ebus = isEbus(route);
    const timing = busTiming(route);
    const totalKm = Array.isArray(route.distanceKm) ? `${route.distanceKm.at(-1)} km` : "—";
    const hours = route.firstBus && route.lastBus ? `${route.firstBus} – ${route.lastBus}` : "06:00 – 22:00";
    const fromName = state.reversed ? stopText(route.to) : stopText(route.from);
    const toName = state.reversed ? stopText(route.from) : stopText(route.to);
    const corridorText = state.reversed
      ? `${stopText(route.to)} → ${stopText(route.from)}`
      : (route.corridor || `${stopText(route.from)} ↔ ${stopText(route.to)}`);

    $("routeHeader").innerHTML = `
      <div class="route-hero-top">
        <div class="route-hero-id">
          <div class="num ${ebus ? "is-ebus" : "is-nonac"}">${esc(route.number)}</div>
          <div class="route-hero-title">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px">
              <span class="fleet-pill ${ebus ? "ebus" : "nonac"}">${ebus ? `⚡ ${esc(t("acElectric"))}` : `🚌 ${esc(t("nonAcCity"))}`}</span>
              <span class="meta">${esc(route.type)}</span>
            </div>
            <h2>${esc(fromName)} → ${esc(toName)}</h2>
            <p>${esc(corridorText)}</p>
          </div>
        </div>
        <div class="route-actions">
          <button type="button" class="secondary-btn compact-btn" id="copyRouteBtn">📋 ${esc(t("copyRoute"))}</button>
          <button type="button" class="secondary-btn compact-btn primary-soft" id="jumpMapBtn">🗺️ ${esc(t("mapTitle"))}</button>
        </div>
      </div>

      <div class="route-stats-grid">
        <div class="route-stat"><span>${esc(t("stopsCount"))}</span><strong>${route.stops.length}</strong></div>
        <div class="route-stat"><span>${esc(t("distance"))}</span><strong>${esc(totalKm)}</strong></div>
        <div class="route-stat"><span>${esc(t("frequency"))}</span><strong>${timing.frequency} ${esc(t("minutes"))} (~${timing.next}m)</strong></div>
        <div class="route-stat"><span>${esc(t("operatingHours"))}</span><strong>${esc(hours)}</strong></div>
      </div>`;

    $("copyRouteBtn").onclick = () => {
      const summary = `VMC Bus ${route.number} (${route.type}): ${stopText(route.from)} ↔ ${stopText(route.to)} | ${route.stops.length} stops | ${totalKm} | Every ${timing.frequency} min`;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(summary).then(() => toast(t("copied"))).catch(() => toast(summary));
      } else {
        toast(summary);
      }
    };
    $("jumpMapBtn").onclick = () => {
      $("mapCard")?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
  }

  function selectRoute(id, scroll = true, ai = -1, bi = -1) {
    const route = routes.find(r => r.id === id);
    if (!route) return;
    state.selectedRoute = route;
    state.mapStart = ai;
    state.mapEnd = bi;
    state.reversed = ai >= 0 && bi >= 0 && ai > bi;

    $("busList").querySelectorAll(".bus").forEach(el => {
      el.classList.toggle("selected", el.dataset.route === route.id);
    });

    renderRouteHeader(route);
    $("reverseDirBtn").textContent = state.reversed ? `⇄ ${t("forwardRoute")}` : `⇄ ${t("reverseRoute")}`;
    renderTimeline();
    populateFare(ai, bi);
    window.vmcRenderMap?.();
    if (scroll) $("mapCard")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function orderedStopIndices(route) {
    const indices = route.stops.map((_, i) => i);
    return state.reversed ? indices.reverse() : indices;
  }

  function renderTimeline() {
    const r = state.selectedRoute;
    if (!r) return;
    const timing = busTiming(r);
    $("routeTitle").textContent = `${t("timeline")} · ${t("busNo")} ${r.number} · ${timing.frequency} ${t("minutes")}`;

    const hasSel = state.mapStart >= 0 && state.mapEnd >= 0;
    const minS = hasSel ? Math.min(state.mapStart, state.mapEnd) : -1;
    const maxS = hasSel ? Math.max(state.mapStart, state.mapEnd) : -1;
    const order = orderedStopIndices(r);
    const totalKm = Array.isArray(r.distanceKm) ? r.distanceKm.at(-1) : 0;

    $("timeline").innerHTML = order.map((idx, pos) => {
      const s = r.stops[idx];
      const inSegment = hasSel && idx >= minS && idx <= maxS;
      const isEndpoint = pos === 0 || pos === order.length - 1 || idx === state.mapStart || idx === state.mapEnd;
      const kmVal = Array.isArray(r.distanceKm) && r.distanceKm[idx] != null
        ? (state.reversed && Number.isFinite(totalKm) ? Math.max(0, totalKm - r.distanceKm[idx]) : r.distanceKm[idx])
        : null;
      const otherBuses = (stopRoutesMap.get(s) || []).filter(other => other.id !== r.id);
      const isStartPick = state.mapStart === idx;
      const isEndPick = state.mapEnd === idx && state.mapStart !== idx;

      return `
        <div class="stop ${inSegment ? "selected-stop" : ""} ${isEndpoint ? "is-endpoint" : ""}" data-stop-idx="${idx}">
          <span class="dot"></span>
          <div class="stop-body">
            <div class="stop-name-row">
              <b>${esc(stopText(s))}</b>
              ${pos === 0 ? `<span class="stop-tag">${esc(t("setStart"))}</span>` : ""}
              ${pos === order.length - 1 ? `<span class="stop-tag">${esc(t("setEnd"))}</span>` : ""}
              ${otherBuses.slice(0, 3).map(ob => `<span class="mini-bus-tag ${isEbus(ob) ? "ebus" : ""}">${esc(ob.number)}</span>`).join("")}
            </div>
            <div class="stop-sub">
              <span>#${pos + 1}</span>
              ${kmVal != null ? `<span>· ${kmVal.toFixed(2)} km</span>` : ""}
            </div>
          </div>
          <div class="stop-actions">
            <button type="button" class="stop-pick-btn ${isStartPick ? "active" : ""}" data-pick="from" data-idx="${idx}">${esc(t("setStart"))}</button>
            <button type="button" class="stop-pick-btn ${isEndPick ? "active" : ""}" data-pick="to" data-idx="${idx}">${esc(t("setEnd"))}</button>
          </div>
        </div>`;
    }).join("");

    $("timeline").querySelectorAll("[data-pick]").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        const idx = Number(btn.dataset.idx);
        if (btn.dataset.pick === "from") {
          $("fareFrom").value = String(idx);
          state.mapStart = idx;
          if (state.mapEnd < 0) state.mapEnd = idx;
        } else {
          $("fareTo").value = String(idx);
          state.mapEnd = idx;
          if (state.mapStart < 0) state.mapStart = 0;
        }
        updateFare(true);
      });
    });

    $("timeline").querySelectorAll(".stop[data-stop-idx]").forEach(row => {
      row.addEventListener("click", () => {
        const idx = Number(row.dataset.stopIdx);
        if (state.mapStart < 0 || (state.mapStart >= 0 && state.mapEnd >= 0 && state.mapStart !== state.mapEnd)) {
          state.mapStart = idx;
          state.mapEnd = idx;
          $("fareFrom").value = String(idx);
          $("fareTo").value = "";
        } else {
          state.mapEnd = idx;
          $("fareTo").value = String(idx);
        }
        updateFare(true);
      });
    });
  }

  function populateFare(ai = -1, bi = -1) {
    const r = state.selectedRoute;
    if (!r) return;
    const order = orderedStopIndices(r);
    const optionsHtml = order.map(idx => `<option value="${idx}">${esc(stopText(r.stops[idx]))}</option>`).join("");
    $("fareFrom").innerHTML = `<option value="">${esc(t("from"))}</option>${optionsHtml}`;
    $("fareTo").innerHTML = `<option value="">${esc(t("to"))}</option>${optionsHtml}`;
    if (ai >= 0) $("fareFrom").value = String(ai);
    if (bi >= 0) $("fareTo").value = String(bi);
    updateFare(false);
  }

  function updateFare(syncMap = true) {
    const r = state.selectedRoute;
    const a = $("fareFrom").value;
    const b = $("fareTo").value;

    if (syncMap) {
      state.mapStart = a === "" ? -1 : Number(a);
      state.mapEnd = b === "" ? (a === "" ? -1 : Number(a)) : Number(b);
      renderTimeline();
      window.vmcRenderMap?.();
    }

    if (!r || !Array.isArray(r.distanceKm) || a === "" || b === "" || a === b) {
      $("distance").textContent = "—";
      $("estTime").textContent = "—";
      $("fare").textContent = "—";
      return;
    }

    const ai = Number(a);
    const bi = Number(b);
    const km = Math.abs(Number(r.distanceKm[bi]) - Number(r.distanceKm[ai]));
    if (!Number.isFinite(km)) {
      $("distance").textContent = "—";
      $("estTime").textContent = "—";
      $("fare").textContent = "—";
      return;
    }

    const mins = estTravelMinutes(km, Math.abs(bi - ai), r);
    $("distance").textContent = `${km.toFixed(2)} km`;
    $("estTime").textContent = `~${mins} ${t("minutes")}`;
    $("fare").textContent = `₹${fareFor(km)}`;
  }

  $("fareFrom").addEventListener("change", () => updateFare(true));
  $("fareTo").addEventListener("change", () => updateFare(true));
  $("fareSwapBtn").addEventListener("click", () => {
    const a = $("fareFrom").value;
    const b = $("fareTo").value;
    $("fareFrom").value = b;
    $("fareTo").value = a;
    updateFare(true);
  });

  $("reverseDirBtn").addEventListener("click", () => {
    state.reversed = !state.reversed;
    $("reverseDirBtn").textContent = state.reversed ? `⇄ ${t("forwardRoute")}` : `⇄ ${t("reverseRoute")}`;
    renderRouteHeader(state.selectedRoute);
    renderTimeline();
    const curA = $("fareFrom").value;
    const curB = $("fareTo").value;
    populateFare(curA === "" ? -1 : Number(curA), curB === "" ? -1 : Number(curB));
  });

  // Fleet Filters & Reset
  $("resetSearchBtn")?.addEventListener("click", () => {
    if ($("from")) { $("from").value = ""; delete $("from").dataset.canonical; }
    if ($("to")) { $("to").value = ""; delete $("to").dataset.canonical; }
    $("transferSection").classList.add("hidden");
    $("transferSection").innerHTML = "";
    state.filter = "all";
    document.querySelectorAll("[data-filter]").forEach(b => b.classList.toggle("active", b.dataset.filter === "all"));
    renderList(routes);
    if (routes.length) selectRoute(routes[0].id, false, -1, -1);
  });

  document.querySelectorAll("[data-filter]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach(b => b.classList.toggle("active", b === btn));
      renderList(state.displayedRoutes);
    });
  });

  // Nearby Stops
  function nearestStops(lat, lon, limit = 6) {
    const byStop = new Map();
    for (const r of routes) {
      r.stops.forEach((s, i) => {
        const c = r.coordinates?.[i];
        if (!c) return;
        const key = norm(s);
        const latKm = (c[0] - lat) * 111.32;
        const lonKm = (c[1] - lon) * 111.32 * Math.cos((lat * Math.PI) / 180);
        const d = Math.sqrt(latKm * latKm + lonKm * lonKm);
        const old = byStop.get(key);
        if (!old || d < old.d) byStop.set(key, { s, c, d });
      });
    }
    return [...byStop.values()].sort((a, b) => a.d - b.d).slice(0, limit);
  }

  function renderNearby(list) {
    $("nearbyResults").innerHTML = list.length
      ? list.map((x, i) => `
          <button type="button" class="nearby-item" data-stop="${esc(x.s)}">
            <span class="nearby-rank">${i + 1}</span>
            <b>${esc(stopText(x.s))}</b>
            <small>${x.d.toFixed(1)} km</small>
          </button>`).join("")
      : `<div class="meta">${esc(t("noNearby"))}</div>`;

    $("nearbyResults").querySelectorAll("[data-stop]").forEach(btn => {
      btn.addEventListener("click", () => {
        const stop = btn.dataset.stop;
        const rs = routes.filter(r => r.stops.includes(stop));
        renderList(rs);
        if (rs.length) {
          const r = rs[0];
          const i = r.stops.indexOf(stop);
          selectRoute(r.id, false, i, i);
          focusResults();
        }
      });
    });
  }

  // ===== NOVA AI TRANSIT ASSISTANT =====
  function renderNovaOptions() {
    $("novaOptions").innerHTML = [
      ["bus", "🚌 " + t("busNo")],
      ["stop", "📍 " + t("stop")],
      ["route", "🛣️ " + t("routeOption")],
      ["fare", "💰 " + t("fareOption")],
      ["settings", "⚙️ " + t("settings")]
    ].map(([k, label]) => `<button type="button" data-nova="${k}">${esc(label)}</button>`).join("");
    $("novaOptions").querySelectorAll("[data-nova]").forEach(b => (b.onclick = () => novaChoice(b.dataset.nova)));
  }

  function novaChoice(kind) {
    if (kind === "bus") { openBusScreen(); return; }
    if (kind === "stop") { addBot(t("askStop")); return; }
    if (kind === "route") { addBot(t("askRoute")); return; }
    if (kind === "fare") { addBot(t("askFare")); return; }
    addBot(t("askSettings"), [
      { label: t("theme"), fn: toggleTheme },
      { label: "English", fn: () => switchLanguage("en") },
      { label: "ગુજરાતી", fn: () => switchLanguage("gu") },
      { label: "हिन्दी", fn: () => switchLanguage("hi") }
    ]);
  }

  function openBusScreen() {
    $("novaOptions").style.display = "none";
    $("novaBusScreen").classList.add("active");
    $("novaBusGrid").innerHTML = routes
      .map(r => `<button type="button" data-bus="${esc(r.number)}">${isEbus(r) ? "⚡" : "🚌"} ${esc(r.number)}</button>`)
      .join("");
    $("novaBusGrid").querySelectorAll("[data-bus]").forEach(b => (b.onclick = () => showBusInNova(b.dataset.bus)));
  }

  $("novaBusBack").onclick = () => {
    $("novaBusScreen").classList.remove("active");
    $("novaOptions").style.display = "flex";
  };

  function showBusInNova(no) {
    const r = routes.find(x => norm(x.number) === norm(no));
    if (!r) return;
    const timing = busTiming(r);
    addBot(
      `🚌 ${t("busNo")} ${r.number} (${r.type})\n${stopText(r.from)} ↔ ${stopText(r.to)}\n${r.stops.length} ${t("stops")} · ${r.distanceKm.at(-1)} km · ${t("frequency")}: ${timing.frequency} ${t("minutes")}`,
      [{ label: `${t("view")} ${r.number} →`, fn: () => { selectRoute(r.id, true, -1, -1); closeChat(); } }]
    );
    $("novaBusScreen").classList.remove("active");
    $("novaOptions").style.display = "flex";
  }

  function readChatHistory() {
    try {
      const raw = localStorage.getItem(state.chatHistoryKey);
      const data = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data.filter(x => x && typeof x.text === "string").slice(-100) : [];
    } catch (e) { return []; }
  }

  function saveChatHistory(history) {
    try { localStorage.setItem(state.chatHistoryKey, JSON.stringify(history.slice(-100))); } catch (e) {}
  }

  function rememberChat(role, text) {
    const h = readChatHistory();
    h.push({ role, text: String(text), time: Date.now() });
    saveChatHistory(h);
  }

  function restoreChatHistory() {
    const box = $("messages");
    if (!box) return;
    box.innerHTML = "";
    readChatHistory().forEach(item => {
      const d = document.createElement("div");
      d.className = "msg " + (item.role === "user" ? "usermsg" : "botmsg");
      d.textContent = item.text;
      box.appendChild(d);
    });
    box.scrollTop = box.scrollHeight;
  }

  function addBot(text, actions = []) {
    const d = document.createElement("div");
    d.className = "msg botmsg";
    d.textContent = text;
    if (actions.length) {
      const w = document.createElement("div");
      w.className = "nova-action";
      actions.forEach(a => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = a.label;
        b.onclick = a.fn;
        w.appendChild(b);
      });
      d.appendChild(w);
    }
    $("messages").appendChild(d);
    rememberChat("bot", text);
    $("messages").scrollTop = $("messages").scrollHeight;
  }

  function chatWelcome() {
    if (readChatHistory().length) { restoreChatHistory(); return; }
    addBot(t("welcome"));
  }

  function openChat() {
    $("chat").classList.remove("hidden");
    $("botLauncher").setAttribute("aria-expanded", "true");
    restoreChatHistory();
    if (!$("messages").children.length) chatWelcome();
    $("chatInput").focus({ preventScroll: true });
  }

  function closeChat() {
    $("chat").classList.add("hidden");
    $("botLauncher").setAttribute("aria-expanded", "false");
  }

  $("botLauncher").onclick = () => {
    if ($("chat").classList.contains("hidden")) openChat();
    else closeChat();
  };
  $("chatClose").onclick = closeChat;
  $("chatClear").onclick = () => {
    saveChatHistory([]);
    $("messages").innerHTML = "";
    addBot(t("welcome"));
  };

  function handleChat() {
    const q = $("chatInput").value.trim();
    if (!q) return;
    $("chatInput").value = "";
    const u = document.createElement("div");
    u.className = "msg usermsg";
    u.textContent = q;
    $("messages").appendChild(u);
    rememberChat("user", q);

    const n = norm(q);
    if (/^(hi|hello|hey|hii|namaste)$/.test(n)) { addBot(t("welcome")); return; }
    if (n.includes("dark")) { if (!document.body.classList.contains("dark")) toggleTheme(); addBot(t("darkMode")); return; }
    if (n.includes("light")) { if (document.body.classList.contains("dark")) toggleTheme(); addBot(t("lightMode")); return; }
    if (n.includes("gujarati") || n.includes("guj")) { switchLanguage("gu"); addBot(t("gujarati")); return; }
    if (n.includes("hindi")) { switchLanguage("hi"); addBot(t("hindi")); return; }
    if (n.includes("english")) { switchLanguage("en"); addBot(t("english")); return; }
    if (n.includes("ebus") || n.includes("electric")) {
      const ebuses = routes.filter(isEbus);
      addBot(
        `${t("found")}: ${ebuses.map(r => r.number).join(", ")}`,
        ebuses.map(r => ({ label: `⚡ ${r.number}`, fn: () => { selectRoute(r.id, true, -1, -1); closeChat(); } }))
      );
      return;
    }

    const kmMatch = q.match(/(\d+(?:\.\d+)?)\s*km/i);
    if (kmMatch && /fare|cost|price|ticket|કિરા|ભાડ|किराया/i.test(q)) {
      const km = parseFloat(kmMatch[1]);
      addBot(`${km.toFixed(1)} km → ₹${fareFor(km)}\n(${t("fareRule")})`);
      return;
    }

    const bm = n.match(/^(?:bus\s*)?([e]?\d{1,3}[a-z]?)$/);
    if (bm) {
      const r = routes.find(x => norm(x.number) === bm[1]);
      if (r) { showBusInNova(r.number); return; }
    }

    const parts = splitRouteQuery(q);
    if (parts) {
      const ms = routeMatches(parts[0], parts[1]);
      if (ms.length) {
        const first = ms[0];
        const km = Math.abs(first.r.distanceKm[first.bi] - first.r.distanceKm[first.ai]);
        addBot(
          `${t("found")}: ${ms.map(x => `${t("busNo")} ${x.r.number}`).join(", ")}\n${km.toFixed(1)} km · ₹${fareFor(km)}`,
          ms.map(x => ({ label: `${t("view")} ${x.r.number}`, fn: () => { selectRoute(x.r.id, true, x.ai, x.bi); closeChat(); } }))
        );
      } else {
        const trs = transferMatches(parts[0], parts[1]);
        if (trs.length) {
          const top = trs[0];
          addBot(
            `${t("transferFound")}:\n1. ${t("busNo")} ${top.r1.number} → ${t("transferAt")} ${stopText(top.hub1)}\n2. ${t("busNo")} ${top.r2.number}`,
            [
              { label: `${t("view")} ${top.r1.number}`, fn: () => { selectRoute(top.r1.id, true, top.i1, top.h1); closeChat(); } },
              { label: `${t("view")} ${top.r2.number}`, fn: () => { selectRoute(top.r2.id, true, top.h2, top.i2); closeChat(); } }
            ]
          );
        } else {
          addBot(t("noMatch"));
        }
      }
      return;
    }

    const target = canonicalStop(q);
    if (target) {
      const rs = routes.filter(r => r.stops.includes(target));
      addBot(
        `📍 ${stopText(target)}\n${rs.map(r => `${t("busNo")} ${r.number}`).join(", ") || t("none")}`,
        rs.slice(0, 4).map(r => ({
          label: `${t("view")} ${r.number}`,
          fn: () => { const idx = r.stops.indexOf(target); selectRoute(r.id, true, idx, idx); closeChat(); }
        }))
      );
      return;
    }

    addBot(t("unsupported"));
  }

  $("sendChat").onclick = handleChat;
  $("chatInput").addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); handleChat(); }
  });

  // ===== THEME & LANGUAGE =====
  function toggleTheme() {
    const dark = !document.body.classList.contains("dark");
    document.body.classList.toggle("dark", dark);
    localStorage.setItem("vmc-theme", dark ? "dark" : "light");
    $("theme").textContent = dark ? "☀️" : "🌙";
    window.vmcInvalidateMap?.();
  }
  $("theme").onclick = toggleTheme;

  function switchLanguage(langCode) {
    state.lang = langCode;
    $("lang").value = langCode;
    localStorage.setItem("vmc-lang", langCode);
    hideSuggestions();
    renderText();
    renderPopularTrips();
    renderInputs();
    renderList(state.displayedRoutes);
    if (state.selectedRoute) {
      renderRouteHeader(state.selectedRoute);
      renderTimeline();
      populateFare(state.mapStart, state.mapEnd);
    }
    renderNovaOptions();
    window.vmcRenderMap?.();
    if (!$("chat").classList.contains("hidden")) {
      restoreChatHistory();
    }
  }

  $("lang").value = state.lang;
  $("lang").onchange = () => switchLanguage($("lang").value);

  document.querySelectorAll(".mode").forEach(b => (b.onclick = () => setMode(b.dataset.mode)));

  // ===== INTERACTIVE LEAFLET MAP + OSRM ROAD ROUTING =====
  (function initMapModule() {
    let map = null;
    let fullLine = null;
    let selectedLine = null;
    let markers = [];
    let userMarker = null;
    const roadCache = new Map();
    let routingRequest = 0;

    const mapI18n = {
      en: {
        routeReady: "Road route highlighted",
        routeLoading: "Finding road route…",
        routeFallback: "Showing stored route geometry",
        gpsAccuracy: "GPS accuracy",
        nearest: "Nearest stop",
        offlineMap: "Interactive map unavailable offline (routes & fare calculator remain fully usable)."
      },
      gu: {
        routeReady: "રસ્તા મુજબનો રૂટ હાઇલાઇટ થયો",
        routeLoading: "રસ્તાનો રૂટ શોધી રહ્યા છીએ…",
        routeFallback: "સંગ્રહિત રૂટ જ્યોમેટ્રી બતાવે છે",
        gpsAccuracy: "GPS ચોકસાઈ",
        nearest: "નજીકનો સ્ટોપ",
        offlineMap: "ઓફલાઇનમાં નકશો ઉપલબ્ધ નથી."
      },
      hi: {
        routeReady: "सड़क का रूट हाइलाइट किया गया",
        routeLoading: "सड़क का रूट खोज रहे हैं…",
        routeFallback: "सहेजी गई रूट ज्योमेट्री दिखाई जा रही है",
        gpsAccuracy: "GPS सटीकता",
        nearest: "नजदीकी स्टॉप",
        offlineMap: "ऑफ़लाइन मोड में मानचित्र उपलब्ध नहीं है."
      }
    };
    const mt = k => (mapI18n[state.lang] || mapI18n.en)[k] || mapI18n.en[k] || k;

    function removeLayer(layer) {
      if (layer && map) {
        try { map.removeLayer(layer); } catch (e) {}
      }
    }

    function clearMap() {
      if (!map) return;
      removeLayer(fullLine);
      removeLayer(selectedLine);
      markers.forEach(removeLayer);
      fullLine = selectedLine = null;
      markers = [];
    }

    function coordKey(coords) {
      return coords.map(c => `${Number(c[1]).toFixed(5)},${Number(c[0]).toFixed(5)}`).join(";");
    }

    async function roadGeometry(coords) {
      if (!Array.isArray(coords) || coords.length < 2) return coords;
      const key = coordKey(coords);
      if (roadCache.has(key)) return roadCache.get(key);
      const url = "https://router.project-osrm.org/route/v1/driving/" +
        coords.map(c => `${c[1]},${c[0]}`).join(";") +
        "?overview=full&geometries=geojson&steps=false";
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const res = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
        clearTimeout(timer);
        if (!res.ok) throw new Error("routing " + res.status);
        const data = await res.json();
        const out = data?.routes?.[0]?.geometry?.coordinates?.map(x => [x[1], x[0]]);
        if (!out || out.length < 2) throw new Error("no geometry");
        roadCache.set(key, out);
        return out;
      } catch (e) {
        return null;
      }
    }

    function routeSlice(r) {
      const coords = r.coordinates || [];
      let a = 0;
      let b = Math.max(0, coords.length - 1);
      if (state.mapStart >= 0 && state.mapEnd >= 0) {
        a = Math.min(state.mapStart, state.mapEnd);
        b = Math.max(state.mapStart, state.mapEnd);
      }
      return { a, b, coords: coords.slice(a, b + 1) };
    }

    async function drawMap() {
      if (!map) return;
      clearMap();
      const r = state.selectedRoute;
      if (!r) return;
      const coords = (r.coordinates || []).filter(c => Array.isArray(c) && c.length === 2);
      if (coords.length < 2) return;
      const { a, b, coords: selectedCoords } = routeSlice(r);
      const requestId = ++routingRequest;

      fullLine = L.polyline(coords, { color: "#64748b", weight: 4, opacity: 0.32, lineCap: "round", lineJoin: "round" }).addTo(map);
      selectedLine = L.polyline(selectedCoords.length > 1 ? selectedCoords : coords, {
        color: "#2563eb",
        weight: 6.5,
        opacity: 0.95,
        lineCap: "round",
        lineJoin: "round"
      }).addTo(map);

      for (let i = 0; i < r.stops.length; i++) {
        const c = r.coordinates?.[i];
        if (!c) continue;
        const selected = i >= a && i <= b;
        const isEnd = i === a || i === b;
        const icon = L.divIcon({
          className: "",
          html: `<span class="leaflet-stop-marker ${selected ? "on-segment" : "outside-segment"} ${isEnd ? "is-end" : ""}">${selected ? i + 1 : ""}</span>`,
          iconSize: isEnd ? [26, 26] : [22, 22],
          iconAnchor: isEnd ? [13, 13] : [11, 11]
        });
        const marker = L.marker(c, { icon }).addTo(map);
        const shouldPinLabel = state.showAllLabels || isEnd;
        marker.bindTooltip(esc(stopText(r.stops[i])), {
          permanent: shouldPinLabel,
          direction: "top",
          offset: [0, -12],
          className: selected ? "stop-label" : "stop-label outside-label"
        });

        const serving = stopRoutesMap.get(r.stops[i]) || [];
        const popupEl = document.createElement("div");
        popupEl.innerHTML = `
          <div style="min-width:165px">
            <strong>${esc(stopText(r.stops[i]))}</strong><br>
            <small>${esc(t("busNo"))} ${esc(r.number)}${Array.isArray(r.distanceKm) && r.distanceKm[i] != null ? ` · ${r.distanceKm[i].toFixed(2)} km` : ""}</small>
            <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px">
              ${serving.map(sr => `<button type="button" data-pop-route="${esc(sr.id)}" style="border:1px solid #cbd5e1;border-radius:6px;padding:2px 6px;font-size:11px;font-weight:700;cursor:pointer;background:${sr.id === r.id ? "#0f766e" : "#f8fafc"};color:${sr.id === r.id ? "#fff" : "#0f172a"}">${esc(sr.number)}</button>`).join("")}
            </div>
          </div>`;
        popupEl.querySelectorAll("[data-pop-route]").forEach(btn => {
          btn.addEventListener("click", () => selectRoute(btn.dataset.popRoute, false, -1, -1));
        });
        marker.bindPopup(popupEl);
        markers.push(marker);
      }

      const bounds = selectedLine.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });

      const statusBase = state.mapStart >= 0 && state.mapEnd >= 0
        ? `${stopText(r.stops[state.mapStart])} → ${stopText(r.stops[state.mapEnd])} · ${t("busNo")} ${r.number}`
        : `${t("busNo")} ${r.number} · ${r.stops.length} ${t("stops")}`;
      $("mapStatus").textContent = `${statusBase} · ${mt("routeLoading")}`;

      const fullTarget = coords;
      const selectedTarget = selectedCoords.length > 1 ? selectedCoords : coords;
      const [fullRoad, selectedRoad] = await Promise.all([roadGeometry(fullTarget), roadGeometry(selectedTarget)]);
      if (requestId !== routingRequest) return;

      if (fullRoad && fullRoad.length > 1) {
        removeLayer(fullLine);
        fullLine = L.polyline(fullRoad, { color: "#64748b", weight: 4, opacity: 0.34, lineCap: "round", lineJoin: "round" }).addTo(map);
      }
      if (selectedRoad && selectedRoad.length > 1) {
        removeLayer(selectedLine);
        selectedLine = L.polyline(selectedRoad, { color: "#2563eb", weight: 6.5, opacity: 0.96, lineCap: "round", lineJoin: "round" }).addTo(map);
        const bnd = selectedLine.getBounds();
        if (bnd.isValid()) map.fitBounds(bnd, { padding: [36, 36], maxZoom: 15 });
        $("mapStatus").textContent = `${statusBase} · ${mt("routeReady")}`;
      } else {
        $("mapStatus").textContent = `${statusBase} · ${mt("routeFallback")}`;
      }
    }

    function fitRoute() {
      if (!map) return;
      const layer = selectedLine || fullLine;
      if (layer) {
        const b = layer.getBounds();
        if (b.isValid()) map.fitBounds(b, { padding: [36, 36], maxZoom: 15 });
      }
    }

    function placeUser(lat, lon, accuracy) {
      if (!map) return;
      if (userMarker) removeLayer(userMarker);
      userMarker = L.circleMarker([lat, lon], {
        radius: 8,
        weight: 3,
        color: "#059669",
        fillColor: "#34d399",
        fillOpacity: 0.92
      }).addTo(map);
      userMarker.bindPopup(`${esc(t("youAreHere"))}<br><small>${esc(mt("gpsAccuracy"))}: ${Math.round(accuracy || 0)} m</small>`);
      map.setView([lat, lon], 15, { animate: true });
    }

    function locate() {
      if (!navigator.geolocation) { toast(t("locationUnavailable")); return; }
      const results = $("nearbyResults");
      results.innerHTML = `<div class="meta">${esc(t("findingLocation"))}</div>`;
      let best = null;
      let done = false;
      let timer = null;
      let watch = null;

      const finish = () => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (watch !== null) navigator.geolocation.clearWatch(watch);
        if (best) {
          placeUser(best.lat, best.lon, best.accuracy);
          const list = nearestStops(best.lat, best.lon, 6);
          renderNearby(list);
          if (list.length) {
            $("mapStatus").textContent = `${mt("nearest")}: ${stopText(list[0].s)} · ${mt("gpsAccuracy")}: ${Math.round(best.accuracy || 0)} m`;
          }
        } else {
          results.innerHTML = `<div class="meta">${esc(t("locationDenied"))}</div><button type="button" class="secondary-btn" id="retryLocation">${esc(t("retryLocation"))}</button>`;
          $("retryLocation").onclick = locate;
        }
      };

      const accept = p => {
        const accuracy = Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : 9999;
        if (!best || accuracy < best.accuracy) best = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy };
        if (accuracy <= 80) finish();
      };

      watch = navigator.geolocation.watchPosition(accept, () => {}, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
      timer = setTimeout(finish, 8000);
    }

    window.vmcRenderMap = drawMap;
    window.vmcInvalidateMap = () => setTimeout(() => map?.invalidateSize(), 60);
    window.vmcLocate = locate;

    document.addEventListener("DOMContentLoaded", () => {
      const el = $("map");
      if (!el) return;
      if (typeof L === "undefined") {
        el.innerHTML = `<div style="display:grid;place-items:center;height:100%;padding:20px;text-align:center" class="meta">${esc(mt("offlineMap"))}</div>`;
        return;
      }
      map = L.map(el, { zoomControl: true }).setView([22.3072, 73.1812], 12);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap contributors"
      }).addTo(map);
      $("mapFitBtn").onclick = fitRoute;
      $("mapLabelsBtn").onclick = () => {
        state.showAllLabels = !state.showAllLabels;
        renderText();
        drawMap();
      };
      $("mapLocateBtn").onclick = locate;
      $("nearbyBtn").onclick = locate;
      drawMap();
      setTimeout(() => map.invalidateSize(), 150);
    });
  })();

  // ===== INITIALIZE =====
  function init() {
    const saved = localStorage.getItem("vmc-theme");
    document.body.classList.toggle("dark", saved === "dark");
    $("theme").textContent = document.body.classList.contains("dark") ? "☀️" : "🌙";
    renderText();
    renderPopularTrips();
    renderInputs();
    renderList(routes);
    if (routes.length) {
      selectRoute(routes[0].id, false, -1, -1);
    }
    renderNovaOptions();
  }

  init();
})();

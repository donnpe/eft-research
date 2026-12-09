/* EFT Research Explorer – The EFT Training College
   Plain JavaScript, no dependencies. Loads ./data.json (relative, so it works from a subpath). */
(function () {
  "use strict";

  var PAGE_SIZE = 25;
  var STRENGTH_RANK = { "strong": 0, "moderate": 1, "preliminary": 2, "not-applicable": 3 };

  var state = {
    data: null,
    meta: null,
    search: "",
    categories: new Set(),
    strengths: new Set(),
    variants: new Set(),
    conditions: new Set(),
    yearFrom: null,
    yearTo: null,
    oaOnly: false,
    sort: "year-desc",
    shown: PAGE_SIZE,
    open: new Set()
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {};

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "class") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else if (k.indexOf("on") === 0 && typeof attrs[k] === "function") node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function fmtNumber(n) { return n.toLocaleString("en-GB"); }

  function authorsText(authors) {
    if (!authors || !authors.length) return "Authors not stated";
    if (authors.length <= 6) return authors.join(", ");
    return authors.slice(0, 6).join(", ") + " et al.";
  }

  function labelFor(list, id, key) {
    key = key || "id";
    for (var i = 0; i < list.length; i++) if (list[i][key] === id) return list[i].label;
    return id;
  }

  /* ---------- Filtering ---------- */

  function matches(s, ignore) {
    var st = state;
    if (ignore !== "search" && st.terms.length) {
      for (var i = 0; i < st.terms.length; i++) if (s._search.indexOf(st.terms[i]) === -1) return false;
    }
    if (ignore !== "categories" && st.categories.size && !st.categories.has(s.category)) return false;
    if (ignore !== "strengths" && st.strengths.size && !st.strengths.has(s.evidence_strength)) return false;
    if (ignore !== "variants" && st.variants.size) {
      var anyV = s.eft_variant_tags.some(function (t) { return st.variants.has(t); });
      if (!anyV) return false;
    }
    if (ignore !== "conditions" && st.conditions.size) {
      var anyC = s.conditions.some(function (t) { return st.conditions.has(t); });
      if (!anyC) return false;
    }
    if (ignore !== "years") {
      if (st.yearFrom !== null && s.year < st.yearFrom) return false;
      if (st.yearTo !== null && s.year > st.yearTo) return false;
    }
    if (st.oaOnly && s.open_access !== true) return false;
    return true;
  }

  function filtered() {
    return state.data.filter(function (s) { return matches(s); });
  }

  function facetCount(ignore, predicate) {
    var c = 0;
    state.data.forEach(function (s) { if (matches(s, ignore) && predicate(s)) c++; });
    return c;
  }

  /* ---------- Sorting ---------- */

  function byTitle(a, b) { return a.title.localeCompare(b.title, "en", { sensitivity: "base" }); }

  function sortStudies(list) {
    var arr = list.slice();
    switch (state.sort) {
      case "year-asc":
        arr.sort(function (a, b) { return a.year - b.year || byTitle(a, b); });
        break;
      case "title":
        arr.sort(byTitle);
        break;
      case "n-desc":
        // Studies with no stated sample size always go last.
        arr.sort(function (a, b) {
          if (a.n === null && b.n === null) return b.year - a.year || byTitle(a, b);
          if (a.n === null) return 1;
          if (b.n === null) return -1;
          return b.n - a.n || b.year - a.year || byTitle(a, b);
        });
        break;
      case "n-asc":
        arr.sort(function (a, b) {
          if (a.n === null && b.n === null) return b.year - a.year || byTitle(a, b);
          if (a.n === null) return 1;
          if (b.n === null) return -1;
          return a.n - b.n || b.year - a.year || byTitle(a, b);
        });
        break;
      case "strength":
        arr.sort(function (a, b) {
          return (STRENGTH_RANK[a.evidence_strength] - STRENGTH_RANK[b.evidence_strength]) || b.year - a.year || byTitle(a, b);
        });
        break;
      default:
        arr.sort(function (a, b) { return b.year - a.year || byTitle(a, b); });
    }
    return arr;
  }

  /* ---------- Rendering: filters ---------- */

  function renderCheckList(container, items, selected, ignore, predicate, onToggle, namePrefix) {
    container.textContent = "";
    items.forEach(function (item) {
      var count = facetCount(ignore, function (s) { return predicate(s, item.id); });
      var input = el("input", { type: "checkbox", value: item.id, name: namePrefix });
      input.checked = selected.has(item.id);
      input.addEventListener("change", function () { onToggle(item.id, input.checked); });
      var label = el("label", { class: "check" + (count === 0 && !input.checked ? " is-zero" : "") }, [
        input,
        el("span", { class: "check-text", text: item.label, title: item.description || null }),
        el("span", { class: "count-pill", text: fmtNumber(count) })
      ]);
      container.appendChild(label);
    });
  }

  function toggleSet(set, id, on) {
    if (on) set.add(id); else set.delete(id);
    state.shown = PAGE_SIZE;
    render();
  }

  function renderFilters() {
    var m = state.meta;
    renderCheckList(els.categoryList, m.categories, state.categories, "categories",
      function (s, id) { return s.category === id; },
      function (id, on) { toggleSet(state.categories, id, on); }, "category");

    renderCheckList(els.strengthList, m.strengths, state.strengths, "strengths",
      function (s, id) { return s.evidence_strength === id; },
      function (id, on) { toggleSet(state.strengths, id, on); }, "strength");

    renderCheckList(els.variantList, m.variants, state.variants, "variants",
      function (s, id) { return s.eft_variant_tags.indexOf(id) !== -1; },
      function (id, on) { toggleSet(state.variants, id, on); }, "variant");

    renderConditions();
  }

  function renderConditions() {
    var m = state.meta;
    var q = norm(els.conditionSearch.value.trim());
    var container = els.conditionGroups;
    container.textContent = "";
    var minCount = m.condition_min_count || 5;
    m.condition_types.forEach(function (type) {
      var tags = m.conditions.filter(function (c) { return c.type === type.id; });
      if (q) tags = tags.filter(function (c) { return norm(c.label + " " + c.tag).indexOf(q) !== -1; });
      if (!tags.length) return;
      var minCount = m.condition_min_count || 5;
      var common = q ? tags : tags.filter(function (c) { return c.count >= minCount || state.conditions.has(c.tag); });
      var rare = q ? [] : tags.filter(function (c) { return common.indexOf(c) === -1; });
      var selectedHere = tags.filter(function (c) { return state.conditions.has(c.tag); }).length;

      // Each tag type is a collapsible group. "Conditions" starts open; the others start closed.
      var det = el("details", { class: "cond-type" });
      var saved = container._openGroups && container._openGroups[type.id];
      det.open = q ? true : (saved !== undefined ? saved : (type.id === "condition" || selectedHere > 0));
      det.addEventListener("toggle", function () {
        if (q) return;
        container._openGroups = container._openGroups || {};
        container._openGroups[type.id] = det.open;
      });
      var sum = el("summary", { class: "cond-type-title" }, [type.label]);
      if (selectedHere) sum.appendChild(el("span", { class: "filters-badge", text: String(selectedHere) }));
      det.appendChild(sum);

      var list = el("div", { class: "check-list" });
      renderCheckList(list, common.map(function (c) { return { id: c.tag, label: c.label }; }), state.conditions, "conditions",
        function (s, id) { return s.conditions.indexOf(id) !== -1; },
        function (id, on) { toggleSet(state.conditions, id, on); }, "condition");
      det.appendChild(list);
      if (rare.length) {
        var rdet = el("details", { class: "rare-tags" });
        if (container._openRare && container._openRare[type.id]) rdet.open = true;
        rdet.addEventListener("toggle", function () {
          container._openRare = container._openRare || {};
          container._openRare[type.id] = rdet.open;
        });
        rdet.appendChild(el("summary", { class: "link-btn show-more-tags", text: "Show " + rare.length + " less common" }));
        var rareList = el("div", { class: "check-list" });
        renderCheckList(rareList, rare.map(function (c) { return { id: c.tag, label: c.label }; }), state.conditions, "conditions",
          function (s, id) { return s.conditions.indexOf(id) !== -1; },
          function (id, on) { toggleSet(state.conditions, id, on); }, "condition");
        rdet.appendChild(rareList);
        det.appendChild(rdet);
      }
      container.appendChild(det);
    });
    if (!container.children.length) container.appendChild(el("p", { class: "hint", text: "No matching conditions." }));
  }

  function fillYearSelects() {
    var m = state.meta;
    [els.yearFrom, els.yearTo].forEach(function (sel) {
      sel.textContent = "";
      for (var y = m.year_min; y <= m.year_max; y++) sel.appendChild(el("option", { value: String(y), text: String(y) }));
    });
    els.yearFrom.value = String(state.yearFrom);
    els.yearTo.value = String(state.yearTo);
  }

  /* ---------- Rendering: active filter pills ---------- */

  function activeFilterCount() {
    var st = state, m = state.meta, c = 0;
    if (st.search) c++;
    c += st.categories.size + st.strengths.size + st.variants.size + st.conditions.size;
    if (st.yearFrom !== m.year_min || st.yearTo !== m.year_max) c++;
    if (st.oaOnly) c++;
    return c;
  }

  function renderActiveFilters() {
    var st = state, m = state.meta;
    var box = els.activeFilters;
    box.textContent = "";
    function pill(text, remove) {
      box.appendChild(el("span", { class: "pill" }, [
        text,
        el("button", { type: "button", "aria-label": "Remove filter: " + text, text: "×", onclick: function () { remove(); state.shown = PAGE_SIZE; render(); } })
      ]));
    }
    if (st.search) pill("Search: “" + st.search + "”", function () { st.search = ""; els.search.value = ""; });
    st.categories.forEach(function (id) { pill("Type: " + labelFor(m.categories, id), function () { st.categories.delete(id); }); });
    st.strengths.forEach(function (id) { pill("Strength: " + labelFor(m.strengths, id), function () { st.strengths.delete(id); }); });
    st.variants.forEach(function (id) { pill("Variant: " + labelFor(m.variants, id), function () { st.variants.delete(id); }); });
    st.conditions.forEach(function (id) { pill(labelFor(m.conditions, id, "tag"), function () { st.conditions.delete(id); }); });
    if (st.yearFrom !== m.year_min || st.yearTo !== m.year_max) {
      var t = st.yearFrom === st.yearTo ? "Year: " + st.yearFrom : "Years: " + st.yearFrom + "–" + st.yearTo;
      pill(t, function () { st.yearFrom = m.year_min; st.yearTo = m.year_max; });
    }
    if (st.oaOnly) pill("Open access only", function () { st.oaOnly = false; els.oaOnly.checked = false; });
    if (box.children.length > 1) {
      box.appendChild(el("button", { type: "button", class: "link-btn", text: "Clear all", onclick: resetAll }));
    }
    var badge = els.filtersBadge;
    var n = activeFilterCount();
    badge.hidden = n === 0;
    badge.textContent = n ? String(n) : "";
  }

  /* ---------- Rendering: chart ---------- */

  function renderChart(list) {
    var m = state.meta;
    var counts = {};
    for (var y = m.year_min; y <= m.year_max; y++) counts[y] = 0;
    list.forEach(function (s) { counts[s.year] = (counts[s.year] || 0) + 1; });
    var max = Math.max.apply(null, Object.keys(counts).map(function (k) { return counts[k]; })) || 1;
    var singleYear = state.yearFrom === state.yearTo;
    var chart = els.chart;
    chart.textContent = "";
    var summary = [];
    for (var yr = m.year_min; yr <= m.year_max; yr++) {
      (function (yr) {
        var c = counts[yr];
        var inRange = yr >= state.yearFrom && yr <= state.yearTo;
        var h = Math.round((c / max) * 78);
        var col = el("button", {
          type: "button",
          class: "bar-col" + (singleYear && inRange ? " is-active" : ""),
          title: yr + ": " + c + (c === 1 ? " study" : " studies"),
          "aria-label": yr + ": " + c + (c === 1 ? " study" : " studies") + ". Click to filter by this year."
        }, [
          el("span", { class: "bar-val", text: c ? String(c) : "", "aria-hidden": "true" }),
          el("span", { class: "bar", style: "height:" + h + "px", "aria-hidden": "true" }),
          el("span", { class: "bar-year", "aria-hidden": "true" }, [
            el("span", { class: "yy-full", text: String(yr) }),
            el("span", { class: "yy-short", text: String(yr).slice(2) })
          ])
        ]);
        col.addEventListener("click", function () {
          if (state.yearFrom === yr && state.yearTo === yr) {
            state.yearFrom = m.year_min; state.yearTo = m.year_max;
          } else {
            state.yearFrom = yr; state.yearTo = yr;
          }
          state.shown = PAGE_SIZE;
          render();
        });
        chart.appendChild(col);
        if (c) summary.push(yr + ": " + c);
      })(yr);
    }
    chart.setAttribute("aria-label", "Matching studies by publication year. " + summary.join(", "));
  }

  /* ---------- Rendering: studies ---------- */

  function badge(cls, text) { return el("span", { class: "badge " + cls, text: text }); }

  function studyBadges(s) {
    var m = state.meta;
    var b = [badge("badge-cat", labelFor(m.categories, s.category))];
    b.push(badge("badge-" + s.evidence_strength, "Evidence: " + labelFor(m.strengths, s.evidence_strength).toLowerCase()));
    if (s.open_access) b.push(badge("badge-oa", "Open access"));
    s.eft_variant_tags.forEach(function (t) {
      if (t === "eft") return; // generic; shown only in details
      b.push(badge("badge-variant", labelFor(m.variants, t)));
    });
    return b;
  }

  function detailBlock(title, text, extraClass) {
    if (!text) return null;
    return el("div", { class: "detail-block" + (extraClass ? " " + extraClass : "") }, [
      el("h4", { text: title }), el("p", { text: text })
    ]);
  }

  function gridItem(label, value) {
    return [el("dt", { text: label }), el("dd", {}, [typeof value === "string" || typeof value === "number" ? String(value) : value])];
  }

  function tagButton(tag, label, set) {
    return el("button", {
      type: "button", class: "tag", title: "Filter by " + label,
      onclick: function () { set.add(tag); state.shown = PAGE_SIZE; render(); }
    }, [label]);
  }

  function renderDetails(s) {
    var m = state.meta;
    var d = el("div", { class: "study-details", id: "details-" + cssId(s.id) });

    // The collapsed card already shows the key findings, so the details lead with them
    // and add the plain-English summary only when it says something different.
    if (s.key_findings) d.appendChild(detailBlock("Key findings", s.key_findings));
    if (s.plain_summary && s.plain_summary !== s.key_findings) d.appendChild(detailBlock("Plain-English summary", s.plain_summary));
    if (s.quotable_stat) {
      d.appendChild(el("div", { class: "detail-block" }, [el("h4", { text: "Citable statistic" }), el("p", { class: "quote", text: s.quotable_stat })]));
    }

    var grid = el("dl", { class: "detail-grid" });
    function add(label, value) { gridItem(label, value).forEach(function (n) { grid.appendChild(n); }); }
    add("Study type", labelFor(m.categories, s.category));
    add("Design", s.design || "Not stated");
    add("Sample size", s.n === null || s.n === undefined ? "Not stated" : fmtNumber(s.n));
    add("Population", s.population || "Not stated");
    add("Comparison", s.comparison || "Not stated");
    add("EFT variant", s.eft_variant || "Not stated");
    if (s.outcomes_measured) add("Outcomes measured", s.outcomes_measured);
    if (s.effect_sizes) add("Effect sizes", s.effect_sizes);
    if (s.follow_up) add("Follow-up", s.follow_up);
    if (s.journal) add("Journal", s.journal);
    d.appendChild(grid);

    if (s.limitations) d.appendChild(detailBlock("Limitations", s.limitations));

    var strengthLabel = labelFor(m.strengths, s.evidence_strength);
    d.appendChild(el("div", { class: "detail-block" }, [
      el("h4", { text: "Evidence strength: " + strengthLabel }),
      el("p", { class: "reason", text: s.strength_reason || "" })
    ]));

    if (s.conditions.length) {
      d.appendChild(el("div", { class: "detail-block" }, [
        el("h4", { text: "Conditions & topics" }),
        el("div", { class: "tag-row" }, s.conditions.map(function (t) {
          return tagButton(t, labelFor(m.conditions, t, "tag"), state.conditions);
        }))
      ]));
    }
    if (s.eft_variant_tags.length) {
      d.appendChild(el("div", { class: "detail-block" }, [
        el("h4", { text: "EFT variant tags" }),
        el("div", { class: "tag-row" }, s.eft_variant_tags.map(function (t) {
          return tagButton(t, labelFor(m.variants, t), state.variants);
        }))
      ]));
    }

    var links = el("div", { class: "source-links" });
    links.appendChild(el("a", { class: "btn-link", href: s.link, target: "_blank", rel: "noopener noreferrer" },
      [s.doi ? "View original paper (DOI)" : "View original paper"]));
    if (s.pmid && s.link.indexOf("pubmed.ncbi.nlm.nih.gov") === -1) {
      links.appendChild(el("a", { class: "btn-link btn-link-secondary", href: "https://pubmed.ncbi.nlm.nih.gov/" + s.pmid + "/", target: "_blank", rel: "noopener noreferrer" }, ["PubMed record"]));
    }
    if (s.doi) links.appendChild(el("span", { class: "study-meta", text: "DOI: " + s.doi }));
    d.appendChild(el("div", { class: "detail-block" }, [el("h4", { text: "Source" }), links]));
    return d;
  }

  function cssId(id) { return String(id).replace(/[^a-z0-9_-]/gi, "_"); }

  function renderStudy(s) {
    var isOpen = state.open.has(s.id);
    var li = el("li", { class: "study" + (isOpen ? " is-open" : ""), "data-id": s.id });
    var metaParts = [authorsText(s.authors), String(s.year)];
    if (s.journal) metaParts.push(s.journal);
    var meta = el("p", { class: "study-meta" });
    metaParts.forEach(function (p, i) {
      if (i) meta.appendChild(el("span", { class: "sep" }));
      meta.appendChild(document.createTextNode(p));
    });
    var btn = el("button", {
      type: "button", class: "study-toggle", "aria-expanded": isOpen ? "true" : "false",
      "aria-controls": "details-" + cssId(s.id)
    }, [
      el("h3", { class: "study-title", text: s.title }),
      meta,
      el("div", { class: "badges" }, studyBadges(s)),
      s.key_findings ? el("p", { class: "study-snippet", text: s.key_findings }) : null,
      el("span", { class: "expand-hint", text: isOpen ? "Hide details" : "Show details" })
    ]);
    btn.addEventListener("click", function () {
      if (state.open.has(s.id)) state.open.delete(s.id); else state.open.add(s.id);
      var nowOpen = state.open.has(s.id);
      li.classList.toggle("is-open", nowOpen);
      btn.setAttribute("aria-expanded", nowOpen ? "true" : "false");
      btn.querySelector(".expand-hint").textContent = nowOpen ? "Hide details" : "Show details";
      var existing = li.querySelector(".study-details");
      if (nowOpen && !existing) li.appendChild(renderDetails(s));
      if (!nowOpen && existing) existing.remove();
    });
    li.appendChild(btn);
    if (isOpen) li.appendChild(renderDetails(s));
    return li;
  }

  function renderList(list) {
    var ul = els.studyList;
    ul.textContent = "";
    var frag = document.createDocumentFragment();
    list.slice(0, state.shown).forEach(function (s) { frag.appendChild(renderStudy(s)); });
    ul.appendChild(frag);
    var remaining = list.length - Math.min(state.shown, list.length);
    els.moreRow.hidden = remaining <= 0;
    els.moreBtn.textContent = "Show " + Math.min(PAGE_SIZE, remaining) + " more studies";
    els.empty.hidden = list.length !== 0;
  }

  /* ---------- Main render ---------- */

  function render() {
    state.terms = norm(state.search).split(/\s+/).filter(Boolean);
    var list = sortStudies(filtered());
    var total = state.data.length;
    els.count.textContent = "";
    els.count.appendChild(document.createTextNode(fmtNumber(list.length) + (list.length === 1 ? " study" : " studies")));
    if (list.length !== total) els.count.appendChild(el("span", { text: " of " + fmtNumber(total) }));
    if (list.length > state.shown) els.count.appendChild(el("span", { text: " · showing " + fmtNumber(state.shown) }));

    els.yearFrom.value = String(state.yearFrom);
    els.yearTo.value = String(state.yearTo);
    els.oaOnly.checked = state.oaOnly;

    renderFilters();
    renderActiveFilters();
    renderChart(list);
    renderList(list);
  }

  function resetAll() {
    var m = state.meta;
    state.search = "";
    els.search.value = "";
    state.categories.clear();
    state.strengths.clear();
    state.variants.clear();
    state.conditions.clear();
    state.yearFrom = m.year_min;
    state.yearTo = m.year_max;
    state.oaOnly = false;
    els.conditionSearch.value = "";
    state.shown = PAGE_SIZE;
    render();
  }

  /* ---------- Init ---------- */

  function renderHeaderStats(studies, meta) {
    var box = els.headerStats;
    var oa = studies.filter(function (s) { return s.open_access; }).length;
    [[fmtNumber(studies.length), "Studies"],
     [meta.year_min + "–" + meta.year_max, "Years"],
     [fmtNumber(oa), "Open access"]].forEach(function (pair) {
      box.appendChild(el("div", {}, [el("dt", { text: pair[1] }), el("dd", { text: pair[0] })]));
    });
  }

  function buildSearchIndex(studies, meta) {
    studies.forEach(function (s) {
      var parts = [s.title, (s.authors || []).join(" "), s.journal, s.year, s.key_findings, s.plain_summary,
        s.design, s.population, s.comparison, s.eft_variant, s.outcomes_measured, s.effect_sizes, s.limitations,
        s.quotable_stat, s.doi,
        s.conditions.map(function (t) { return labelFor(meta.conditions, t, "tag"); }).join(" "),
        s.eft_variant_tags.map(function (t) { return labelFor(meta.variants, t); }).join(" "),
        labelFor(meta.categories, s.category)];
      s._search = norm(parts.filter(Boolean).join(" \u0001 "));
    });
  }

  function bindEvents() {
    var timer;
    els.search.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.search = els.search.value.trim();
        state.shown = PAGE_SIZE;
        render();
      }, 120);
    });
    els.conditionSearch.addEventListener("input", function () { renderConditions(); });
    els.yearFrom.addEventListener("change", function () {
      state.yearFrom = parseInt(els.yearFrom.value, 10);
      if (state.yearFrom > state.yearTo) state.yearTo = state.yearFrom;
      state.shown = PAGE_SIZE;
      render();
    });
    els.yearTo.addEventListener("change", function () {
      state.yearTo = parseInt(els.yearTo.value, 10);
      if (state.yearTo < state.yearFrom) state.yearFrom = state.yearTo;
      state.shown = PAGE_SIZE;
      render();
    });
    els.oaOnly.addEventListener("change", function () {
      state.oaOnly = els.oaOnly.checked;
      state.shown = PAGE_SIZE;
      render();
    });
    els.sort.addEventListener("change", function () { state.sort = els.sort.value; render(); });
    els.resetBtn.addEventListener("click", resetAll);
    els.emptyReset.addEventListener("click", resetAll);
    els.moreBtn.addEventListener("click", function () { state.shown += PAGE_SIZE; render(); });
    els.allBtn.addEventListener("click", function () { state.shown = Infinity; render(); });
    els.filtersToggle.addEventListener("click", function () {
      var open = els.filters.classList.toggle("is-open");
      els.filtersToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  function init() {
    ["header-stats", "filters-toggle", "filters-badge", "filters", "reset-btn", "search", "category-list",
     "strength-list", "variant-list", "condition-search", "condition-groups", "year-from", "year-to", "oa-only",
     "count", "sort", "active-filters", "chart", "load-error", "study-list", "more-row", "more-btn", "all-btn",
     "empty", "empty-reset", "data-date"].forEach(function (id) {
      els[id.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); })] = $(id);
    });

    // Relative URL so the page works when served from a subpath such as /eft-research/.
    fetch("data.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) {
        state.meta = data.meta;
        state.data = data.studies;
        state.yearFrom = data.meta.year_min;
        state.yearTo = data.meta.year_max;
        buildSearchIndex(state.data, state.meta);
        renderHeaderStats(state.data, state.meta);
        fillYearSelects();
        bindEvents();
        if (data.meta.generated) els.dataDate.textContent = " · Data updated " + data.meta.generated;
        render();
        document.body.setAttribute("data-ready", "true");
      })
      .catch(function (err) {
        console.error("Could not load data.json:", err);
        els.loadError.hidden = false;
        els.count.textContent = "";
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

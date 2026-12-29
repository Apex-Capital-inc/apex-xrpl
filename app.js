(function () {
  const cfg = window.APEX_XRPL_CONFIG;
  const I18N = window.APEX_XRPL_I18N;
  const RPCS = ["https://xrplcluster.com/", "https://xrpl.ws/"];
  const VHS = "https://data.xrpl.org/v1/network";
  const XRPSCAN = "https://api.xrpscan.com/api/v1";

  const state = {
    lang: "fr",
    key: (cfg.VALIDATOR_PUBLIC_KEY || "").trim(),
    validator: null,
    scan: null,
    reports: null,
    tomlListed: false,
    tomlChecked: false,
    tomlHasValidators: false,
    network: null,
    error: "",
  };

  function $(id) { return document.getElementById(id); }
  function t(key) { return I18N[state.lang][key]; }
  function fmt(value) {
    if (value === null || value === undefined || value === "") return t("unavailable");
    return String(value);
  }
  function visitorTimeZone() {
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (zone) return zone;
    } catch (_) {}
    return "America/Toronto";
  }
  function formatLocalDateTime(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return t("unavailable");
    const locale = { fr: "fr-CA", en: "en-CA", es: "es" }[state.lang] || "fr-CA";
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: visitorTimeZone(),
    }).format(date);
  }
  function when(value) {
    if (!value) return t("unavailable");
    return formatLocalDateTime(value);
  }
  function pct(score) {
    const n = Number(score);
    if (!Number.isFinite(n)) return t("unavailable");
    return (n * 100).toFixed(3) + " %";
  }
  function shortHash(hash) {
    if (!hash) return t("unavailable");
    return hash.slice(0, 10) + "…" + hash.slice(-8);
  }

  async function rpc(method, params) {
    let lastError = null;
    for (const url of RPCS) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ method, params: [params || {}] }),
        });
        if (!res.ok) throw new Error("rpc " + res.status);
        const data = await res.json();
        if (data.result && data.result.error) throw new Error(data.result.error);
        return data.result;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error("rpc failed");
  }

  async function getJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + " " + res.status);
    return res.json();
  }

  function parseTomlValidators(text) {
    const blocks = [];
    const parts = text.split(/\[\[VALIDATORS\]\]/i).slice(1);
    for (const part of parts) {
      const body = part.split(/\n\s*\[/)[0];
      const key = (body.match(/public_key\s*=\s*"([^"]+)"/) || [])[1] || "";
      const attestation = (body.match(/attestation\s*=\s*"([^"]+)"/) || [])[1] || "";
      if (key) blocks.push({ public_key: key, attestation });
    }
    return blocks;
  }

  async function loadToml() {
    try {
      const res = await fetch(cfg.TOML_PATH, { cache: "no-store" });
      if (!res.ok) return;
      const text = await res.text();
      const blocks = parseTomlValidators(text);
      state.tomlChecked = true;
      state.tomlHasValidators = blocks.length > 0;
      state.tomlListed = Boolean(state.key) && blocks.some((b) => b.public_key === state.key && b.attestation);
    } catch (_) {
      state.tomlChecked = false;
      state.tomlListed = false;
    }
  }

  function domainVerified() {
    if (!state.key) return false;
    const scanVerified = state.scan && state.scan.meta && state.scan.meta.verified === true;
    const domain = (state.scan && state.scan.domain) || (state.validator && state.validator.domain) || "";
    const domainMatches = !domain || domain === cfg.DOMAIN;
    if (!scanVerified || !domainMatches) return false;
    if (state.tomlChecked) return state.tomlListed;
    return true;
  }

  function unlMembership() {
    const scanUnl = state.scan && Array.isArray(state.scan.unl) ? state.scan.unl.filter(Boolean) : [];
    const vhsUnl = state.validator && state.validator.unl ? [state.validator.unl] : [];
    return scanUnl.length ? scanUnl : vhsUnl;
  }

  function explorerUrl() {
    return state.key ? "https://livenet.xrpl.org/validators/" + encodeURIComponent(state.key) : "https://livenet.xrpl.org/network/validators";
  }

  function tomlUrl() {
    return "https://" + cfg.DOMAIN + cfg.TOML_PATH;
  }

  function setLang(lang) {
    if (!I18N[lang]) lang = "fr";
    state.lang = lang;
    localStorage.setItem("apex-xrpl-lang", lang);
    document.documentElement.lang = lang;
    document.title = t("title");
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    document.querySelectorAll(".langs button").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.lang === lang ? "true" : "false");
    });
    renderEdu();
    renderFaq();
    render();
  }

  function renderEdu() {
    const root = $("edu-list");
    root.innerHTML = "";
    I18N[state.lang].edu.forEach((item) => {
      const article = document.createElement("article");
      article.innerHTML = "<h3></h3><p></p><p class='sources'><a target='_blank' rel='noopener noreferrer'></a></p>";
      article.querySelector("h3").textContent = item.h;
      article.querySelector("p").textContent = item.p;
      const a = article.querySelector("a");
      a.href = item.src;
      a.textContent = item.src;
      root.appendChild(article);
    });
  }

  function renderFaq() {
    const root = $("faq-list");
    root.innerHTML = "";
    I18N[state.lang].faq.forEach((item) => {
      const d = document.createElement("details");
      const s = document.createElement("summary");
      const p = document.createElement("p");
      s.textContent = item.q;
      p.textContent = item.a;
      d.appendChild(s);
      d.appendChild(p);
      root.appendChild(d);
    });
  }

  function metric(label, value, hint) {
    return "<div class='metric'><div class='label'>" + label + "</div><div class='value'>" + value + "</div>" + (hint ? "<div class='hint'>" + hint + "</div>" : "") + "</div>";
  }

  function renderBadges() {
    const row = $("badges");
    row.innerHTML = "";
    const verified = domainVerified();
    const badge = document.createElement("div");
    badge.className = "badge " + (verified ? "verified" : "pending");
    badge.id = "trust-badge";
    if (!state.key) badge.textContent = t("pendingVerify");
    else badge.textContent = verified ? t("verified") : t("unverified");
    row.appendChild(badge);

    const explorer = document.createElement("a");
    explorer.className = "badge";
    explorer.href = explorerUrl();
    explorer.target = "_blank";
    explorer.rel = "noopener noreferrer";
    explorer.textContent = t("checkExplorer");
    row.appendChild(explorer);

    const toml = document.createElement("a");
    toml.className = "badge";
    toml.href = tomlUrl();
    toml.target = "_blank";
    toml.rel = "noopener noreferrer";
    toml.textContent = t("checkToml");
    row.appendChild(toml);

    const unl = unlMembership();
    if (state.key && unl.length) {
      const u = document.createElement("div");
      u.className = "badge";
      u.id = "unl-badge";
      u.textContent = t("unlListed") + ": " + unl.join(", ");
      row.appendChild(u);
    }
  }

  function render() {
    renderBadges();
    const pending = $("pending");
    pending.hidden = Boolean(state.key);
    pending.textContent = t("pendingKey");

    const v = state.validator;
    const a1 = v && v.agreement_1h;
    const a24 = v && v.agreement_24h;
    const a30 = v && v.agreement_30day;
    $("metrics").innerHTML = [
      metric(t("agreement1h"), state.key && a1 ? pct(a1.score) : t("unavailable"), a1 ? t("missed") + ": " + a1.missed + " / " + a1.total : ""),
      metric(t("agreement24h"), state.key && a24 ? pct(a24.score) : t("unavailable"), a24 ? t("missed") + ": " + a24.missed + " / " + a24.total : ""),
      metric(t("agreement30d"), state.key && a30 ? pct(a30.score) : t("unavailable"), a30 ? t("missed") + ": " + a30.missed + " / " + a30.total : ""),
      metric(t("observed"), state.key && a24 ? fmt(a24.total - a24.missed) : t("unavailable"), t("agreement24h")),
      metric(t("version"), state.key ? fmt((state.scan && state.scan.server_version && state.scan.server_version.version) || (v && v.server_version)) : t("unavailable")),
      metric(t("chain"), state.key && v ? fmt(v.current_index) : t("unavailable"), v && v.chain ? v.chain : ""),
      metric(t("lastSeen"), state.key && state.scan && state.scan.last_seen ? when(state.scan.last_seen) : t("unavailable")),
      metric(t("ledgerIndex"), state.network ? fmt(state.network.ledgerIndex) : t("loading")),
    ].join("");

    const votes = (state.scan && state.scan.votes && state.scan.votes.amendments) || (v && v.amendments) || [];
    const voteRoot = $("votes");
    voteRoot.innerHTML = "";
    if (!state.key || !votes.length) {
      voteRoot.textContent = t("noVotes");
    } else {
      votes.forEach((item) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = typeof item === "string" ? item.slice(0, 12) : (item.name || item.id || "").toString();
        voteRoot.appendChild(chip);
      });
    }

    const n = state.network || {};
    $("network").innerHTML = [
      [t("ledgerIndex"), fmt(n.ledgerIndex)],
      [t("closeTime"), fmt(n.closeTime)],
      [t("txCount"), fmt(n.txCount)],
      [t("ledgerHash"), shortHash(n.hash)],
      [t("baseFee"), n.baseFee != null ? n.baseFee + " drops" : t("unavailable")],
      [t("reserve"), n.reserveBase != null ? n.reserveBase + " / " + n.reserveInc + " XRP" : t("unavailable")],
      [t("peers"), fmt(n.peers)],
      [t("serverState"), fmt(n.serverState)],
      [t("loadFactor"), fmt(n.loadFactor)],
      [t("amendmentsOn"), fmt(n.amendmentsOn)],
      [t("version"), fmt(n.buildVersion)],
    ].map(([k, val]) => "<div class='statline'><span>" + k + "</span><strong>" + val + "</strong></div>").join("");

    $("updated").textContent = t("updated") + ": " + formatLocalDateTime(new Date());
    $("status").textContent = state.error || "";
  }

  async function loadNetwork() {
    const [info, ledger, fee, feature] = await Promise.all([
      rpc("server_info", {}),
      rpc("ledger", { ledger_index: "validated", transactions: true, expand: false }),
      rpc("fee", {}),
      rpc("feature", {}),
    ]);
    const i = info.info || {};
    const vl = i.validated_ledger || {};
    const led = ledger.ledger || {};
    const features = feature.features || {};
    const enabled = Object.values(features).filter((f) => f && f.enabled).length;
    state.network = {
      ledgerIndex: led.ledger_index || vl.seq,
      closeTime: led.close_time_human || led.close_time_iso,
      txCount: Array.isArray(led.transactions) ? led.transactions.length : null,
      hash: led.ledger_hash || led.hash || vl.hash,
      baseFee: (fee.drops && fee.drops.base_fee) || null,
      reserveBase: vl.reserve_base_xrp,
      reserveInc: vl.reserve_inc_xrp,
      peers: i.peers,
      serverState: i.server_state,
      loadFactor: i.load_factor,
      amendmentsOn: enabled,
      buildVersion: i.build_version,
    };
  }

  async function loadValidator() {
    if (!state.key) return;
    const key = encodeURIComponent(state.key);
    const [validator, scanDetail, registry] = await Promise.all([
      getJson(VHS + "/validator/" + key).catch(() => null),
      getJson(XRPSCAN + "/validator/" + key).catch(() => null),
      getJson(XRPSCAN + "/validatorregistry").catch(() => null),
    ]);
    const scanRow = Array.isArray(registry)
      ? registry.find((row) => row && (row.master_key === state.key || row.validation_public_key === state.key))
      : null;
    state.validator = validator;
    state.scan = scanRow || scanDetail;
  }

  async function refresh() {
    state.error = "";
    try {
      await Promise.all([loadNetwork(), loadToml(), loadValidator()]);
    } catch (err) {
      state.error = String(err && err.message ? err.message : err);
    }
    render();
  }

  function initLang() {
    const saved = localStorage.getItem("apex-xrpl-lang");
    if (saved && I18N[saved]) return saved;
    const nav = (navigator.language || "fr").slice(0, 2);
    return I18N[nav] ? nav : "fr";
  }

  document.querySelectorAll(".langs button").forEach((btn) => {
    btn.addEventListener("click", () => setLang(btn.dataset.lang));
  });

  setLang(initLang());
  refresh();
  setInterval(refresh, 15000);
})();

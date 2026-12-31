(function () {
  const cfg = window.APEX_XRPL_CONFIG;
  const I18N = window.APEX_XRPL_I18N;
  const Uptime = window.APEX_XRPL_UPTIME;
  const RPCS = ["https://xrplcluster.com/", "https://xrpl.ws/"];
  const VHS = "https://data.xrpl.org/v1/network";
  const XRPSCAN = "https://api.xrpscan.com/api/v1";
  const STATUS_URLS = [
    "https://raw.githubusercontent.com/Apex-Capital-inc/apex-xrpl/uptime-state/uptime-status.json",
    "uptime-status.json",
  ];

  const preview = readPreview();
  const state = {
    lang: "fr",
    key: (preview.key || cfg.VALIDATOR_PUBLIC_KEY || "").trim(),
    validator: null,
    scan: null,
    uptime: null,
    uptimeState: null,
    registryOk: false,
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
  function torontoParts(value, hour12) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const locale = { fr: "fr-CA", en: "en-CA", es: "es" }[state.lang] || "fr-CA";
    const parts = {};
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: Boolean(hour12),
      timeZone: "America/Toronto",
      timeZoneName: "short",
    }).formatToParts(date).forEach((part) => {
      parts[part.type] = part.value;
    });
    return parts;
  }
  function formatLaunchAtToronto(value) {
    const parts = torontoParts(value, state.lang === "en");
    if (!parts) return t("unavailable");
    const zone = parts.timeZoneName || "America/Toronto";
    const minute = String(parts.minute).padStart(2, "0");
    const second = String(parts.second).padStart(2, "0");
    if (state.lang === "fr") {
      return parts.day + " " + parts.month + " " + parts.year + ", " + Number(parts.hour) + " h " + minute + " min " + second + " s (" + zone + ")";
    }
    if (state.lang === "es") {
      return parts.day + " " + parts.month + " " + parts.year + ", " + Number(parts.hour) + ":" + minute + ":" + second + " (" + zone + ")";
    }
    const hour = String(parts.hour).padStart(2, "0");
    const dayPeriod = parts.dayPeriod ? " " + parts.dayPeriod : "";
    return parts.month + " " + parts.day + ", " + parts.year + ", " + hour + ":" + minute + ":" + second + dayPeriod + " (" + zone + ")";
  }
  function formatTorontoDateTime(value) {
    if (!value) return t("unavailable");
    let date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime()) && typeof value === "string") {
      const ripple = value.match(/^(\d{4})-([A-Za-z]{3})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
      if (ripple) {
        date = new Date(ripple[1] + " " + ripple[2] + " " + ripple[3] + " " + ripple[4] + ":" + ripple[5] + ":" + ripple[6] + " UTC");
      }
    }
    if (Number.isNaN(date.getTime())) return t("unavailable");
    const locale = { fr: "fr-CA", en: "en-CA", es: "es" }[state.lang] || "fr-CA";
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "medium",
      timeZone: "America/Toronto",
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
  function isLocalPreviewHost() {
    return location.hostname === "127.0.0.1" || location.hostname === "localhost";
  }
  function readPreview() {
    if (!isLocalPreviewHost()) return {};
    const params = new URLSearchParams(location.search);
    return {
      now: params.get("previewNow") || "",
      key: params.get("previewKey") || "",
      launch: params.get("previewLaunch") || "",
    };
  }
  function nowMs() {
    if (preview.now) {
      const parsed = Date.parse(preview.now);
      if (!Number.isNaN(parsed)) return parsed + (Date.now() - pageLoadedAt);
    }
    return Date.now();
  }
  const pageLoadedAt = Date.now();
  function launchMs() {
    const raw = preview.launch || cfg.LAUNCH_AT;
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? Infinity : parsed;
  }
  function launched() {
    return nowMs() >= launchMs();
  }
  function validatorLiveAllowed() {
    return launched() && Boolean(state.key);
  }
  function validatorObserved() {
    if (state.scan && (state.scan.master_key || state.scan.validation_public_key || state.scan.last_seen)) return true;
    if (state.validator && (state.validator.validation_public_key || state.validator.signing_key || state.validator.domain || state.validator.agreement_1h || state.validator.agreement_24h)) return true;
    return false;
  }
  function activationWaiting() {
    return validatorLiveAllowed() && !validatorObserved();
  }
  function validatorMetricFallback() {
    if (!launched()) return t("unavailable");
    if (activationWaiting()) return t("activationPending");
    return t("unavailable");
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
    if (!validatorLiveAllowed()) return false;
    const scanVerified = state.scan && state.scan.meta && state.scan.meta.verified === true;
    const domain = (state.scan && state.scan.domain) || (state.validator && state.validator.domain) || "";
    const domainMatches = !domain || domain === cfg.DOMAIN;
    if (!scanVerified || !domainMatches) return false;
    if (state.tomlChecked) return state.tomlListed;
    return true;
  }

  function unlMembership() {
    if (!validatorLiveAllowed()) return [];
    const scanUnl = state.scan && Array.isArray(state.scan.unl) ? state.scan.unl.filter(Boolean) : [];
    const vhsUnl = state.validator && state.validator.unl ? [state.validator.unl] : [];
    return scanUnl.length ? scanUnl : vhsUnl;
  }

  function explorerUrl() {
    return validatorLiveAllowed()
      ? "https://livenet.xrpl.org/validators/" + encodeURIComponent(state.key)
      : "https://livenet.xrpl.org/network/validators";
  }

  function tomlUrl() {
    return "https://" + cfg.DOMAIN + cfg.TOML_PATH;
  }

  function previewStateKey() {
    return "apex-xrpl-preview-uptime:" + state.key;
  }
  function readPreviewState() {
    try {
      return JSON.parse(sessionStorage.getItem(previewStateKey()) || "null") || Uptime.emptyState();
    } catch (_) {
      return Uptime.emptyState();
    }
  }
  function writePreviewState(next) {
    try { sessionStorage.setItem(previewStateKey(), JSON.stringify(next)); } catch (_) {}
  }

  async function loadPublishedStatus() {
    for (const url of STATUS_URLS) {
      try {
        const status = await getJson(url);
        if (status && typeof status === "object") return status;
      } catch (_) {}
    }
    return null;
  }

  function applyLocalObservation(now) {
    const lastSeen = state.scan && state.scan.last_seen ? state.scan.last_seen : null;
    const observation = state.registryOk
      ? { ok: true, lastSeen: lastSeen, agreement1h: state.validator && state.validator.agreement_1h }
      : { ok: false };
    const previous = preview.key ? readPreviewState() : (state.uptimeState || Uptime.emptyState());
    const result = Uptime.applyObservation({
      now: now,
      launchAt: preview.launch || cfg.LAUNCH_AT,
      key: state.key,
      previousState: previous,
      observation: observation,
    });
    if (preview.key) writePreviewState(result.state);
    state.uptimeState = result.state;
    return result.status;
  }

  function countdownParts(target) {
    const remain = Math.max(0, target - nowMs());
    const total = Math.floor(remain / 1000);
    return {
      days: Math.floor(total / 86400),
      hours: Math.floor((total % 86400) / 3600),
      minutes: Math.floor((total % 3600) / 60),
      seconds: total % 60,
    };
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function renderLaunchPanel() {
    const panel = $("launch-panel");
    const banner = $("demo-banner");
    if (preview.now || preview.key || preview.launch) {
      banner.hidden = false;
      banner.textContent = t("demoBanner");
    } else {
      banner.hidden = true;
    }
    panel.hidden = false;
    if (!launched()) {
      const parts = countdownParts(launchMs());
      const showDays = parts.days > 0;
      panel.innerHTML =
        "<p class='launch-kicker'></p><h2 class='launch-title'></h2>" +
        "<div class='countdown-grid" + (showDays ? "" : " cols-3") + "'>" +
        (showDays ? "<div class='countdown-unit'><span class='countdown-value' id='cd-days'></span><span class='countdown-label' id='cd-days-label'></span></div>" : "") +
        "<div class='countdown-unit'><span class='countdown-value' id='cd-hours'></span><span class='countdown-label' id='cd-hours-label'></span></div>" +
        "<div class='countdown-unit'><span class='countdown-value' id='cd-minutes'></span><span class='countdown-label' id='cd-minutes-label'></span></div>" +
        "<div class='countdown-unit'><span class='countdown-value' id='cd-seconds'></span><span class='countdown-label' id='cd-seconds-label'></span></div>" +
        "</div><p class='launch-note' id='launch-at'></p>";
      panel.querySelector(".launch-kicker").textContent = t("countdownKicker");
      panel.querySelector(".launch-title").textContent = t("countdownTitle");
      if (showDays) {
        $("cd-days").textContent = String(parts.days);
        $("cd-days-label").textContent = t("countdownDays");
      }
      $("cd-hours").textContent = pad(parts.hours);
      $("cd-minutes").textContent = pad(parts.minutes);
      $("cd-seconds").textContent = pad(parts.seconds);
      $("cd-hours-label").textContent = t("countdownHours");
      $("cd-minutes-label").textContent = t("countdownMinutes");
      $("cd-seconds-label").textContent = t("countdownSeconds");
      $("launch-at").textContent = t("launchAtLabel") + ": " + formatLaunchAtToronto(new Date(launchMs()));
      return;
    }

    const uptime = state.uptime || { state: state.key ? "unavailable" : "pending" };
    const waiting = activationWaiting();
    const hoursValue = Uptime.displayHours(uptime, nowMs());
    const pillClass = waiting ? "pending" : (uptime.state === "live" ? "" : uptime.state);
    const pillText = waiting
      ? t("activationPending")
      : uptime.state === "live"
        ? t("liveLabel")
        : uptime.state === "interrupted"
          ? t("interruptedLabel")
          : uptime.state === "pending"
            ? t("uptimePending")
            : t("uptimeUnavailable");
    const hours = hoursValue === null || hoursValue === undefined
      ? (waiting ? t("activationPending") : t("unavailable"))
      : String(hoursValue);
    panel.innerHTML =
      "<div class='live-row'><div class='live-pill " + pillClass + "'><span class='live-dot'></span><span class='live-text'></span></div></div>" +
      (waiting ? "" : "<p class='uptime-hours'><span class='uptime-value'></span><span class='uptime-caption'></span></p>") +
      "<div class='launch-note'><details><summary></summary><p></p></details></div>";
    panel.querySelector(".live-text").textContent = pillText;
    if (!waiting) {
      panel.querySelector(".uptime-value").textContent = hours;
      panel.querySelector(".uptime-caption").textContent = t("uninterruptedHours");
    }
    panel.querySelector("summary").textContent = t("interruptionHelp");
    panel.querySelector(".launch-note p").textContent = t("uninterruptedNote");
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
    renderIdentity();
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

  function renderIdentity() {
    const key = state.key || cfg.VALIDATOR_PUBLIC_KEY || "";
    $("master-key").textContent = key;
    const copyBtn = $("copy-key");
    copyBtn.textContent = t("copyKey");
    const scan = $("xrpscan-link");
    scan.href = "https://xrpscan.com/validator/" + encodeURIComponent(key);
    $("toml-identity-link").href = cfg.TOML_PATH;
    const steps = $("verify-steps");
    steps.innerHTML = "";
    (t("verifySteps") || []).forEach((step) => {
      const li = document.createElement("li");
      li.textContent = step;
      steps.appendChild(li);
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
    if (!validatorLiveAllowed()) badge.textContent = t("pendingVerify");
    else if (verified) badge.textContent = t("verified");
    else if (activationWaiting()) badge.textContent = t("domainVerifying");
    else badge.textContent = t("unverified");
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
    if (validatorLiveAllowed() && unl.length) {
      const u = document.createElement("div");
      u.className = "badge";
      u.id = "unl-badge";
      u.textContent = t("unlListed") + ": " + unl.join(", ");
      row.appendChild(u);
    }
  }

  function render() {
    renderLaunchPanel();
    renderBadges();
    const pending = $("pending");
    pending.hidden = validatorLiveAllowed();
    pending.textContent = t("pendingKey");

    const showValidator = validatorLiveAllowed() && validatorObserved();
    const fallback = validatorMetricFallback();
    const v = state.validator;
    const a1 = v && v.agreement_1h;
    const a24 = v && v.agreement_24h;
    const a30 = v && v.agreement_30day;
    $("metrics").innerHTML = [
      metric(t("agreement1h"), showValidator && a1 ? pct(a1.score) : fallback, a1 && showValidator ? t("missed") + ": " + a1.missed + " / " + a1.total : ""),
      metric(t("agreement24h"), showValidator && a24 ? pct(a24.score) : fallback, a24 && showValidator ? t("missed") + ": " + a24.missed + " / " + a24.total : ""),
      metric(t("agreement30d"), showValidator && a30 ? pct(a30.score) : fallback, a30 && showValidator ? t("missed") + ": " + a30.missed + " / " + a30.total : ""),
      metric(t("observed"), showValidator && a24 ? fmt(a24.total - a24.missed) : fallback, t("agreement24h")),
      metric(t("version"), showValidator ? fmt((state.scan && state.scan.server_version && state.scan.server_version.version) || (v && v.server_version)) : fallback),
      metric(t("chain"), showValidator && v ? fmt(v.current_index) : fallback, v && showValidator && v.chain ? v.chain : ""),
      metric(t("lastSeen"), showValidator && state.scan && state.scan.last_seen ? when(state.scan.last_seen) : fallback),
      metric(t("ledgerIndex"), state.network ? fmt(state.network.ledgerIndex) : t("loading")),
    ].join("");

    const votes = (state.scan && state.scan.votes && state.scan.votes.amendments) || (v && v.amendments) || [];
    const voteRoot = $("votes");
    voteRoot.innerHTML = "";
    if (!showValidator || !votes.length) {
      voteRoot.textContent = activationWaiting() ? t("activationPending") : t("noVotes");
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
      [t("closeTime"), n.closeTime ? formatTorontoDateTime(n.closeTime) : (state.network ? t("unavailable") : t("loading"))],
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

    $("updated").textContent = t("updated") + ": " + formatLocalDateTime(new Date(nowMs()));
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
      closeTime: led.close_time_iso || (led.close_time != null ? new Date((Number(led.close_time) + 946684800) * 1000).toISOString() : led.close_time_human),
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
    if (!validatorLiveAllowed()) {
      state.validator = null;
      state.scan = null;
      state.uptime = launched()
        ? { state: state.key ? "unavailable" : "pending", uninterrupted_hours: null }
        : null;
      return;
    }
    const key = encodeURIComponent(state.key);
    const [validator, registry, published] = await Promise.all([
      getJson(VHS + "/validator/" + key).catch(() => null),
      getJson(XRPSCAN + "/validatorregistry").catch(() => null),
      preview.key ? Promise.resolve(null) : loadPublishedStatus(),
    ]);
    const scanRow = Array.isArray(registry)
      ? registry.find((row) => row && (row.master_key === state.key || row.validation_public_key === state.key))
      : null;
    state.validator = validator;
    state.scan = scanRow;
    state.registryOk = Array.isArray(registry);
    if (published && published.public_key && published.public_key !== state.key) {
      state.uptimeState = Uptime.emptyState();
    } else if (published && published.public_key === state.key) {
      state.uptimeState = {
        public_key: published.public_key,
        streak_started_at: published.streak_started_at || null,
        last_observed_at: published.last_observed_at || null,
        last_interruption_at: published.last_interruption_at || null,
      };
    }
    state.uptime = applyLocalObservation(nowMs());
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

  $("copy-key").addEventListener("click", async () => {
    const key = state.key || cfg.VALIDATOR_PUBLIC_KEY || "";
    const btn = $("copy-key");
    try {
      await navigator.clipboard.writeText(key);
      btn.textContent = t("copiedKey");
    } catch (_) {
      btn.textContent = t("copyFailed");
    }
    setTimeout(() => { btn.textContent = t("copyKey"); }, 1600);
  });

  setLang(initLang());
  refresh();
  setInterval(refresh, 15000);
  let wasLaunched = launched();
  setInterval(function () {
    const nowLaunched = launched();
    if (!nowLaunched) render();
    else if (!wasLaunched) {
      wasLaunched = true;
      refresh();
    } else if (state.uptime && state.uptime.state === "live") {
      renderLaunchPanel();
    }
  }, 1000);
})();

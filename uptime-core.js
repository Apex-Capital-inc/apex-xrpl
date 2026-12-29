(function (root) {
  const OUTAGE_MS = 15 * 60 * 1000;

  function emptyState() {
    return {
      public_key: "",
      streak_started_at: null,
      last_observed_at: null,
      last_interruption_at: null,
    };
  }

  function iso(ms) {
    return new Date(ms).toISOString();
  }

  function parseMs(value) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : NaN;
  }

  function hoursSince(startIso, now) {
    const start = parseMs(startIso);
    if (!Number.isFinite(start)) return null;
    return Math.max(0, Math.floor((now - start) / 3600000));
  }

  function isLiveObservation(now, lastSeenMs) {
    return Number.isFinite(lastSeenMs) && now - lastSeenMs <= OUTAGE_MS && lastSeenMs - now <= OUTAGE_MS;
  }

  function bindState(previousState, key) {
    const previous = Object.assign(emptyState(), previousState || {});
    if (previous.public_key && key && previous.public_key !== key) return emptyState();
    return previous;
  }

  function statusFromState({ now, key, launchAt, state, phase, reason }) {
    const live = phase === "live";
    return {
      generated_at: iso(now),
      public_key: key || "",
      state: phase,
      reason: reason || null,
      streak_started_at: state.streak_started_at,
      last_observed_at: state.last_observed_at,
      last_interruption_at: state.last_interruption_at,
      uninterrupted_hours: live ? hoursSince(state.streak_started_at, now) : phase === "interrupted" ? 0 : null,
      launch_at: launchAt || null,
    };
  }

  /**
   * Apply one observation to persisted uptime state.
   *
   * observation.ok === false means a source fetch failed: keep previous state.
   * Live means last_seen is no older than 15 minutes. Isolated missed
   * validations and incomplete daily reports are ignored.
   * A missing registry row after launch stays pending until the validator
   * has been observed at least once.
   */
  function applyObservation({ now, launchAt, key, previousState, observation }) {
    const launchMs = parseMs(launchAt);
    const previous = bindState(previousState, key);

    if (!key) {
      return {
        skipped: true,
        state: previous,
        status: statusFromState({
          now,
          key: "",
          launchAt,
          state: emptyState(),
          phase: "pending",
          reason: "no_key",
        }),
      };
    }

    if (!Number.isFinite(launchMs) || now < launchMs) {
      return {
        skipped: true,
        state: previous,
        status: statusFromState({
          now,
          key,
          launchAt,
          state: emptyState(),
          phase: "prelaunch",
          reason: "before_launch",
        }),
      };
    }

    if (!observation || observation.ok === false) {
      const keepLive = Boolean(previous.streak_started_at);
      return {
        skipped: false,
        keptPrevious: true,
        state: previous,
        status: statusFromState({
          now,
          key,
          launchAt,
          state: previous,
          phase: keepLive ? "live" : previous.last_interruption_at ? "interrupted" : "pending",
          reason: "source_failure",
        }),
      };
    }

    const lastSeenMs = parseMs(observation.lastSeen);
    const live = isLiveObservation(now, lastSeenMs);
    const next = Object.assign(emptyState(), previous, { public_key: key });

    if (live) {
      const observedAt = Math.max(launchMs, Math.min(lastSeenMs, now));
      next.last_observed_at = iso(lastSeenMs);
      if (!next.streak_started_at) {
        next.streak_started_at = iso(observedAt);
      } else if (parseMs(next.streak_started_at) < launchMs) {
        next.streak_started_at = iso(launchMs);
      }
      return {
        skipped: false,
        state: next,
        status: statusFromState({
          now,
          key,
          launchAt,
          state: next,
          phase: "live",
          reason: "observed_live",
        }),
      };
    }

    if (!previous.streak_started_at && !previous.last_observed_at) {
      return {
        skipped: false,
        state: next,
        status: statusFromState({
          now,
          key,
          launchAt,
          state: next,
          phase: "pending",
          reason: "not_yet_observed",
        }),
      };
    }

    const lastObserved = parseMs(previous.last_observed_at);
    const stillInGrace = Number.isFinite(lastObserved) && now - lastObserved <= OUTAGE_MS;
    if (previous.streak_started_at && stillInGrace && !Number.isFinite(lastSeenMs)) {
      return {
        skipped: false,
        state: next,
        status: statusFromState({
          now,
          key,
          launchAt,
          state: next,
          phase: "live",
          reason: "observed_live",
        }),
      };
    }

    next.streak_started_at = null;
    next.last_interruption_at = iso(now);
    if (Number.isFinite(lastSeenMs)) next.last_observed_at = iso(lastSeenMs);
    return {
      skipped: false,
      state: next,
      status: statusFromState({
        now,
        key,
        launchAt,
        state: next,
        phase: "interrupted",
        reason: "outage",
      }),
    };
  }

  function displayHours(status, now) {
    if (!status || status.state !== "live" || !status.streak_started_at) {
      return status && status.state === "interrupted" ? 0 : null;
    }
    return hoursSince(status.streak_started_at, now);
  }

  const api = {
    OUTAGE_MS,
    emptyState,
    applyObservation,
    displayHours,
    hoursSince,
  };

  root.APEX_XRPL_UPTIME = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

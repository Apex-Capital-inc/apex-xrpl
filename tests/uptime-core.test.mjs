import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const Uptime = require("../uptime-core.js");

const KEY = "nHDB2PAPYqF86j9j3c6w1F1ZqwvQfiWcFShZ9Pokg9q4ohNDSkAz";
const LAUNCH = "2027-01-01T00:00:01-05:00";
const LAUNCH_MS = Date.parse(LAUNCH);

test("pre-launch does not start a streak", () => {
  const result = Uptime.applyObservation({
    now: LAUNCH_MS - 60_000,
    launchAt: LAUNCH,
    key: KEY,
    previousState: Uptime.emptyState(),
    observation: { ok: true, lastSeen: new Date(LAUNCH_MS - 30_000).toISOString() },
  });
  assert.equal(result.skipped, true);
  assert.equal(result.status.state, "prelaunch");
  assert.equal(result.state.streak_started_at, null);
});

test("empty key does not poll or start a streak", () => {
  const result = Uptime.applyObservation({
    now: LAUNCH_MS + 60_000,
    launchAt: LAUNCH,
    key: "",
    previousState: Uptime.emptyState(),
    observation: { ok: true, lastSeen: new Date(LAUNCH_MS + 30_000).toISOString() },
  });
  assert.equal(result.skipped, true);
  assert.equal(result.status.state, "pending");
  assert.equal(result.state.streak_started_at, null);
});

test("startup begins at the first live observation after launch, without daily reports", () => {
  const firstSeen = LAUNCH_MS + 90_000;
  const result = Uptime.applyObservation({
    now: firstSeen + 5_000,
    launchAt: LAUNCH,
    key: KEY,
    previousState: Uptime.emptyState(),
    observation: {
      ok: true,
      lastSeen: new Date(firstSeen).toISOString(),
      agreement1h: { missed: 12, total: 20 },
    },
  });
  assert.equal(result.status.state, "live");
  assert.equal(result.state.streak_started_at, new Date(firstSeen).toISOString());
  assert.equal(Date.parse(result.state.streak_started_at) >= LAUNCH_MS, true);
});

test("startup never counts time before LAUNCH_AT", () => {
  const result = Uptime.applyObservation({
    now: LAUNCH_MS + 30_000,
    launchAt: LAUNCH,
    key: KEY,
    previousState: Uptime.emptyState(),
    observation: { ok: true, lastSeen: new Date(LAUNCH_MS - 20_000).toISOString() },
  });
  assert.equal(result.status.state, "live");
  assert.equal(result.state.streak_started_at, new Date(LAUNCH_MS).toISOString());
});

test("an isolated missed validation is not an interruption", () => {
  const started = new Date(LAUNCH_MS + 60_000).toISOString();
  const previous = {
    streak_started_at: started,
    last_observed_at: started,
    last_interruption_at: null,
  };
  const now = LAUNCH_MS + 10 * 60_000;
  const result = Uptime.applyObservation({
    now,
    launchAt: LAUNCH,
    key: KEY,
    previousState: previous,
    observation: {
      ok: true,
      lastSeen: new Date(now - 20_000).toISOString(),
      agreement1h: { missed: 1, total: 900 },
    },
  });
  assert.equal(result.status.state, "live");
  assert.equal(result.state.streak_started_at, started);
});

test("an outage of about 15 minutes resets the streak", () => {
  const started = new Date(LAUNCH_MS + 60_000).toISOString();
  const previous = {
    streak_started_at: started,
    last_observed_at: started,
    last_interruption_at: null,
  };
  const now = LAUNCH_MS + 20 * 60_000;
  const result = Uptime.applyObservation({
    now,
    launchAt: LAUNCH,
    key: KEY,
    previousState: previous,
    observation: { ok: true, lastSeen: new Date(now - 16 * 60_000).toISOString() },
  });
  assert.equal(result.status.state, "interrupted");
  assert.equal(result.state.streak_started_at, null);
  assert.equal(result.state.last_interruption_at, new Date(now).toISOString());
});

test("recovery starts a new streak at the next live observation", () => {
  const previous = {
    streak_started_at: null,
    last_observed_at: new Date(LAUNCH_MS + 60_000).toISOString(),
    last_interruption_at: new Date(LAUNCH_MS + 20 * 60_000).toISOString(),
  };
  const recoveredAt = LAUNCH_MS + 25 * 60_000;
  const result = Uptime.applyObservation({
    now: recoveredAt + 1_000,
    launchAt: LAUNCH,
    key: KEY,
    previousState: previous,
    observation: { ok: true, lastSeen: new Date(recoveredAt).toISOString() },
  });
  assert.equal(result.status.state, "live");
  assert.equal(result.state.streak_started_at, new Date(recoveredAt).toISOString());
  assert.equal(result.state.last_interruption_at, previous.last_interruption_at);
});

test("source failure keeps the previous live state", () => {
  const started = new Date(LAUNCH_MS + 60_000).toISOString();
  const previous = {
    streak_started_at: started,
    last_observed_at: new Date(LAUNCH_MS + 5 * 60_000).toISOString(),
    last_interruption_at: null,
  };
  const result = Uptime.applyObservation({
    now: LAUNCH_MS + 6 * 60_000,
    launchAt: LAUNCH,
    key: KEY,
    previousState: previous,
    observation: { ok: false, error: "timeout" },
  });
  assert.equal(result.keptPrevious, true);
  assert.equal(result.status.state, "live");
  assert.deepEqual(result.state, previous);
});

test("display hours tick forward from streak_started_at while live", () => {
  const started = LAUNCH_MS + 60_000;
  const status = {
    state: "live",
    streak_started_at: new Date(started).toISOString(),
    last_observed_at: new Date(started + 2 * 3600_000).toISOString(),
  };
  assert.equal(Uptime.displayHours(status, started + 2 * 3600_000 + 10_000), 2);
});

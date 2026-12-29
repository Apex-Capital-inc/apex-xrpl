#!/usr/bin/env node
/**
 * Builds uptime-status.json from public validator observations.
 *
 * Interruption:
 * - xrpscan last_seen older than 15 minutes
 * - VHS agreement_1h missed > 0, or total == 0
 * - a UTC daily report with missed > 0
 * - a missing UTC day between the first and last report
 *
 * Daily reports cannot name the hour of a past miss, so the streak starts
 * at 00:00 UTC on the day after the last interrupted day.
 */
import { writeFileSync } from "node:fs";
import { readSiteConfig, validatePublicKey } from "./site-config.mjs";

const VHS = "https://data.xrpl.org/v1/network";
const XRPSCAN = "https://api.xrpscan.com/api/v1";
const STALE_MS = 15 * 60 * 1000;
const UA = "apex-xrpl-uptime/1.0";

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

function dayStamp(value) {
  return String(value || "").slice(0, 10);
}

function addUtcDays(day, count) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function computeUptimeStatus({ now, key, validator, reports, scan }) {
  const generatedAt = new Date(now).toISOString();
  if (!key) {
    return {
      generated_at: generatedAt,
      state: "pending",
      reason: "no_key",
      uninterrupted_hours: null,
      streak_started_at: null,
    };
  }

  const lastSeen = scan && scan.last_seen ? Date.parse(scan.last_seen) : NaN;
  const agreement1h = validator && validator.agreement_1h;
  const missed1h = agreement1h ? Number(agreement1h.missed) : NaN;
  const total1h = agreement1h ? Number(agreement1h.total) : NaN;
  const hasLastSeen = Number.isFinite(lastSeen);
  const stale = hasLastSeen ? now - lastSeen > STALE_MS : false;
  const recentMiss = Number.isFinite(missed1h) && (missed1h > 0 || total1h === 0);

  if (!validator && !scan) {
    return {
      generated_at: generatedAt,
      state: "unavailable",
      reason: "no_public_observation",
      uninterrupted_hours: null,
      streak_started_at: null,
    };
  }

  if (!hasLastSeen && !agreement1h) {
    return {
      generated_at: generatedAt,
      state: "unavailable",
      reason: "no_current_observation",
      uninterrupted_hours: null,
      streak_started_at: null,
    };
  }

  if (!Array.isArray(reports) || reports.length === 0) {
    return {
      generated_at: generatedAt,
      state: "unavailable",
      reason: "no_daily_reports",
      uninterrupted_hours: null,
      streak_started_at: null,
      last_seen: scan && scan.last_seen ? scan.last_seen : null,
    };
  }

  const days = reports
    .map((row) => ({
      day: dayStamp(row.date),
      missed: Number(row.missed),
      total: Number(row.total),
    }))
    .filter((row) => row.day)
    .sort((a, b) => a.day.localeCompare(b.day));

  let lastInterruptedDay = null;
  for (let i = 0; i < days.length; i += 1) {
    const row = days[i];
    if (row.missed > 0) lastInterruptedDay = row.day;
    if (i > 0) {
      let cursor = addUtcDays(days[i - 1].day, 1);
      while (cursor < row.day) {
        lastInterruptedDay = cursor;
        cursor = addUtcDays(cursor, 1);
      }
    }
  }

  const interruptedNow = stale || recentMiss;
  if (interruptedNow) {
    return {
      generated_at: generatedAt,
      state: "interrupted",
      reason: stale ? "last_seen_stale" : "missed_validations_1h",
      uninterrupted_hours: 0,
      streak_started_at: null,
      last_seen: scan && scan.last_seen ? scan.last_seen : null,
      last_interrupted_day: lastInterruptedDay,
    };
  }

  const streakDay = lastInterruptedDay ? addUtcDays(lastInterruptedDay, 1) : days[0].day;
  const streakStartedAt = `${streakDay}T00:00:00.000Z`;
  const hours = Math.max(0, Math.floor((now - Date.parse(streakStartedAt)) / 3600000));
  return {
    generated_at: generatedAt,
    state: "live",
    reason: "observed_validations",
    uninterrupted_hours: hours,
    streak_started_at: streakStartedAt,
    last_seen: scan && scan.last_seen ? scan.last_seen : null,
    last_interrupted_day: lastInterruptedDay,
    agreement_1h: agreement1h || null,
  };
}

async function main() {
  const cfg = readSiteConfig();
  const key = validatePublicKey(cfg.VALIDATOR_PUBLIC_KEY);
  const now = Date.now();
  let payload;
  if (!key) {
    payload = computeUptimeStatus({ now, key: "", validator: null, reports: null, scan: null });
  } else {
    const encoded = encodeURIComponent(key);
    const [validator, reportsBody, registry] = await Promise.all([
      getJson(`${VHS}/validator/${encoded}`).catch(() => null),
      getJson(`${VHS}/validator/${encoded}/reports`).catch(() => null),
      getJson(`${XRPSCAN}/validatorregistry`).catch(() => null),
    ]);
    const scan = Array.isArray(registry)
      ? registry.find((row) => row && (row.master_key === key || row.validation_public_key === key))
      : null;
    payload = computeUptimeStatus({
      now,
      key,
      validator,
      reports: reportsBody && reportsBody.reports,
      scan,
    });
    payload.public_key = key;
  }
  writeFileSync("uptime-status.json", JSON.stringify(payload, null, 2) + "\n");
  console.log(JSON.stringify(payload));
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith("compute-uptime.mjs");
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

#!/usr/bin/env node
/**
 * Poll public validator observations and persist streak state.
 * Uses the same applyObservation() implementation as the browser.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { readSiteConfig, validateLaunchAt, validatePublicKey } from "./site-config.mjs";

const require = createRequire(import.meta.url);
const Uptime = require("../uptime-core.js");

const VHS = "https://data.xrpl.org/v1/network";
const XRPSCAN = "https://api.xrpscan.com/api/v1";
const UA = "apex-xrpl-uptime/1.0";

function argValue(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function readJson(path, fallback, required) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    if (required) throw new Error(`Unable to read required state file ${path}: ${err.message}`);
    return fallback;
  }
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

async function observe(key) {
  const encoded = encodeURIComponent(key);
  try {
    const [registry, validator] = await Promise.all([
      getJson(`${XRPSCAN}/validatorregistry`),
      getJson(`${VHS}/validator/${encoded}`).catch(() => null),
    ]);
    if (!Array.isArray(registry)) throw new Error("validatorregistry is not a list");
    const scan = registry.find((row) => row && (row.master_key === key || row.validation_public_key === key)) || null;
    return {
      ok: true,
      lastSeen: scan && scan.last_seen ? scan.last_seen : null,
      agreement1h: validator && validator.agreement_1h ? validator.agreement_1h : null,
    };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
}

async function main() {
  const cfg = readSiteConfig();
  const key = validatePublicKey(cfg.VALIDATOR_PUBLIC_KEY);
  const launchAt = validateLaunchAt(cfg.LAUNCH_AT);
  const now = Date.now();
  const statePath = resolve(argValue("--state", "uptime-state.json"));
  const statusPath = resolve(argValue("--status", "uptime-status.json"));
  const requireState = process.argv.includes("--require-state");
  const previous = readJson(statePath, Uptime.emptyState(), requireState);

  if (!key || now < Date.parse(launchAt)) {
    const result = Uptime.applyObservation({
      now,
      launchAt,
      key,
      previousState: previous,
      observation: { ok: true, lastSeen: null },
    });
    console.log(JSON.stringify({ skipped: true, reason: result.status.reason }));
    return;
  }

  const observation = await observe(key);
  const result = Uptime.applyObservation({
    now,
    launchAt,
    key,
    previousState: previous,
    observation,
  });
  writeJson(statePath, result.state);
  writeJson(statusPath, result.status);
  console.log(JSON.stringify(result.status));
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith("compute-uptime.mjs");
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

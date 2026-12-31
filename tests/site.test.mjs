import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ROOT = new URL("..", import.meta.url);

function read(name) {
  return readFileSync(new URL(name, ROOT), "utf8");
}

function loadI18n() {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(read("i18n.js"), context);
  return context.window.APEX_XRPL_I18N;
}

function lin(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const value = hex.replace("#", "");
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const KEY = "nHBRhtk5BG69iqVpgkZnxf8mmyZp2WP3Rd1fg1YHSo4YeDgpcNoH";
const PENDING_FR = "Les indicateurs du validateur apparaîtront après son activation, le 1er janvier à 0 h 00 min 01 s HNE.";
const ACTIVATION_FR = "Activation en cours, premières données publiques attendues sous peu";
const DOMAIN_FR = "Vérification du domaine en cours";
const SLOGAN = "Building a Better Tomorrow, Together";

test("pre-launch copy replaces the unpublished-key message in three languages", () => {
  const i18n = loadI18n();
  assert.equal(i18n.fr.pendingKey, PENDING_FR);
  assert.equal(i18n.fr.faq.find((item) => item.q.includes("en attente")).a, PENDING_FR);
  assert.match(i18n.en.pendingKey, /January 1/);
  assert.match(i18n.en.pendingKey, /12:00:01/);
  assert.match(i18n.es.pendingKey, /1 de enero/);
  assert.match(i18n.es.pendingKey, /0:00:01/);
  for (const lang of ["fr", "en", "es"]) {
    const faq = i18n[lang].faq.map((item) => item.a).join("\n");
    assert.equal(i18n[lang].pendingKey, i18n[lang].faq.find((item) => /attente|pending|pendientes/.test(item.q)).a);
    assert.equal(faq.includes("not published yet"), false);
    assert.equal(i18n[lang].pendingKey.includes("n'est pas encore publiée"), false);
  }
});

test("activation and domain-verification copy exists in three languages", () => {
  const i18n = loadI18n();
  assert.equal(i18n.fr.activationPending, ACTIVATION_FR);
  assert.equal(i18n.fr.domainVerifying, DOMAIN_FR);
  assert.ok(i18n.en.activationPending);
  assert.ok(i18n.es.activationPending);
  assert.ok(i18n.en.domainVerifying);
  assert.ok(i18n.es.domainVerifying);
  assert.equal(i18n.fr.verifySteps.length, 3);
  assert.equal(i18n.en.verifySteps.length, 3);
  assert.equal(i18n.es.verifySteps.length, 3);
});

test("public page exposes the master key, share tags, slogan, and related links", () => {
  const html = read("index.html");
  const config = read("config.js");
  assert.match(html, new RegExp(KEY));
  assert.match(html, /id="copy-key"/);
  assert.match(html, /https:\/\/xrpscan.com\/validator\/nHBRhtk5BG69iqVpgkZnxf8mmyZp2WP3Rd1fg1YHSo4YeDgpcNoH/);
  assert.match(html, /\/.well-known\/xrp-ledger.toml/);
  assert.match(html, /https:\/\/apexcapital.finance\/apex-atlas/);
  assert.match(html, /https:\/\/apexcapital.finance\/institut/);
  assert.match(html, new RegExp(SLOGAN));
  assert.match(config, new RegExp(SLOGAN));
  assert.match(html, /property="og:image" content="https:\/\/xrpl.apexcapital.finance\/og-image.png"/);
  assert.match(html, /property="og:url" content="https:\/\/xrpl.apexcapital.finance\/"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /name="twitter:image" content="https:\/\/xrpl.apexcapital.finance\/og-image.png"/);
  assert.match(html, /n'est pas affiliée à la XRP Ledger Foundation|data-i18n="disclaimer"/);
});

test("share image is 1200x630", () => {
  const buf = readFileSync(new URL("og-image.png", ROOT));
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  assert.equal(buf.readUInt32BE(16), 1200);
  assert.equal(buf.readUInt32BE(20), 630);
});

test("active blue button contrast is at least 4.5:1", () => {
  const css = read("styles.css");
  const match = css.match(/--blue-active:\s*(#[0-9a-fA-F]{6})/);
  assert.ok(match);
  assert.ok(contrast("#ffffff", match[1]) >= 4.5);
});

test("launch formatting keeps seconds and ledger close time uses America/Toronto", () => {
  const app = read("app.js");
  assert.match(app, /min " \+ second \+ " s/);
  assert.match(app, /timeZone: "America\/Toronto"/);
  assert.match(app, /formatTorontoDateTime\(n\.closeTime\)/);
  assert.match(app, /activationWaiting\(\)/);
  assert.match(read("config.js"), /2027-01-01T00:00:01-05:00/);
});

test("site copy avoids first-validator claims, em dashes, and secret material", () => {
  const files = ["index.html", "i18n.js", "app.js", "config.js", "styles.css"].map(read).join("\n");
  assert.equal(/premier canadien/i.test(files), false);
  assert.equal(/\bfirst canadian\b/i.test(files), false);
  assert.equal(files.includes("\u2014"), false);
  assert.equal(/validator[_-]?token|PRIVATE KEY|sEd[1-9A-HJ-NP-Za-km-z]{20,}/.test(files), false);
});

test("xrp-ledger.toml still publishes the master key and attestation", () => {
  const toml = read(".well-known/xrp-ledger.toml");
  const config = read("config.js");
  assert.match(toml, new RegExp(`public_key = "${KEY}"`));
  assert.match(config, new RegExp(KEY));
  assert.match(toml, /attestation = "3281F2C7060133A4DC9A081BC374B11875E99971683B90D9545C6BEDA81C9807D4B428BB35E91646421330A1C4CFF4DC421A4E03CA324F5C0F7814A6C1118801"/);
});

test("uptime core remains loadable", () => {
  const Uptime = require("../uptime-core.js");
  assert.equal(typeof Uptime.applyObservation, "function");
});

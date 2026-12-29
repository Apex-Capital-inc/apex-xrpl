#!/usr/bin/env node
/**
 * Regenerates the [[VALIDATORS]] block in .well-known/xrp-ledger.toml
 * from config.js. Accepts only a public key and attestation.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  readSiteConfig,
  validateAttestation,
  validatePublicKey,
} from "./site-config.mjs";

const TOML_PATH = ".well-known/xrp-ledger.toml";

function stripValidators(toml) {
  return toml
    .replace(/\n?\[\[VALIDATORS\]\][\s\S]*?(?=\n\[\[|\n\[[A-Z]|$)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd() + "\n";
}

function validatorsBlock(publicKey, attestation) {
  return [
    "",
    "[[VALIDATORS]]",
    `public_key = "${publicKey}"`,
    `attestation = "${attestation}"`,
    'network = "main"',
    'owner_country = "ca"',
    'server_country = "ca"',
    "",
  ].join("\n");
}

const cfg = readSiteConfig();
const publicKey = validatePublicKey(cfg.VALIDATOR_PUBLIC_KEY);
const attestation = validateAttestation(cfg.VALIDATOR_ATTESTATION);

if (Boolean(publicKey) !== Boolean(attestation)) {
  throw new Error("Set both VALIDATOR_PUBLIC_KEY and VALIDATOR_ATTESTATION, or leave both empty.");
}

let toml = stripValidators(readFileSync(TOML_PATH, "utf8"));
if (publicKey && attestation) {
  toml = toml.trimEnd() + "\n" + validatorsBlock(publicKey, attestation);
}

writeFileSync(TOML_PATH, toml);
console.log(
  publicKey
    ? "Wrote [[VALIDATORS]] block from config.js"
    : "Left xrp-ledger.toml without a [[VALIDATORS]] block"
);

import { readFileSync } from "node:fs";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const MASTER_KEY_RE = new RegExp(`^n[${BASE58}]{24,64}$`);
const ATTESTATION_RE = /^[0-9A-Fa-f]{64,512}$/;
const SECRET_HINT_RE = /(^s[1-9A-HJ-NP-Za-km-z]{20,}$)|(^eyJ)|PRIVATE KEY|validator[_-]?token|secret/i;

export function readSiteConfig(path = "config.js") {
  const text = readFileSync(path, "utf8");
  const pick = (name) => {
    const match = text.match(new RegExp(`${name}\\s*:\\s*"([^"]*)"`));
    return match ? match[1].trim() : "";
  };
  return {
    VALIDATOR_PUBLIC_KEY: pick("VALIDATOR_PUBLIC_KEY"),
    VALIDATOR_ATTESTATION: pick("VALIDATOR_ATTESTATION"),
    LAUNCH_AT: pick("LAUNCH_AT"),
    DOMAIN: pick("DOMAIN"),
    TOML_PATH: pick("TOML_PATH") || "/.well-known/xrp-ledger.toml",
  };
}

export function assertPublicCredential(label, value) {
  if (!value) return;
  if (SECRET_HINT_RE.test(value)) {
    throw new Error(`${label} looks like a seed, private key, or token. Only a public key or attestation is accepted.`);
  }
}

export function validatePublicKey(value) {
  if (!value) return "";
  assertPublicCredential("VALIDATOR_PUBLIC_KEY", value);
  if (!MASTER_KEY_RE.test(value)) {
    throw new Error("VALIDATOR_PUBLIC_KEY must be an XRPL master public key in base58, starting with n.");
  }
  return value;
}

export function validateAttestation(value) {
  if (!value) return "";
  assertPublicCredential("VALIDATOR_ATTESTATION", value);
  if (!ATTESTATION_RE.test(value) || value.length % 2 !== 0) {
    throw new Error("VALIDATOR_ATTESTATION must be an even-length hexadecimal attestation.");
  }
  return value.toUpperCase();
}

export function validateLaunchAt(value) {
  const ms = Date.parse(value);
  if (!value || Number.isNaN(ms)) {
    throw new Error("LAUNCH_AT must be an ISO-8601 timestamp.");
  }
  return value;
}

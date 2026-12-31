/** Single public configuration for the Apex XRPL validator page. */
window.APEX_XRPL_CONFIG = {
  /** Validator master public key (base58, starts with n). */
  VALIDATOR_PUBLIC_KEY: "nHBRhtk5BG69iqVpgkZnxf8mmyZp2WP3Rd1fg1YHSo4YeDgpcNoH",
  /** Domain attestation hex from `validator-keys set_domain`. */
  VALIDATOR_ATTESTATION: "3281F2C7060133A4DC9A081BC374B11875E99971683B90D9545C6BEDA81C9807D4B428BB35E91646421330A1C4CFF4DC421A4E03CA324F5C0F7814A6C1118801",
  /** Public launch instant. Before this, the page shows a countdown and does not present the validator as live. */
  LAUNCH_AT: "2027-01-01T00:00:01-05:00",
  DOMAIN: "xrpl.apexcapital.finance",
  TOML_PATH: "/.well-known/xrp-ledger.toml",
  COMPANY: "Apex Capital Inc.",
  LOCATION: "Québec, Canada",
  SLOGAN: "Building a Better Tomorrow, Together",
};

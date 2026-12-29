/** Single public configuration for the Apex XRPL validator page. */
window.APEX_XRPL_CONFIG = {
  /** Validator master public key (base58, starts with n). Leave empty until launch. */
  VALIDATOR_PUBLIC_KEY: "",
  /** Domain attestation hex from `validator-keys set_domain`. Leave empty until launch. */
  VALIDATOR_ATTESTATION: "",
  /** Public launch instant. Before this, the page shows a countdown and does not present the validator as live. */
  LAUNCH_AT: "2027-01-01T00:00:01-05:00",
  DOMAIN: "xrpl.apexcapital.finance",
  TOML_PATH: "/.well-known/xrp-ledger.toml",
  COMPANY: "Apex Capital Inc.",
  LOCATION: "Québec, Canada",
  SLOGAN: "Building A Better Tomorrow Together",
};

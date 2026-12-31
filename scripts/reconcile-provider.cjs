// Read a saved Nigerian list-banks response. Never send credentials or edit source.
const { readFileSync } = require("node:fs");
const { Nuban, PaymentProvider } = require("../dist");
const [, , provider, path] = process.argv;
if (!Object.values(PaymentProvider).includes(provider) || !path) {
  throw new Error("Usage: node scripts/reconcile-provider.cjs PAYSTACK|FLUTTERWAVE file.json");
}
const input = JSON.parse(readFileSync(path, "utf8"));
const data = Array.isArray(input) ? input : input.data;
const paystack = provider === PaymentProvider.PAYSTACK;
if (
  !Array.isArray(data) ||
  (!Array.isArray(input) && input.status !== (paystack ? true : "success"))
) {
  throw new Error("Expected a successful Nigerian bank directory response");
}

const shared = {
  "Olabisi Onabanjo University Microfinance Bank": "olabisi_onabanjo_university_microfinance",
  "Shepherd Trust Microfinance Bank": "sherperd_trust_microfinance_bank",
  "Jubilee Life Mortgage Bank": "jubilee_life",
};
const aliases = {
  PAYSTACK: {
    ...shared,
    "9mobile 9Payment Service Bank": "9_payment_solutions_bank",
    "Airtel Smartcash PSB": "smartcash_payment_service_bank",
    "MTN Momo PSB": "momo_payment_service_bank",
    "Zenith Eazy Wallet": "zenith_easy_wallet",
    "FSDH Merchant Bank Limited": "fsdh",
    "Cooperative Mortgage Bank": "coop_mortgage_bank",
    "Lagos Building Investment Company Plc.": "lagos_building_and_investment_company",
    "NIRSAL MICROFINANCE": "nirsal_national_microfinance_bank",
    "FirstTrust Mortgage Bank Nigeria": "first_trust_mortgage_bank_plc",
    "U and C MFB": "u_c_microfinance_bank",
    "U&C Microfinance Bank Ltd (U AND C MFB)": "u_c_microfinance_bank",
    "Kuda Bank": "kuda_microfinance_bank",
    "Citibank Nigeria": "citi_bank",
    "Ecobank Nigeria": "ecobank",
    "Union Bank of Nigeria": "union_bank",
    "OPay Digital Services Limited (OPay)": "opay",
    "IMPERIAL HOMES MORTAGE BANK": "imperial_homes_mortgage_bank",
    "Sparkle Microfinance Bank": "sparkle",
  },
  FLUTTERWAVE: {
    ...shared,
    "9 Payment Service Bank": "9_payment_solutions_bank",
    "Momo Psb": "momo_payment_service_bank",
    "FSDH Merchant Bank": "fsdh",
    "NIRSAL Microfinance Bank": "nirsal_national_microfinance_bank",
    "Central Bank Of Nigeria": "cbn",
    "Lagos Building Investment Company": "lagos_building_and_investment_company",
    "Jubilee-Life Mortgage  Bank": "jubilee_life",
    "Assets Matrix Microfinance Bank": "assetmatrix_microfinance_bank",
    "Girei Microfinance Bank": "girei_microfinanace_bank",
    "BRIDGEWAY MICROFINANCE BANK": "bridgeway_microfinanace_bank",
    "Polyuwanna Microfinance Bank": "polyunwana_microfinance_bank",
    "Titan-Paystack": "paystack_titan",
    "U And C Microfinance Bank": "u_c_microfinance_bank",
    "UNN MFB": "university_of_nigeria_nsukka_microfinance_bank",
    "Navy Microfinance Bank": "nigerian_navy_microfinance_bank",
    "Bayero Microfinance Bank": "bayero_university_microfinance_bank",
    "La  Fayette Microfinance Bank": "advans_la_fayette_microfinance_bank",
    "Homebase Mortgage": "homebase_mortgage_bank",
    "Eyowo MFB": "eyowo",
    "Beta-Access Yello": "access_yello_beta",
    "Federalpoly Nasarawamfb": "fedpoly_nasarawa_microfinance_bank",
    "GTBank Plc": "guarantee_trust_bank",
    Kuda: "kuda_microfinance_bank",
  },
};

function normalize(name) {
  return name
    .toLowerCase()
    .replace(/micro\s*finance\s*bank|mf\s*bank/g, "mfb")
    .replace(/\b(limited|ltd|plc)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

const rows = data.filter(
  (row) =>
    !paystack ||
    row.currency === undefined ||
    (row.active && row.country === "Nigeria" && row.currency === "NGN" && row.type === "nuban")
);
const candidates = rows.map(({ code, name }) => {
  if (typeof code === "string") code = code.trim();
  if (typeof name !== "string" || typeof code !== "string" || !/^[a-z0-9]+$/i.test(code)) {
    throw new Error("Invalid directory record");
  }
  const alias = aliases[provider][name];
  const hits = Nuban.banks.filter((bank) =>
    alias ? bank.slug === alias : normalize(bank.name) === normalize(name)
  );
  const bank = hits.length === 1 ? hits[0] : undefined;
  return { code, name, bank };
});

// Collapse identical listings. Never infer a mapping from a code alone.
const unique = candidates.filter(
  ({ code, name, bank }, index) =>
    candidates.findIndex(
      (row) => row.code === code && (bank ? row.bank === bank : row.name === name)
    ) === index
);
const matches = {};
const review = [];
for (const { code, name, bank } of unique) {
  let reason;
  if (!bank) reason = "unknown name";
  else if (bank.historicalReason || bank.slug === "nip_virtual_bank")
    reason = "historical or virtual";
  else if (unique.some((row) => row.code === code && row.bank !== bank)) reason = "shared code";
  // If multiple listed codes match the name, prefer a listed directory ID.
  else if (bank.code !== code && unique.some((row) => row.bank === bank && row.code !== code)) {
    reason = "multiple codes";
  }
  if (reason) review.push({ code, name, reason });
  else matches[bank.slug] = code;
}
const changes = Nuban.banks
  .filter((bank) => bank.providerCodes?.[provider] !== matches[bank.slug])
  .map((bank) => ({
    slug: bank.slug,
    existing: bank.providerCodes?.[provider],
    proposed: matches[bank.slug],
  }));
console.log(JSON.stringify({ provider, matches, review, changes }, null, 2));

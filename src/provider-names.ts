import type { PaymentProvider } from "./types";

const shared = {
  "Olabisi Onabanjo University Microfinance Bank": "olabisi_onabanjo_university_microfinance",
  "Shepherd Trust Microfinance Bank": "sherperd_trust_microfinance_bank",
  "Jubilee Life Mortgage Bank": "jubilee_life",
};
const aliases: Record<PaymentProvider, Record<string, string>> = {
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

export function normalizeInstitution(name: string) {
  return name
    .toLowerCase()
    .replace(/micro\s*finance\s*bank|mf\s*bank/g, "mfb")
    .replace(/\b(limited|ltd|plc)\b/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export function reviewedSlug(provider: PaymentProvider, name: string): string | undefined {
  const names = aliases[provider];
  return Object.prototype.hasOwnProperty.call(names, name) ? names[name] : undefined;
}

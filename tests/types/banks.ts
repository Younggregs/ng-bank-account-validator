import { Nuban, BankProperty, PaymentProvider, type Bank, type ReadonlyBank } from "../../dist";

const bank: ReadonlyBank = Nuban.banks[0];
// @ts-expect-error The shared directory cannot be replaced.
Nuban.banks = [];
// @ts-expect-error The shortlist cannot be reordered in place.
Nuban.weightedBanks.reverse();
// @ts-expect-error Lookup results reference the shared directory.
Nuban.getBank("000016", BankProperty.CODE)!.name = "Changed";
// @ts-expect-error Provider mappings are read-only.
bank.providerCodes!.PAYSTACK = "000";
// @ts-expect-error Aliases are read-only.
Nuban.searchBanks("GTB")[0].aliases!.push("New");

Nuban.getPossibleNubanBanks("0000014579", Nuban.banks).reverse();
Nuban.getProviderBanks(PaymentProvider.PAYSTACK, Nuban.weightedBanks).sort();
const custom: Bank = { ...bank, providerCodes: { ...bank.providerCodes } };
custom.name = "Custom";
custom.providerCodes!.PAYSTACK = "001";

export async function useListings(client: Nuban) {
  const result = await client.getBanks();
  if (!result.status) return;
  const matches = Nuban.searchBanks("", { banks: result.data });
  await client.validateAccount("0000014579", Nuban.rankBanks(matches)[0]);
  if (result.mode === "hybrid") {
    const ranked = Nuban.rankBanks(Nuban.searchBanks("", { banks: result.data }));
    return Nuban.getPossibleNubanBanks("0000014579", ranked)[0].mappingStatus;
  }
}

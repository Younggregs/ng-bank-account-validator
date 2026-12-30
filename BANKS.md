# Bank directory audit, 30 December 2026

The 554 records are a lookup directory. They do not establish current licensing,
account existence or whether a provider accepts a destination. Preserve stable
IDs and slugs when updating records. Edit only `src/constants/banks.ts`. Both public
lists are built from those records in directory order. Include a `weighted`
object to add a bank to the weighted subset. Keep the weighted ID stable,
set its legacy `oldCode` and `weight`, and provide a name only if its display
name differs. Use the slug to match records across lists.

## Evidence for changes

- [Kuda's own sort code](https://help.kuda.com/en/articles/8954669-faqs)
  gives the prefix 950211. [Interswitch](https://docs.interswitchgroup.com/docs/receiving-institutions)
  pairs TAJ Bank 000026 with institution 302, giving 000302 under the
  [CBN standard](https://www.cbn.gov.ng/out/2020/psmd/revised%20standards%20on%20nigeria%20uniform%20bank%20account%20number%20(nuban)%20for%20banks%20and%20other%20financial%20institutions%20.pdf).
  It also confirms historical Diamond 000005 and Access 000014 as distinct entries.
- Historical merger records cover [Diamond](https://www.accessbankplc.com/access/media/Financial-Report/Annual%20Reports/2019-Annual-Report.pdf),
  [Enterprise](https://businessday.ng/exclusives/article/heritage-bank-finally-seals-merger-deal-with-enterprise-bank-on-cbn-court-approvals/)
  and [Titan Trust](https://www.unionbankng.com/press-releases/union-bank-of-nigeria-completes-merger-with-titan-trust-bank/).
  Legacy account routing may depend on the provider.
- Licence revocations were matched by institution name against the CBN's
  [2023 gazette](https://www.cbn.gov.ng/Out/2023/CCD/Revocation%20of%20Operating%20Lice%20ONE.pdf)
  (27 records), [second 2023 schedule](https://www.cbn.gov.ng/Out/2023/CCD/Revoked%20License%20of%2047%20Microfinance.pdf)
  (4), [Heritage](https://www.cbn.gov.ng/Out/2024/CCD/CBN%20Press%20Release%20Heritage%20030624.pdf)
  (1), [Aso Savings](https://www.cbn.gov.ng/Out/2025/CCD/Aso%20Savings%20Union%20Homes%20Revocation.pdf)
  (1) and [July 2026 schedule](https://www.cbn.gov.ng/Out/2026/CCD/CBN%20Revokes%20Licenses%20of%2046%20Micofinance%20Banks.pdf)
  (9). These flags record historical events. Recheck later notices for reinstatement
  before making licensing decisions. Ambiguous matches such as NowNow Digital
  Systems versus Now Now Digital MFB were left unchanged.

## Reproduce the directory comparison

Run from the repository root with dependencies installed.

```sh
npm run build
curl -fsSL https://docs.interswitchgroup.com/docs/receiving-institutions.md -o /tmp/institutions.md
node scripts/audit-banks.cjs /tmp/institutions.md > /tmp/bank-review.jsonl
```

The Interswitch sample matched 164 codes and names ignoring punctuation,
spaces and case. Another 208 codes had differing names, including abbreviations.
182 codes were absent. Review each difference before changing data. For example,
the sample associates 000021 with Providus but the directory has Standard
Chartered. The sample alone cannot settle this conflict.

Of 32 stored prefixes, 28 participate in suggestions. The other four are
historical. The remaining 522 records have no prefix. A NIP code, a payment
provider identifier or a monthly reporting code alone cannot establish a
checksum prefix. Verify institution identity and the CBN code before adding
a mapping, then update the directory entry and run the directory tests.

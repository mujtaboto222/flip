# Compliance file

Working papers, written 2026-12-24 by an AI assistant, not a licensed lawyer. Drafts for a lawyer to check. "Fact" means read in a source; "Our reading" means an interpretation. The public texts are in src/site/legal.ts.

## 1. Who is who (our reading)
- **Dentist (or their clinic):** controller of patient data.
- **Operator:** processor for patient content; controller for accounts, view counts, reports and administrator actions.
- **Google Cloud:** our processor or subprocessor. Named list: /subprocessors. Update that page 30 days before adding anyone who handles patient content.
- **United States:** left out at launch (owner, 2026-12-24). `BLOCKED_COUNTRIES` in src/shared/config.ts stops onboarding; the Terms exclude US practice. This rests on the dentist's own answer. Switching it on needs a business associate agreement (BAA) with each dentist and with Google, Identity Platform instead of plain Firebase Auth, a state-law check, and a registered DMCA agent. Firebase Hosting and App Check were not named on Google's BAA list when read.

- **Local law:** the dentist confirms at sign-up that the rules where they practise allow their use (Terms §4, recorded through the Terms version; owner's decision, 2026-12-24). This moves the dentist's own duties to the dentist. It does not remove the operator's: data protection as controller and processor, transfers, breach notices, and acting on reports. **Lawyer:** confirm how far each country accepts it.

## 2. Records of processing (draft)
| Activity | Role | Data | Basis (EU/UK) | Where | Kept |
|---|---|---|---|---|---|
| Accounts and profile | controller | name, email, country, profession, profile | contract | Belgium; sign-in in the US | until deletion |
| Patient photos and notes | processor | health data, encrypted in the browser | dentist's instructions | Belgium | until the dentist deletes |
| Public books | processor | as above, but our servers hold the key | dentist's instructions | Belgium | until unpublished or deleted |
| Consent confirmations | controller | time, text version, kind | legitimate interests | Belgium | until account deletion (**lawyer: keep longer as evidence?**) |
| View counts | processor or controller (**lawyer**) | counts, no reader identity | legitimate interests | Belgium | see Privacy Policy |
| Reports | controller | reason, optional email | legal duty | Belgium | 2 years after closing |
| Administrator actions and notes | controller | who, what, why | legitimate interests | Belgium | 3 years |
| Proof kept after deletion (only if reported, taken down or suspended) | controller | name, email, reports, decisions, consent confirmations; no content | legal claims | Belgium | 3 years |
| Technical logs | controller, by Google | network address | security | Google | set by Google |

The bases follow GDPR. Saudi law does not allow legitimate interests for sensitive data; have the Saudi column added by the lawyer.

## 3. Impact assessment (draft DPIA)
Likely required: health data at scale, some of it about children, some published.

| Risk | What reduces it | What remains |
|---|---|---|
| Patient shown without consent | consent tick per case, import and public book, recorded; sample form; report button; take-down | we rely on the dentist's word |
| Patient recognised | eye blur, manual covers, metadata removed | a covered face can still be recognised; blur can miss |
| Link passed on | password, replace or withdraw link | saved copies cannot be recalled |
| Breach of our servers | encryption in the browser; wrapped keys only | public books, profiles and account data are readable |
| Keys lost | recovery key, passphrase, warnings | content is gone |
| Take-down undone | publishing is refused while taken down (fixed 2026-12-24) | none known |
| Access from Saudi Arabia to EU data | administrators see no private clinical content | needs a transfer safeguard |

## 4. Transfers (outline)
1. EU/UK dentist to operator in Saudi Arabia: no EU adequacy decision for Saudi Arabia. Standard clauses (EU 2021/914, UK addendum). **Lawyer:** module and annexes, given that the operator itself may fall under GDPR.
2. Saudi dentist to Belgium: Saudi standard clauses (text may not be altered) and a transfer risk assessment. **Lawyer:** who signs, and whether each dentist must also assess.
3. **Watch:** draft PDPL amendments (consultation closed 5 Nov 2026) would keep data in the Kingdom. If adopted, EU-only storage may not be lawful for Saudi patients. Before production, decide whether to wait, or add a Saudi region.
4. Public-sector data (government hospitals) must stay in the Kingdom under the cloud rules. Tell those dentists not to use the service until a lawyer clears it.

## 5. If there is a breach
Clock starts when anyone on our side becomes aware.
1. **First hour:** write down the time and what is known. Stop the leak: suspend the account, unpublish, rotate keys, disable the function. Do not delete logs.
2. **Same day:** which people, countries and data; was it encrypted; were keys, public books or profiles involved.
3. **Within 48 hours:** tell affected dentists (promise in the DPA).
4. **Within 72 hours:** authorities where we are controller: SDAIA (Saudi Arabia), the EU authority or authorities, the UK ICO. Dentists report for their patients; help them.
5. **Without undue delay:** tell the people at risk, in plain words.
6. **After:** record cause, effect and fixes, even when nothing had to be reported.
Contacts to fill in: lawyer, insurer, EU representative, UK representative.

## 6. Reports and take-downs
1. Look at the Admin page every working day. Patient and child reports first.
2. Acknowledge at once if an email was given (UK complaints: within 30 days at the latest).
3. Public book: look at it. Private book: we cannot open it; weigh the description, and ask the owner for the consent.
4. Decide as a person. Take down with a reason that the owner can understand; it shows in their app. Do not name the patient or reporter.
5. Tell the reporter the outcome and how to object. Review objections with fresh eyes.
6. Threat to life or safety: tell the police. Suspected child sexual abuse: do not copy it; report it.
Replies are sent by hand from the support mailbox, which does not exist yet.

### Evidence, and other requests
- **Write it down.** Admin, Audit log, "Add a note": record every request or message that reaches us outside the app (patient email, call, order). The log is kept 3 years.
- **Account deleted during a complaint.** If a portfolio was reported or taken down, or the account was suspended, deleting the account keeps an `evidence` record for 3 years (owner's name and email, reports, take-down reasons, consent confirmations; no photos, notes or keys). Read it in the Firebase console, collection `evidence`. Only for answering an authority or defending a claim.
- **Order or request from an authority** (court, regulator, police; Saudi or foreign): do not answer by email alone. Check who sent it and the legal basis; ask the lawyer; give only what it names and only what we hold (account details, public books, reports; we cannot open private books); tell the dentist first unless forbidden; note it in the log. A foreign order for Saudi-held data may conflict with Saudi law: lawyer first.
- **Counter-notice** (report page): forward it to the reporter. If they start no legal action within 10 working days, restore the portfolio. This period is borrowed from US practice; **lawyer:** is it right here?
- **Late reports.** The Reports tab marks patient and consent reports "late" after 3 days.
- **Legal versions.** `src/site/legal.test.ts` archives each accepted text in docs/legal-archive. Before launch the files may be regenerated (`npx vitest run src/site -u`). After launch never edit one: change the text, raise the version in config.ts, and let the test write the new file.

## 7. When payments start (not built)
- Saudi E-Commerce Law: show name, address, contact and commercial registration; total price and terms before paying; invoice; 7-day cancellation if unused.
- EU: withdrawal button for consumers; clear order button. EU and UK VAT on digital services may be due from the first consumer sale. **Accountant.**
- UK: new subscription rules expected spring 2027.
- All: price with tax, renewal and cancellation shown before paying; cancel online as easily as joining; reminder before yearly renewal.

## 8. If dentists sell books (not built)
- Separate written patient consent for paid use. The sample form has the box.
- If buyers pay on our page, EU VAT law may treat us as the seller, and we may become a marketplace with duties to identify traders.
- Selling patient photographs is much harder to defend under Saudi rules. Get written advice before building.

## 9. Models and other people's work
- public/licenses.txt lists dependencies (`node tools/licenses.mjs`).
- **Open:** the page-turn geometry in src/viewer/curl.ts follows "Book Page Curl" by shadcnspace; its licence is not verified.
- **Open:** photo-type.onnx and profile-eye.onnx were trained on patient photographs. Confirm the right to use them for this.
- **Open:** the name Folio Studio is used by at least three other products. Choose and search a new one.

## 10. Scenarios that could cause problems, and what covers them
Plain-language table in the risk report (Claude Doc "Legal risk report for launch"). Summary of what was added for them: Terms sections 2, 5, 6, 7, 12, 14, 15; Privacy sections 2 and 5; report page (clinic or university objections, counter-notice, security reports, identity check); evidence kept after deletion; audit notes; late-report flag; legal text archive.

Things a website cannot fix, all for the owner and the lawyers:
- **The operator is a person living in Saudi Arabia with no Saudi company.** The E-Commerce Law asks the provider to show its commercial registration, and fines go up to SAR 1M. A Saudi citizen may be able to use a freelance document (issued by the Ministry of Human Resources; covers about 80 listed professions, no premises; whether it covers running software is **unverified**, and [Salla's FAQ](https://help.salla.sa/en/article/freelance-certificate-productive-families-document-faq/k84an3n6swow9upry8xoa0xl.md) says foreigners cannot hold one). A company formed abroad but managed from Saudi Arabia may count as Saudi-resident for tax if its [central management is in Saudi Arabia](https://taxsummaries.pwc.com/saudi-arabia/corporate/corporate-residence). **Saudi lawyer and accountant:** which structure, and what to show on the site.
- No limit of liability binds patients, regulators or courts; only a company limits personal risk.
- Dentists' own licence rules, and the owner's own as a dentist.

## 11. Yearly, and when something changes
Review this file, the providers page, the dentist advertising rules and the PDPL amendments. If a legal text changes in substance, raise its version in src/shared/config.ts `LEGAL`; users are asked again.

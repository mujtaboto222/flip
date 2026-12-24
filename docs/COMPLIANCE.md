# Compliance file

Working papers, written 2026-12-24 by an AI assistant, not a licensed lawyer. Drafts for a lawyer to check. "Fact" means read in a source; "Our reading" means an interpretation. The public texts are in src/site/legal.ts.

## 1. Who is who (our reading)
- **Dentist (or their clinic):** controller of patient data.
- **Operator:** processor for patient content; controller for accounts, view counts, reports and administrator actions.
- **Google Cloud:** our processor or subprocessor. Named list: /subprocessors. Update that page 30 days before adding anyone who handles patient content.
- **United States: open, like every country (owner, 2026-12-24, after first choosing to leave it out).** The dentist confirms at sign-up that local law allows their use, and Terms section 4 puts that duty on them and says we sign no business associate agreements and do not promise HIPAA compliance. **Residual risk the owner accepts:** [HHS](https://www.hhs.gov/hipaa/for-professionals/special-topics/health-information-technology/cloud-computing/index.html) says a cloud provider that stores only encrypted health data, without the key, is still a business associate. That status comes from the law, not from our Terms, so a US dentist's agreement cannot remove it: a US dentist needs a business associate agreement with us, and we would need one with Google. Google's HIPAA list names Firestore, Cloud Storage, Cloud Run functions, Identity Platform and Logging, not Firebase Hosting, plain Firebase Auth or App Check (as read 2026-12-24). Other US exposure: state health-privacy laws (for example Washington's My Health My Data Act), the FTC, breach-notice laws, and a DMCA agent (report page has a blank). **US lawyer:** how likely is enforcement against a small non-US provider, and is "no BAA, dentist's duty" a position that holds? **Options if the risk is too high later:** block the US (needs a country block; the one we had was removed), or offer a BAA path (Identity Platform, Google BAA, a US lawyer's template).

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

### What the server enforces (not only the app)
Publishing is refused unless the account has accepted the Terms, and publishing to everyone (Public) is refused unless the dentist's public confirmation is on record for that portfolio (functions/src/publish.ts, tested). Open reports are counted on the Admin link in the app; there is no email alert yet, so the Admin page must be opened daily.

### Second round of scenarios: procedures
- **A patient withdraws consent.** Ask the dentist to delete the case or photos and press Publish changes (or unpublish). If they do not answer, take the portfolio down (reason: consent withdrawn) and note it in the log. Copies others saved cannot be recalled; say so to the patient.
- **Two people claim the same portfolio or account** (partners, ex-employee, employer). Do not decide ownership. Deal with the account holder, ask both for written statements, freeze (take down) only if a court orders it or both credible claims conflict, and send them to a court or a lawyer (Terms 7).
- **Lost or stolen device, or leaked password.** The dentist uses Settings, Account, "Sign out on all devices", then resets the password. If they cannot, suspend the account (Admin) until they can. Cached encrypted photos stay on the device until its browser data is cleared; without the passphrase they cannot be opened.
- **Illegal or harmful, non-clinical content** (report reason "illegal"). Look at the report the same day. For a Public book, look at the book. Child sexual abuse material: do not copy or share it; take the book down, note it in the log, and report it to the authorities through the lawyer's route.
- **Someone claims to be a dentist but is not** (Terms 2). Ask for proof of registration; suspend the account if it is not given within 14 days.
- **Owner unreachable or ill (continuity).** Keep, outside the project, a sealed note for a trusted person: access to the Google account (with its recovery options), the domain, the PayPal account and the support mailbox; what to tell users; and the order of steps: switch off new sign-ups, email all users that the service ends, give 60 days, let them download their data (Settings), then delete. Keep billing healthy: if the Google bill fails, Google may suspend the project. Review this note every six months.
- **Google closes the project or raises prices.** The service is not a backup (Terms 12) and users can download their data, which is the only copy we can offer, because we cannot read their cases. Keep the budget alert real, keep the code in the private repository, and keep a recent list of user emails (the Admin page) outside Firebase for notices.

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

Second round (2026-12-24): rare-condition and child identification, other people's work and lecture slides, a joint case with another dentist, withdrawal after publishing, ex-partner claims, lost devices (new "Sign out on all devices"), continuity, provider changes, fake dentists, illegal non-clinical content (new report reason), AI sorting mistakes, misleading before/after (retouching warning in the photo editor), recipients passing a private link on (reminder in the reader), embedding, analytics. Added: Terms 2, 3, 5, 7, 9, 14, consent form ticks (own website or social media; rare condition), the procedures in section 6.

Things a website cannot fix, all for the owner and the lawyers:
- **The operator is, for now, a person living in Saudi Arabia with no company (owner, 2026-12-24: launch small first; a UAE company is a later plan, nothing of it is applied to the app or pages).** See section 12 for the small launch and section 13 for the UAE research. Without a company, the Saudi E-Commerce Law asks the provider to show a commercial registration, with fines up to SAR 1M; a Saudi freelance document is for citizens only (about 80 listed professions, no premises; whether it covers running software is **unverified**: [Salla's FAQ](https://help.salla.sa/en/article/freelance-certificate-productive-families-document-faq/k84an3n6swow9upry8xoa0xl.md)).
- No limit of liability binds patients, regulators or courts; only a company limits personal risk.
- Dentists' own licence rules, and the owner's own as a dentist.

## 11. Yearly, and when something changes
Review this file, the providers page, the dentist advertising rules and the PDPL amendments. If a legal text changes in substance, raise its version in src/shared/config.ts `LEGAL`; users are asked again.

## 12. Launching small, as an individual (owner's decision, 2026-12-24)
The owner launches small without a company to learn whether the service earns money. No UAE or Saudi specifics go into the pages or the app for this. Honest summary: the Terms limit what users can claim, but they do not bind patients, regulators or courts, so the owner carries the risk personally.

**Personal exposure.** Patient or regulator claims reach the owner's own money. Saudi PDPL fines go up to SAR 5M, and deliberately disclosing sensitive data to harm or benefit can mean prison (CMS source in section 4 notes). The E-Commerce Law asks the provider for a commercial registration (fines up to SAR 1M, blocking); our reading is that a free, invitation-only test is less likely to count than a paid public service. Contracts with Google and PayPal are in the owner's name. EU and UK law can reach the owner if EU or UK dentists are targeted.

**Keeping it small.**
- Invite only, 10 to 30 known dentists, each told it is a test. Sign-up is open today; an invite code is **not built**.
- Free, no paid plans. Test demand with the demo book and a waitlist, which need no patient photo. The first charge brings invoices, tax, consumer rights and the registration rule: ask a lawyer first. The existing Saudi PayPal Business account is the route later (**not checked** for subscriptions to an individual).
- Saudi dentists only; no marketing to the EU or UK.
- Operator details: blank names make a weak contract and do not meet disclosure rules. For a closed pilot use the owner's own name and a free support email (owner's call; Terms section 15 allows moving to a company). Keep the pages closed to the public otherwise.

**Before the first real patient photo is uploaded** (all true):
- [ ] Not the dev site. Real patient data only on a production project set up as docs/LAUNCH_CHECKLIST.md section C says.
- [ ] Written patient consent for the way the photo is used, and the clinic or hospital agrees. Includes the owner's own patients.
- [ ] A Saudi lawyer has answered the photo-rules and Public-book questions, or every invited dentist uses private links only (the app cannot force it).
- [ ] A support email read daily and the Admin reports checked daily.
- [ ] The breach steps (section 5) have their contacts filled in.
- [ ] Each invited dentist has been told in writing: test, draft texts, no guarantee, lost keys cannot be recovered.

**Cannot be made safe without a company:** personal liability for patient or regulator claims; taking payments from the public; strangers signing up in Saudi Arabia, the EU or the UK. If a test needs any of these, form the company first.

## 13. Later: the UAE company (future plan; applies to nothing yet)
The owner may register a company in the UAE once the test shows the service is worth it, and would keep living in Saudi Arabia. Do not apply any of this to the pages or the app now. "Fact" = read in the source named. "Reading" = ours, for a lawyer. Sources fetched on 2026-12-24 unless noted; several are law-firm or adviser pages, not the law itself.

| Topic | What we found | Ask |
| --- | --- | --- |
| UAE health-data law | Fact: [Federal Law 2 of 2019](https://www.taylorwessing.com/en/insights-and-events/insights/2021/08/me-health-data-in-the-uae-how-the-health-data-law-works-what-it-protects-and-what-exemptions-exist) bars storing, processing or moving electronic health data "originating in the UAE" outside the UAE unless the authorities allow it; Ministerial Resolution 51/2021 adds exemptions (list not read); fines AED 500,000 to 700,000; it reaches businesses offering healthcare IT or handling health data. Reading: it concerns patients treated in the UAE, so UAE dentists, not our Saudi or EU users. We store in Belgium. | UAE lawyer: does it reach a UAE dentist using us, and do the 2021 exemptions cover encrypted storage in the EU? Until answered, consider switching UAE practitioners off like the US (needs a country block, which the owner had us remove on 2026-12-24; **not done**, owner's call). |
| UAE federal data law | Fact: [the PDPL](https://resourcehub.bakermckenzie.com/en/resources/global-data-and-cyber-handbook-lite/emea/uae/topics/key-data-and-cybersecurity-laws) excludes health data that other laws cover; [Chambers 2026](https://chambers.com/practice-guides/guides/data-protection-privacy-2026/uae/law-and-practice) suggests its executive regulations were still to come and says breaches must be reported "immediately". Reading: it applies to our account data (names, emails), not patient photos. Enforcement status **not confirmed**. | UAE lawyer: is the PDPL enforced now, and what is the breach-notice time? |
| DIFC and ADGM | Fact (Chambers): DIFC's law applies to processing in the DIFC whatever the company's home, fines USD 10,000 to 100,000 and private claims; ADGM's regulations apply to establishments there, fines up to USD 28 million, breach notice in 72 hours. Reading: other free zones and the mainland fall under the federal law. | Avoid DIFC and ADGM unless there is a reason: they bring a second, stricter regime. |
| Mainland or free zone | Fact ([Middle East Briefing](https://www.middleeastbriefing.com/news/uae-free-zone-vs-mainland-2026-where-to-invest/), June 2026): full foreign ownership is standard on the mainland; a Dubai free-zone company can trade on the mainland with a DET branch licence (AED 5,000 to 10,000); free-zone packages start around AED 12,500 to 15,000, a low-cost mainland licence AED 10,000 to 14,000 with a physical office. E-commerce licences on the mainland need [TDRA approval](https://u.ae/en/information-and-services/business/ecommerce/online-business-licences-in-the-uae-mainland). Whether a pure software service needs an e-commerce licence or a software licence: **not found**. | Zone adviser: which licensed activity fits a subscription service sold to dentists abroad, and what the owner must do in person. |
| Corporate tax | Fact ([PwC](https://taxsummaries.pwc.com/United-Arab-Emirates/Corporate/Taxes-on-corporate-income)): 0% up to AED 375,000, 9% above; a Qualifying Free Zone Person pays 0% only on qualifying income, and the status is conditional (Middle East Briefing: breaches can cost it for that year and four more). Small-business relief and filing deadlines **not checked**. | UAE accountant: would subscriptions from dentists in Saudi Arabia and Europe count as qualifying income, and what presence does the zone expect? |
| VAT | UAE: the usual registration limit is AED 375,000 a year, but the official page did not load; **unverified**. Fact ([Crowe](https://crowe.com/ae/news/vat-zero-rating-for-export-of-services-in-the-uae-and-ksa)): exports of services are zero-rated only on conditions, and the seller must prove the customer was outside the UAE. Saudi Arabia (fact, [vatcalc](https://www.vatcalc.com/saudi-arabia/saudi-arabia-vat-on-digital-services/), whose rate text is inconsistent): a foreign seller charges no Saudi VAT to business customers (they self-account), but must register and charge VAT to Saudi consumers, with no threshold. EU and UK digital VAT (section 7) still applies. | Accountant: is a dentist without a VAT number a "business" or a consumer for Saudi VAT? What do we do on the invoice? |
| Living in Saudi Arabia | Fact: a UAE-incorporated company is [UAE tax resident](https://taxsummaries.pwc.com/United-Arab-Emirates/Corporate/Corporate-residence) automatically. Fact: Saudi Arabia treats a company as [Saudi-resident if its central management is in Saudi Arabia](https://taxsummaries.pwc.com/saudi-arabia/corporate/corporate-residence), whatever its home. Reading: if the owner runs the company from Saudi Arabia, both may claim it; Saudi Arabia may also see a permanent establishment (EY's note on Saudi service-PE rules, 31 May 2023, was found, **not read**). Whether a foreign resident of the Kingdom may own and run a business abroad: **not researched**; the owner's nationality and employment (clinic, government) matter. | Saudi tax lawyer and UAE accountant, together: where is the company resident, who is taxed on what, and can the owner act as director from Saudi Arabia? |
| Bank and PayPal | One [guide](https://www.uaeexperthub.com/paypal-available-uae-guide/) (updated 10 December 2026) says a UAE PayPal Business account needs a UAE trade licence or freelance permit, Emirates ID, UAE address and mobile number, and lists "subscription management". Reading: that may require UAE residency. A [PayPal community question](https://www.paypal-community.com/t5/Payments/Using-Paypal-for-Subscription-Business-in-the-UAE/td-p/2651151) about UAE subscriptions has no answer. Bank account opening for a non-resident owner: **not researched**. | Before paying for a licence, ask the zone adviser and two banks if a non-resident director can open the accounts, and PayPal if Subscriptions work for a UAE company. The existing Saudi PayPal Business account is the fallback. |
| Saudi data law still applies | The owner processes data in Saudi Arabia, so the PDPL's transfer and registration rules stay (section 4). Earlier source (CMS): foreign entities could not create accounts on the SDAIA registration portal. A UAE company is a foreign entity. | Saudi lawyer: how does a UAE company register as a controller or processor, and does moving data from Saudi dentists to a UAE operator count as a transfer? |

### What to change in the texts when the company exists
- Fill `BRAND` in src/shared/config.ts: legal name, address, licence number, support email, governing law and courts. Do not invent them.
- Privacy section 5 and the DPA section 4 say "We operate from Saudi Arabia". Say who the operator is (the UAE company) and that its owner works from Saudi Arabia. The standard-contract wording in the DPA names Saudi Arabia as the importer's country; ask the lawyer to rewrite it for a UAE importer.
- Terms section 1 names the operator; section 15 (governing law, courts, consumer protection) comes from the lawyer.
- Raise the Terms and Privacy versions in config.ts so everyone accepts again, and let the test write the archive.
- Move the contracts to the company: Terms section 15 already allows a transfer with notice.
- Tell users in the app and by email about the new operator.


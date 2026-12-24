// Legal texts: /privacy, /terms, /dpa, /subprocessors, /report and /patient-consent. Working drafts written to match
// how the service actually works; a lawyer reviews them before launch (docs/COMPLIANCE.md lists what to check).
// Versions and dates live in shared/config.ts (LEGAL). When the code changes what is stored, for how long or by whom,
// change the text here in the same commit.
import { BRAND } from '../shared/config';
import { LEGAL_PATHS } from './legal-paths';

const todo = (what: string) => `<mark>[${what}: to be added]</mark>`;
const name = BRAND.name;
const op = BRAND.operator || todo('legal name of the operator');
const address = BRAND.operatorAddress || todo('registered address');
const registration = BRAND.operatorRegistration || todo('commercial registration number');
const contact = BRAND.supportEmail ? `<a href="mailto:${BRAND.supportEmail}">${BRAND.supportEmail}</a>` : todo('contact email');
const law = BRAND.governingLaw || todo('governing law and courts');
const euRep = BRAND.euRepresentative || todo('EU representative, name and address');
const ukRep = BRAND.ukRepresentative || todo('UK representative, name and address');

const privacy = `
<h2>1. Who we are</h2>
<p>${name} is run by ${op}, ${address}, registration ${registration} ("we"). Contact us about privacy at ${contact}. Our representative in the European Union is ${euRep}. Our representative in the United Kingdom is ${ukRep}.</p>
<p>We have two roles:</p>
<ul>
<li><strong>We decide</strong> how your account, professional profile, sharing records, view counts, reports and billing are used. The law calls this a controller.</li>
<li><strong>You decide</strong> about the patients in your cases. For that content the dental professional (or their clinic) is the controller, and we store and deliver it on their instructions, as a processor, under our <a href="/dpa">Data Processing Agreement</a>.</li>
</ul>

<h2>2. What we hold, why, and for how long</h2>
<div class="s-scroll"><table>
<thead><tr><th>Data</th><th>Why, and the legal basis</th><th>How long</th></tr></thead>
<tbody>
<tr><td><strong>Account:</strong> email address, sign-in method, the country where you practise, specialty, and when you accepted these texts. Google also records the network address and browser used to sign in.</td><td>To run your account (our contract with you) and keep it secure (our legitimate interest).</td><td>Until you delete the account. Google keeps sign-in addresses for a few weeks.</td></tr>
<tr><td><strong>Professional profile:</strong> name, title, biography, qualifications and the contact details you enter. Not end-to-end encrypted.</td><td>To place it in the portfolios you publish (contract).</td><td>Until you change it or delete the account.</td></tr>
<tr><td><strong>Cases and photographs.</strong> Encrypted in your browser before upload. See section 3. A case's specialty, dates and the number and size of its photos are not encrypted.</td><td>To store and show them as you direct (we act for you).</td><td>Until you delete them. Removed photos are erased from our storage by a daily clean-up after 7 days.</td></tr>
<tr><td><strong>Consent confirmations:</strong> that you confirmed patient consent, for which case or portfolio, when, and the version of the wording. Never the patient's name.</td><td>To show that the confirmation was given (legitimate interest, and to defend legal claims).</td><td>Until you delete the account.</td></tr>
<tr><td><strong>Portfolios:</strong> title, address, sharing mode and dates are not encrypted. Pages and photos are.</td><td>To publish them as you direct (contract).</td><td>Until you delete them.</td></tr>
<tr><td><strong>View counts:</strong> per day and portfolio, the number of opens, kind of device, time and pages seen. To count a reader once a day we turn their network address into a one-way code.</td><td>To show the portfolio's owner how it is read (legitimate interest).</td><td>Counts: as long as the portfolio. The daily code: about 2 days.</td></tr>
<tr><td><strong>Protection against abuse:</strong> wrong passwords and reports are counted under a one-way code made from the network address.</td><td>To stop password guessing and spam (legitimate interest).</td><td>1 to 2 days.</td></tr>
<tr><td><strong>Technical logs:</strong> like every website, our hosting records requests with the network address, the time and the page address. The secret part of a private link is never in them.</td><td>To run and secure the service (legitimate interest).</td><td>Up to a few months at Google Firebase Hosting; about 30 days for our server functions.</td></tr>
<tr><td><strong>Reports</strong> about a portfolio: the reason, what you write, and your email if you give it.</td><td>To deal with the report and answer you (legal obligation and legitimate interest).</td><td>2 years after we close the report.</td></tr>
<tr><td><strong>Administrator actions</strong> such as taking a portfolio down, with the reason. Also notes we write down about requests that reach us outside the app.</td><td>To be accountable for them (legitimate interest).</td><td>3 years.</td></tr>
<tr><td><strong>Proof kept after you delete your account,</strong> only if a portfolio of yours was reported or taken down, or your account was suspended: your name and email, the reports and what was decided, and your consent confirmations. Never photographs, notes or keys.</td><td>To answer an authority, a patient or a court, and to defend ourselves and others against claims (legitimate interest; legal claims).</td><td>3 years after the deletion.</td></tr>
<tr><td><strong>Billing,</strong> when paid plans are offered: PayPal takes the payment. We receive your plan, its status and identifiers, never your card or bank details.</td><td>To provide what you paid for (contract) and keep accounts (legal obligation).</td><td>As long as tax and accounting law requires.</td></tr>
</tbody></table></div>
<p>We do not sell personal data, show advertising, or use your content or your patients' photographs to train artificial intelligence.</p>

<h2>3. What we can and cannot see</h2>
<ul>
<li><strong>Your cases, and portfolios shared by a private or password link:</strong> we hold encrypted copies and not the keys. We cannot open them, and we cannot recover them for you.</li>
<li><strong>Portfolios you make Public:</strong> anyone with the address can open them, so our servers hold what is needed to open them. We can view a public portfolio, exactly as any visitor can. Unpublishing it removes public access.</li>
<li>Encrypted personal data is still personal data. We protect it and answer for it in the same way.</li>
</ul>

<h2>4. Automatic photo sorting and eye blurring</h2>
<p>These run inside your browser. The photographs are not sent to us or to an artificial intelligence company for this. Finding the eyes uses the position of points on the face only to place the blur. It does not identify anyone, and the points are not stored. Both can make mistakes, so check every photograph. No decision about a person is made automatically.</p>

<h2>5. Where data is, and who helps us</h2>
<p>Our database, files and server functions are in the European Union (Belgium). Some Google services work elsewhere: <strong>sign-in accounts are processed in the United States</strong>, and page delivery and abuse checks run on Google's global network. The companies we use are listed on the <a href="/subprocessors">Service providers</a> page.</p>
<p>We operate from Saudi Arabia, so your account data may be seen there by us. When data leaves your country we use the transfer safeguards your law provides, such as the standard contractual clauses of the European Union, the United Kingdom or Saudi Arabia. Ask us for a copy.</p>
<p><strong>Requests from authorities.</strong> We give data to a court, regulator or police only when the law obliges us, and only what the request needs, after checking that it is valid. We can give account details (your name, email, country, dates, sharing records, reports and decisions) and the content of Public portfolios. For everything else we hold only encrypted data that we cannot open. We tell you first when we are allowed to. If we must act at once, we may keep a copy of what is concerned while the request is checked.</p>

<h2>6. Your rights</h2>
<p>You can ask for access to your data, a copy, correction, deletion, restriction or transfer to another service, and you can object to uses based on our legitimate interests. In the app you can download everything you stored (Settings, Account and security), correct your profile, and delete your account. For anything else write to ${contact}. We answer within 30 days, free of charge.</p>
<p>You can also complain to us at the same address: we confirm we received the complaint within 30 days and tell you the outcome. You may go straight to your data protection authority, for example <a href="https://dgp.sdaia.gov.sa" rel="noopener">SDAIA</a> in Saudi Arabia, the <a href="https://ico.org.uk" rel="noopener">ICO</a> in the United Kingdom, or <a href="https://www.edpb.europa.eu/about-edpb/about-edpb/members_en" rel="noopener">your national authority</a> in the European Union.</p>
<p><strong>Deleting your account</strong> removes your cases, photos, portfolios, links, profile, keys, view counts and consent confirmations from our systems at once. Google may take up to 180 days to erase the last copies in its own systems. Closed reports, administrator actions and billing records stay for the times given above. If a portfolio of yours was reported or taken down, we also keep the proof described there, so that deleting your account cannot erase a patient's or an authority's complaint.</p>

<h2>7. If you are a patient</h2>
<p>The dentist who published your photographs is responsible for them, so ask them first. If you do not know them, or they do not answer, <a href="/report">tell us</a>. You do not need an account. We can take a portfolio offline even when we cannot open it, and we pass your request to the dentist.</p>

<h2>8. If you open a portfolio</h2>
<p>You do not need an account. We count the visit as described above, and Google reCAPTCHA checks that the request is genuine. We do not tell the dentist who you are.</p>

<h2>9. Cookies and browser storage</h2>
<p>We use no advertising or tracking cookies. We use only what the service needs to work: your sign-in, a security token from Firebase App Check, encrypted copies of photos you have opened (removed when you sign out), and, if you choose to stay unlocked, a key kept on that computer. Google reCAPTCHA sets a necessary security cookie.</p>

<h2>10. Security, and if something goes wrong</h2>
<p>Besides the encryption above, connections are encrypted, access is limited to each owner, and administrator actions are recorded. No system is perfectly secure. If a breach puts you at risk we tell you and the authorities within the times the law sets.</p>

<h2>11. Children</h2>
<p>Accounts are for adults. Photographs of a patient who is a child need the consent of a parent or guardian.</p>

<h2>12. Changes</h2>
<p>If we change this policy in a way that matters, we tell you in the app and ask you to accept it again.</p>`;

const terms = `
<h2>1. The agreement</h2>
<p>These terms are an agreement between you and ${op}, ${address}, registration ${registration} ("we"), about ${name}: a tool for dental professionals to build, publish and share portfolios of their cases and professional profile. The <a href="/dpa">Data Processing Agreement</a> is part of it. The <a href="/privacy">Privacy Policy</a> explains how we use personal data.</p>

<h2>2. Who may use it</h2>
<ul>
<li>You must be at least 18 and a dental professional, or a dental student or graduate in training, or act for one with their permission.</li>
<li><strong>Check the law where you practise before you sign up.</strong> If your country, regulator or employer does not allow you to use a service like this one, or to store or show patient photographs in it, do not sign up and do not use it. See section 4.</li>
<li>We may ask you for proof of your qualification or registration, and suspend an account that does not give it.</li>
<li>What you say about yourself must be true. Use only titles, specialties and qualifications you really hold and may use where you practise.</li>
<li>You must not be on a sanctions list, or act for someone who is, and you must not use the service where the law of your country or ours forbids it.</li>
<li>Keep your password, passphrase and recovery key private. You are responsible for what is done with your account, unless we caused the misuse. Tell us at once if someone else has got in.</li>
</ul>

<h2>3. Patients come first</h2>
<p>Before you add a patient's photographs or details you must have:</p>
<ul>
<li><strong>The patient's written consent</strong> to being shown in a portfolio, given freely, for the way you will use it: private links, a password, the open internet, print, teaching, or anything you are paid for. For a child or an adult who cannot decide, a parent, guardian or other lawful representative must consent.</li>
<li><strong>Permission from the clinic, hospital or university</strong> where the photographs were taken, when they or the law require it. Being the treating dentist, or having taken the photograph, does not by itself give you the right to use it.</li>
<li><strong>Removed or covered whatever identifies the patient,</strong> such as names, dates of birth, file numbers, eyes and faces, unless the patient agreed to be recognisable. Covering the eyes does not always hide who someone is: a rare condition, a scar, a tattoo, jewellery or a distinctive face can identify a person to people who know them. Treat children with extra care.</li>
<li><strong>The permission of the other dentist,</strong> if another dentist treated the patient or took the photographs, for example in a joint case. The patient's consent must also cover your use.</li>
</ul>
<p>Treatment must not depend on the patient saying yes. Keep the signed consent yourself, and show it to us or an authority when asked for a good reason. Do not upload the signed form to the service. If a patient withdraws consent, remove them from every portfolio without delay. We record each confirmation you make in the app. A <a href="/patient-consent">sample consent form</a> is available.</p>
<p><strong>If a patient withdraws consent,</strong> remove them at once: delete their case or photographs, then press Publish changes in every portfolio that showed them, or unpublish the portfolio to stop all access. Nobody can recall copies that others have already saved.

<h2>4. Your local law is your responsibility</h2>
<p>The service can be reached from many countries. We do not check the laws of each one, and being able to sign up does not mean that your use is allowed where you are. <strong>You alone are responsible for finding out and following the rules that apply to you</strong>, in every country where you practise, where your patients are, or that your portfolio is aimed at. This includes the rules on:</p>
<ul>
<li>taking, keeping and showing photographs of patients, and any approval you need first</li>
<li>patient confidentiality, health data, and storing that data in another country (we store it in the European Union)</li>
<li>advertising by dentists, and professional titles</li>
<li>your employer, clinic, hospital or university</li>
</ul>
<p><strong>Health privacy laws such as HIPAA in the United States.</strong> ${name} is not built to meet them. We do not sign business associate agreements or similar contracts, and we do not promise that the service complies with them. If the law that applies to you requires such a contract, or such compliance, from a service like this one, do not use it for patient information.</p>
<p>If those rules change so that your use is no longer allowed, stop using the service and remove the content concerned. Our texts, sample forms and tools are not legal advice.</p>
<p><strong>Advertising.</strong> Many countries limit how dentists may advertise, and some forbid before and after pictures or pictures of patients in advertising. Others require proof, warnings or approval. Your pictures and descriptions must be genuine, not retouched to improve the result, and must not promise an outcome.</p>

<h2>5. Your content</h2>
<ul>
<li>It stays yours. You allow us to store it, copy it technically and deliver it to the people you choose, only to provide the service.</li>
<li>You must have the right to use everything you add, including photographs taken by others, other people's cases and lecture slides, logos and texts. Never present someone else's work as your own.</li>
<li>We do not check content before it is published. We usually cannot, because it is encrypted. We also do not check your qualifications, your titles, your patients' consent or your permissions: you alone answer for them.</li>
</ul>

<h2>6. What is not allowed</h2>
<ul>
<li>Content that is unlawful, invades privacy, is sexual, misleads, hates, or infringes someone's rights.</li>
<li>Using the service as the medical record, as the only copy of clinical photographs, or for diagnosis.</li>
<li>Breaking, overloading or getting around the security, limits or plans; entering other people's accounts; sending spam or malware.</li>
<li>Copying the service or its books in bulk, or using them to build a competing product.</li>
<li>Content showing the sexual abuse of a child. We report it to the authorities.</li>
</ul>
<p>If a portfolio is opened far more than the plan allows, for example because a link went viral, we may slow it, show an error or switch it off for a while to protect the service and the other users. We do not promise unlimited traffic.</p>

<h2>7. Reports, take-downs and suspension</h2>
<p>Anyone can <a href="/report">report a portfolio</a>: a patient, a rights holder, a colleague, an employer or clinic, or an authority.</p>
<ul>
<li><strong>When we act.</strong> When a report or an order gives us good reason to think that content is unlawful, shows a patient who did not agree, infringes someone's rights, or breaks these terms, we may take the portfolio offline, or suspend the account. A person decides, not a program. In urgent cases we act first and explain after. A claim by a patient, or by a clinic, hospital or university that the photographs belong to it or may not be used, is enough for us to take a portfolio offline while it is looked into.</li>
<li><strong>What you are told.</strong> We tell you the reason in the app, unless the law forbids it. A portfolio that we took down cannot be published again until we restore it.</li>
<li><strong>If you disagree.</strong> Write to ${contact}, with your reasons and, for a patient, the signed consent. We look at it again with fresh eyes, aim to answer within 14 days, and restore the portfolio if we were wrong. If someone reported work that is yours, you can send a counter-notice, as explained on the <a href="/report">report page</a>.</li>
<li><strong>Disputes between people.</strong> We do not decide who owns a portfolio, or who may use an account: a former partner, employer or colleague must settle that with you, or in court. We deal with the person who holds the account. We may freeze a portfolio when a court or authority orders it, or when two people credibly claim the same work, until they agree.</li>
<li><strong>Repeat cases.</strong> We close the account of someone who repeatedly shows patients without consent or infringes the rights of others.</li>
<li><strong>Evidence.</strong> We record reports, decisions and the confirmations you gave. If a portfolio was reported or taken down, we keep that proof for 3 years even if you delete your account, as the <a href="/privacy">Privacy Policy</a> says.</li>
<li><strong>Authorities.</strong> We answer valid orders and requests of courts and regulators with the data the Privacy Policy describes. You agree that we may do so, and that we owe you nothing for acting in good faith.</li>
</ul>
<p>A report that is made knowingly false, to hurt a colleague or a competitor, is a reason for us to ignore it and may make the person liable.</p>

<h2>8. Encryption and your keys</h2>
<p>Your cases are encrypted with keys only you hold. <strong>If you lose both your passphrase and your recovery key, nobody can open them again, including us.</strong> Keep the recovery key safe, and keep your own copies of important photographs.</p>

<h2>9. Sharing</h2>
<p>A private link contains the key to its portfolio. Anyone who has the link, and the password if you set one, can open it and pass it on. You can replace or withdraw a link at any time, but not what someone has already saved or photographed from their screen. A Public portfolio is not confidential. Someone you send a private link to, such as an employer, a school or a colleague, receives patients' photographs in confidence: tell them not to save, copy or pass them on. The reader shows them a reminder.</p>

<h2>10. Plans and payment</h2>
<p>The service is free at the moment. If paid plans are offered, we show the full price with taxes, the billing period, how renewal works and how to cancel before you pay. You will be able to cancel online. Any legal right to change your mind is explained at that point. Paid plans are not turned on without your agreement.</p>

<h2>11. No clinical advice</h2>
<p>${name} is a presentation tool, not a medical device. It gives no medical or dental advice. Automatic photo sorting and eye blurring are aids that make mistakes: check the result.</p>

<h2>12. Our responsibility</h2>
<ul>
<li>We work with reasonable care to keep the service running and your data safe. We do not promise that it is always available or free of errors.</li>
<li><strong>The service is not a backup.</strong> Keep your own copies of important photographs and notes: download them often (Settings). Nobody can restore what you or your device delete, or what you cannot open because you lost your keys.</li>
<li>We are not responsible for a failure or a change by Google or another provider, a failure of the internet, a government order or block, or any other event outside our control, as far as the law allows.</li>
<li>Nothing in these terms limits liability for intent, gross negligence, death or personal injury, fraud, or anything else that cannot be limited by law. If you are a consumer, your legal rights stay as they are.</li>
<li>Otherwise, we are not liable for lost profit, lost business or indirect loss, for content you publish, or for data you can no longer open because you lost your keys. Our total liability for all claims in any 12 months is limited to the larger of what you paid us in those 12 months and 100 US dollars.</li>
</ul>

<h2>13. Your responsibility to us</h2>
<p>If someone makes a claim against us because you published content without the consent, permission or rights these terms require, or broke the law or professional rules that apply to you (section 4), you will compensate us for the reasonable cost of that claim, as far as you are at fault. We will tell you promptly and let you take part in the defence. If you are a consumer, this applies only as far as your law allows.</p>

<h2>14. Leaving, and moving elsewhere</h2>
<p>You can download your data and delete your account at any time in Settings. We may end the service or your account with at least 60 days' notice, or at once for a serious breach. You can download your data during the notice period, and we refund any prepaid time you cannot use, unless you seriously broke these terms.</p>
<p>If we cannot give notice because something outside our control stops us, for example illness or a failure of our provider, we give as much notice as we can, and you can still download your data for as long as the service runs.</p>
<p><strong>Accounts nobody uses.</strong> If you have not signed in for 24 months, we write to you first, and if there is no answer after a further 60 days, we may unpublish your portfolios and delete the account.</p>
<p><strong>If you die or cannot act.</strong> We cannot open your cases, and nobody can without your passphrase or recovery key, so a person who is allowed to act for you should be told where they are kept. We cannot give someone else access to your account or your content. On proof of their authority, we will unpublish your portfolios, close the account and delete its data, and we will give them the information about the account that the law requires.</p>

<h2>15. Changes, law and disputes</h2>
<p>If we change these terms in a way that matters, we tell you in the app at least 30 days before, and ask you to accept them, unless the law or an urgent security reason needs it sooner. If you do not agree you can leave. We may also change or switch off a feature, or stop serving a country, when the law or an authority requires it, and tell you as soon as we can. We may transfer the service and these terms to another company, for example one set up to run it, and tell you in the app. You may not transfer your account without our written agreement. Notices to you may be given in the app or by email, and notices to us at ${contact}. These terms are governed by ${law}. If you are a consumer, you also keep the protection of the mandatory law of the country where you live, and you may go to the courts there. Please write to ${contact} first: most problems can be solved that way.</p>
<p>If one part of these terms is not valid, the rest stays in force.</p>`;

const dpa = `
<p>This agreement applies between you, the dental professional or clinic ("controller"), and ${op} ("processor"), for the personal data of patients in the content you store in ${name}. It is part of the <a href="/terms">Terms of Service</a>, and you accept it with them. It is written to meet Article 28 of the EU and UK GDPR and the processor rules of the Saudi Personal Data Protection Law. If you act for a clinic, hospital or university that is the controller, you confirm that it has authorised you.</p>

<h2>1. What is processed</h2>
<ul>
<li><strong>Purpose:</strong> storing, displaying and sharing dental case portfolios.</li>
<li><strong>People:</strong> your patients, including children where a guardian consented.</li>
<li><strong>Data:</strong> clinical photographs, which may show faces, radiographs, and case notes. This is health data.</li>
<li><strong>Duration:</strong> as long as you keep the content in the service.</li>
</ul>

<h2>2. Our duties</h2>
<ul>
<li>We process this data only on your documented instructions. Your use of the app's functions, and these texts, are your instructions. If a law obliges us to do more, we tell you first unless it forbids that. We tell you if we think an instruction breaks the law.</li>
<li>Everyone who works for us with access to it is bound to confidentiality.</li>
<li>We keep the security measures in section 5.</li>
<li>We help you, as far as we can with encrypted data, to answer requests from patients, assess risks and deal with authorities.</li>
<li>We tell you <strong>without undue delay, and within 48 hours</strong> of becoming aware, of a breach affecting your data, with what we know: what happened, the data concerned, the likely effects and what we are doing.</li>
<li>We give you the information needed to show that these duties are met, and allow a reasonable audit once a year, or after a breach, by you or an independent auditor bound to confidentiality.</li>
</ul>

<h2>3. Other companies that help us</h2>
<p>You allow us to use the <a href="/subprocessors">service providers</a> listed on that page. We bind them to equivalent duties and answer for their work. We announce a new one in the app at least 30 days before it starts. If you object for a good reason and we cannot find a solution, you can leave, and we refund prepaid time.</p>

<h2>4. Transfers to other countries</h2>
<p>The content is stored in the European Union (Belgium). We operate from Saudi Arabia. Where your law requires a safeguard for a transfer to us, the European Commission's standard contractual clauses (Decision 2021/914), the United Kingdom addendum, or the Saudi standard contractual clauses apply and are completed with the information in this agreement. ${todo('module and annexes, to be completed with the lawyer')}</p>

<h2>5. Security measures</h2>
<ul>
<li>Photographs and case notes are encrypted in your browser (AES-256-GCM) before upload. Each photograph has its own key. For your cases and for private or password links, we hold only wrapped keys that we cannot open.</li>
<li>For portfolios you make Public, our servers hold what is needed to open them, as any visitor can.</li>
<li>Location data and other hidden details are removed from photographs before upload.</li>
<li>Connections are encrypted. Access rules separate every account. Administrators cannot open cases, and their actions are recorded.</li>
<li>Links can be withdrawn at once. Addresses for photographs expire after 10 minutes, and password attempts are limited.</li>
</ul>

<h2>6. The end</h2>
<p>You can download your content and delete it at any time. When you delete it or your account, we erase it from our systems, unless a law requires us to keep it, and Google erases remaining copies within 180 days.</p>

<h2>7. Your duties</h2>
<p>You have a lawful basis and the consent needed for each patient, you have informed them, and you give us only what the portfolio needs. You answer your patients' requests: if a patient contacts us, we pass the request to you within 7 days and do not answer it ourselves, unless the law requires us to.</p>

<h2>8. What our role is, and is not</h2>
<p>Photographs and notes are encrypted in your browser. For your cases, and for portfolios shared by a private or password link, we do not hold the keys and cannot read, check, sort or use the content. If you make a portfolio Public, our servers hold what is needed to open it, and we can view it as any visitor can. We never use your patients' content for our own purposes or to train any model. We are therefore a processor with a narrow role: we store the encrypted content, deliver it to the people you choose, and delete it when you ask. For your account details, the way you use the service and the technical logs, we are a controller, as the <a href="/privacy">Privacy Policy</a> explains.</p>

<h2>9. Liability and order of documents</h2>
<p>The limits of liability in section 12 of the Terms, and your responsibility to us in section 13, apply to this agreement. If this agreement and the Terms disagree about personal data, this agreement applies, except that nothing here limits a right that the law gives a patient.</p>`;

const subprocessors = `
<p>These companies process data for us. We announce a new one in the app at least 30 days before it handles patient content.</p>
<div class="s-scroll"><table>
<thead><tr><th>Company and service</th><th>What for</th><th>What it handles</th><th>Where</th></tr></thead>
<tbody>
<tr><td><strong>Google Cloud</strong> (Firestore, Cloud Storage, Cloud Functions)</td><td>Database, files, server functions</td><td>Encrypted cases and photographs, profiles, portfolio records, technical logs</td><td>European Union (Belgium)</td></tr>
<tr><td><strong>Google Firebase Authentication</strong></td><td>Sign-in</td><td>Email address, sign-in method, network address and browser. No patient content.</td><td>United States</td></tr>
<tr><td><strong>Google Firebase Hosting</strong></td><td>Delivering the pages of the site</td><td>Network address and page address of visitors. No patient content.</td><td>Google's global network</td></tr>
<tr><td><strong>Google Firebase App Check and reCAPTCHA</strong></td><td>Telling real visitors from robots</td><td>Browser and usage signals, network address. No patient content.</td><td>Google's global network</td></tr>
<tr><td><strong>PayPal</strong> (only when paid plans start)</td><td>Payments</td><td>Your payment details. PayPal decides for itself how it uses them.</td><td>Worldwide</td></tr>
</tbody></table></div>
<p>Google works for us under its <a href="https://cloud.google.com/terms/data-processing-terms" rel="noopener">Cloud Data Processing Addendum</a>, and names its own <a href="https://cloud.google.com/terms/subprocessors" rel="noopener">subprocessors</a>.</p>`;

const report = `
<p>Tell us if a portfolio shows a patient who did not agree, uses your work without permission, or is unlawful in another way. You do not need an account.</p>

<h2>The quickest way</h2>
<p>Open the portfolio and press <strong>Report</strong> at the top. Give your email if you want an answer.</p>

<h2>Or write to us</h2>
<p>Write to ${contact} with:</p>
<ul>
<li>the address of the portfolio (up to the "#" sign, not the rest) and the page</li>
<li>what is wrong and why, and which law or right it concerns if you know</li>
<li>your name and email. You may leave them out if you report the sexual abuse of a child.</li>
<li>a statement that you believe in good faith that what you say is true and complete</li>
</ul>

<h2>If you are the patient</h2>
<p>Say so. You do not have to prove anything medical. We treat these reports first, and may take the portfolio offline while we ask the dentist for your written consent. If it is unclear that you are the person shown, we may ask you to confirm it in a simple way, for example by describing the photograph. We do not pass on your name or email unless you say we may.</p>

<h2>If a clinic, hospital or university objects</h2>
<p>Write to us in the name of the institution, say what it claims and why, and attach nothing that shows patients. We may take the portfolio offline while the dentist shows permission.</p>

<h2>Copyright</h2>
<p>Also name the work, say that you own the right or act for the owner, and sign with your full name. For notices under United States law (DMCA), our designated agent is ${todo('DMCA agent, once registered with the US Copyright Office')}. If your content was removed by mistake you can send us a counter-notice.</p>

<h2>If your portfolio was taken down, or someone reported your work</h2>
<p>Write to ${contact} with the address of the portfolio and your reasons. A dentist should attach the signed patient consent. If you say that a copyright notice was wrong, say so, give your name and address, and say that you believe in good faith that the removal was a mistake. We pass the notice on to the person who made the report, and restore the work if they do not start legal action within 10 working days.</p>

<h2>Security problems</h2>
<p>If you find a weakness in the service, write to ${contact} and give us reasonable time to fix it before you tell anyone. Do not open other people's data, change anything, or overload the service. If you act in good faith like this, we will not take action against you.</p>

<h2>What happens next</h2>
<p>We confirm that we received your message, a person looks at it, and we tell you what we decided and how to object. The owner of the portfolio is told the reason for a removal. We cannot open a portfolio shared by a private or password link, so a page number and a description help. Knowingly false reports can make you liable.</p>
<p>Authorities can write to the same address, in English or Arabic.</p>`;

const line = '<span class="s-blank"></span>';
const tick = (s: string) => `<li class="s-tick">${s}</li>`;
const patientConsent = `
<p class="s-noprint">A sample to print and adapt. Dentists must fill in the blanks and check it against local rules. In Saudi Arabia, also get the facility's approval and check the Ministry of Health's advertising rules. It is not a HIPAA authorization and is not written for any one country's law, so check it against yours. Keep the signed copy in the patient's file, not in ${name}.</p>
<p class="s-noprint"><button type="button" class="s-btn" data-print>Print this form</button></p>
<h2>Consent to use my dental photographs in a portfolio</h2>
<p>Patient: ${line} Date of birth: ${line}</p>
<p>Dentist: ${line} Clinic: ${line} Contact: ${line}</p>
<p>My dentist would like to show my treatment in a professional portfolio. <strong>I am free to say no. My care, and its price, will be the same.</strong></p>
<p><strong>What may be shown</strong> (tick each one you accept)</p>
<ul>${tick('Teeth and mouth only')}${tick('X-rays')}${tick('My face with the eyes covered. I understand that someone who knows me may still recognise me.')}${tick('My full face, so that I can be recognised')}${tick('A description of my problem, treatment and result, without my name')}</ul>
<p><strong>Where it may be shown</strong> (tick each one you accept)</p>
<ul>${tick('A private link or password, given to employers, teachers and colleagues')}${tick('The open internet, where anyone can see it')}${tick('On my dentist\'s own website or social media, or embedded in other websites')}${tick('Printed or PDF copies')}${tick('Teaching and conferences')}${tick('A portfolio that people pay to see')}</ul>
<p><strong>I understand that:</strong></p>
<ul>
<li>My dentist is responsible for these photographs. They are stored by a service called ${name} in the European Union, encrypted, and are kept until ${line}.</li>
<li>I can change my mind at any time, without giving a reason, by contacting my dentist. They will then remove my photographs from the portfolio. Copies that others have already saved or printed cannot be called back.</li>
<li>I can ask to see, correct or delete my data, and complain to the data protection authority: ${line}.</li>
<li>Even with my eyes covered, people who know me may recognise me, for example because of my condition or a distinctive feature.</li>
<li>I will not be paid, unless we agree otherwise in writing.</li>
</ul>
<p>Signature: ${line} Date: ${line}</p>
<p>For a child, or an adult who cannot decide: name of parent, guardian or representative ${line} Relationship ${line} Signature ${line}</p>
<div class="s-ar" lang="ar" dir="rtl">
<h2>موافقة على استخدام صور أسناني في ملف أعمال مهني</h2>
<p>المريض: ${line} تاريخ الميلاد: ${line}</p>
<p>طبيب الأسنان: ${line} العيادة: ${line} للتواصل: ${line}</p>
<p>يرغب طبيبي في عرض حالتي العلاجية ضمن ملف أعماله المهني. <strong>لي كامل الحرية في الرفض، ولن يؤثر ذلك في علاجي أو تكلفته.</strong></p>
<p><strong>ما الذي يمكن عرضه</strong> (ضع علامة أمام كل ما توافق عليه)</p>
<ul>${tick('الأسنان والفم فقط')}${tick('صور الأشعة')}${tick('وجهي مع تغطية العينين، وأدرك أن من يعرفني قد يتعرف عليّ')}${tick('وجهي كاملاً بحيث يمكن التعرف عليّ')}${tick('وصف المشكلة والعلاج والنتيجة دون ذكر اسمي')}</ul>
<p><strong>أين يمكن عرضه</strong> (ضع علامة أمام كل ما توافق عليه)</p>
<ul>${tick('رابط خاص أو محمي بكلمة مرور يُعطى لجهات التوظيف والأساتذة والزملاء')}${tick('الإنترنت المفتوح حيث يمكن لأي شخص مشاهدته')}${tick('موقع طبيبي الإلكتروني أو وسائل التواصل الاجتماعي أو مضمّنة في مواقع أخرى')}${tick('نسخ مطبوعة أو ملفات PDF')}${tick('التعليم والمؤتمرات')}${tick('ملف أعمال يُعرض مقابل مبلغ مالي')}</ul>
<p><strong>أفهم ما يلي:</strong></p>
<ul>
<li>طبيبي هو المسؤول عن هذه الصور، وتُحفظ مشفّرة في الاتحاد الأوروبي لدى خدمة اسمها ${name} حتى تاريخ ${line}.</li>
<li>يمكنني التراجع عن موافقتي في أي وقت ودون إبداء سبب بالتواصل مع طبيبي، وعندها يزيل صوري من ملف الأعمال. ولا يمكن استرجاع النسخ التي حفظها الآخرون أو طبعوها.</li>
<li>يمكنني طلب الاطلاع على بياناتي أو تصحيحها أو حذفها، وتقديم شكوى إلى الجهة المختصة بحماية البيانات: ${line}.</li>
<li>حتى مع تغطية عيني، قد يتعرف عليّ من يعرفني، مثلاً بسبب حالتي أو ميزة مميزة فيّ.</li>
<li>لن أتقاضى مقابلاً مالياً ما لم نتفق كتابةً على غير ذلك.</li>
</ul>
<p>التوقيع: ${line} التاريخ: ${line}</p>
<p>للطفل أو لمن لا يستطيع اتخاذ القرار: اسم الوالد أو الولي أو الممثل ${line} صلة القرابة ${line} التوقيع ${line}</p>
</div>`;

export const LEGAL_PAGES: Record<typeof LEGAL_PATHS[number], { title: string; html: string }> = {
  privacy: { title: 'Privacy Policy', html: privacy },
  terms: { title: 'Terms of Service', html: terms },
  dpa: { title: 'Data Processing Agreement', html: dpa },
  subprocessors: { title: 'Service providers', html: subprocessors },
  report: { title: 'Report a portfolio', html: report },
  'patient-consent': { title: 'Sample patient consent form', html: patientConsent },
};

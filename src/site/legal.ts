// Legal texts shown at /privacy and /terms. Working drafts written to match how the service actually works;
// a lawyer reviews them before launch (TASKS 6.6). Versions and dates live in shared/config.ts (LEGAL).
import { BRAND } from '../shared/config';

const op = BRAND.operator || `the operator of ${BRAND.name} [legal name to be added]`;
const contact = BRAND.supportEmail ? `<a href="mailto:${BRAND.supportEmail}">${BRAND.supportEmail}</a>` : 'the contact address on this site [to be added]';
const law = BRAND.governingLaw || '[governing law to be agreed]';

const privacy = `
<h2>1. Who we are</h2>
<p>${BRAND.name} is run by ${op} ("we"). For your account, professional profile and billing, we decide how your data is used. For the clinical cases you upload, you (the dental professional) decide, and we only store and deliver them for you.</p>

<h2>2. What we hold, and why</h2>
<ul>
<li><strong>Account:</strong> your email address, sign-in method and the time you accepted these terms. Needed to run your account.</li>
<li><strong>Professional profile:</strong> name, title, specialty, biography, qualifications and contact details you enter. Stored unencrypted so that it can be placed in the portfolios you publish.</li>
<li><strong>Clinical cases and photographs:</strong> encrypted in your browser before upload with keys that only you hold. We store only encrypted copies and cannot read them. Your passphrase and recovery key never reach us.</li>
<li><strong>Consent records:</strong> each time you add photos to a case, we record that you confirmed patient consent, with the date and the version of the declaration.</li>
<li><strong>Portfolios:</strong> the portfolio title, its address and its sharing mode are stored unencrypted; its pages and photos are encrypted. Anyone with a shared link (and password, if you set one) can open that portfolio.</li>
<li><strong>View counts:</strong> how many times each published portfolio was opened, on which kind of device, for how long and which pages were seen. We do not keep readers' addresses, links or cookies. To count a reader once per day, a one-way hash of their network address is used as the name of a marker that is deleted after about two days.</li>
<li><strong>Security:</strong> failed password attempts on a shared portfolio are counted for 15 minutes under a one-way hash of the network address, to stop guessing. Google reCAPTCHA Enterprise (App Check) checks that requests come from our real site.</li>
<li><strong>Billing (when paid plans are offered):</strong> PayPal processes payments; we receive your subscription status and identifiers, never your card or bank details.</li>
</ul>

<h2>3. Where it is stored, and who processes it</h2>
<p>Data is stored with Google Cloud (Firebase) in the European Union (Belgium, europe-west1). Sign-in and abuse protection are provided by Google and may be processed outside the EU. Payments are processed by PayPal. Where data leaves your country, we rely on the safeguards these providers offer, such as standard contractual clauses.</p>

<h2>4. How long we keep it</h2>
<p>We keep your data while your account is open. Deleting a case or portfolio removes it, including its view counts. When you delete your account, we delete your data within 30 days, except records we must keep by law (for example billing records).</p>

<h2>5. Your rights</h2>
<p>Depending on where you live, you can ask to see, correct, export or delete your data, object to or restrict its use, and complain to your data protection authority. Contact ${contact}. Because clinical content is encrypted with your keys, we cannot read it or recover it for you; you can view or delete it yourself while signed in.</p>

<h2>6. Patients</h2>
<p>If you are a patient whose photographs appear in a portfolio, contact the dentist who published it: they control that content. We can pass your request on, but we cannot see the encrypted content ourselves.</p>

<h2>7. Cookies and similar storage</h2>
<p>We use no advertising or tracking cookies. Your browser stores what sign-in needs, and encrypted copies of photos you have viewed, so they open faster; signing out removes them. Google reCAPTCHA may set its own cookies to detect abuse.</p>

<h2>8. Changes</h2>
<p>If we change this policy in a way that matters, we will tell you in the app and ask you to accept it again.</p>`;

const terms = `
<h2>1. The service</h2>
<p>${BRAND.name} lets dental professionals build, publish and share portfolios of their cases and professional profile. These terms are an agreement between you and ${op}.</p>

<h2>2. Who may use it</h2>
<p>You must be a qualified dental professional, or act for one, and be able to make this agreement. You are responsible for everything done with your account.</p>

<h2>3. Your content and patient consent</h2>
<ul>
<li>You keep all rights in what you upload. You allow us to store it and to deliver it to the people you share it with, only as you direct.</li>
<li>Before adding any patient's photographs or information, you must have that patient's consent and every permission and right needed to store, show and share it for its purpose. You confirm this in the app for each case, and we keep a record of each confirmation.</li>
<li>You are responsible for removing anything that identifies a patient when it should not be shown, for the accuracy of your case descriptions, and for following the professional advertising rules where you practise.</li>
<li>You must not upload unlawful content, content you have no right to share, or anything that harms others.</li>
</ul>

<h2>4. Encryption and your keys</h2>
<p>Your clinical content is encrypted on your device with keys only you hold. If you lose both your passphrase and your recovery key, neither you nor we can open that content again. Keep your recovery key safe.</p>

<h2>5. Sharing</h2>
<p>A shared link contains the key to its portfolio. Anyone who has the link (and password, if set) can open it. You can replace or withdraw a link at any time in the app.</p>

<h2>6. Plans and payment</h2>
<p>Some features may need a paid plan. When paid plans are offered, prices, billing periods and limits are shown before you subscribe; subscriptions renew until you cancel, and cancelling stops the next renewal. Payments are handled by PayPal under its own terms.</p>

<h2>7. Acceptable use</h2>
<p>Do not try to break, overload or get around the service's security, limits or plans, access other people's accounts or content, or use the service to send spam or malware. We may suspend accounts or portfolios that break these terms, and will tell you why where we can.</p>

<h2>8. No clinical advice</h2>
<p>${BRAND.name} is a presentation tool. It does not give medical or dental advice, and the automatic photo sorting is an aid that you should check.</p>

<h2>9. Availability and liability</h2>
<p>We work to keep the service running and your data safe, but provide it as it is, without guarantees of being uninterrupted or error-free. To the extent the law allows, we are not liable for indirect losses, and our total liability is limited to what you paid us in the twelve months before the claim. Nothing in these terms limits liability that cannot be limited by law.</p>

<h2>10. Ending</h2>
<p>You can delete your account at any time in Settings. We may end the service with reasonable notice, giving you time to export your content.</p>

<h2>11. Changes and law</h2>
<p>If we change these terms in a way that matters, we will tell you in the app and ask you to accept them again. These terms are governed by ${law}.</p>`;

export const LEGAL_PAGES = {
  privacy: { title: 'Privacy Policy', html: privacy },
  terms: { title: 'Terms of Service', html: terms },
} as const;

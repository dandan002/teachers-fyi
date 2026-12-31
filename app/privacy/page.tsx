import type { Metadata } from "next";
import { LegalPage } from "@/components/Legal";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy policy | teachers.fyi", description: "What teachers.fyi does with information about visitors and school staff." };

// Update this page before adding AI search, analytics, a form, accounts or ads.
export default function Privacy() {
  return (
    <LegalPage title="Privacy policy">
      <p>This policy explains what teachers.fyi does with information about two groups: people who visit the site, and school staff whose pay is part of the figures. &ldquo;We&rdquo; and &ldquo;us&rdquo; mean the person who runs the site.</p>
      <p><b>In short:</b> there are no accounts, cookies, ads or analytics. We don&rsquo;t sell personal information. Staff pay comes from public records and is shown without names, but a figure can cover a single person.</p>

      <h2>If you visit the site</h2>
      <p><b>What our host receives.</b> Like any website, ours is sent some technical details when your browser loads a page. These include your IP address, browser type, the address of the page or file, and the time. Our host, {LEGAL.host}, handles this to deliver the site, keep it secure and fix problems. It may also work out your city and country from your IP address. See <a href={LEGAL.hostPolicy}>{LEGAL.host}&rsquo;s privacy notice</a>.</p>
      <p><b>What you search for.</b> Search runs in your browser. Your search and filters are added to the page&rsquo;s address so you can bookmark or share a view. This has three effects:</p>
      <ul>
        <li>Your browser may keep the address in its history.</li>
        <li>Anyone you send the link to can see the search.</li>
        <li>If you reload the page or open such a link, the address, including the search, goes to our host.</li>
      </ul>
      <p>Please don&rsquo;t put private information in the search box.</p>
      <p><b>What you email us.</b> If you write to us, we get your email address and whatever you include. We use it to reply and to deal with your request.</p>
      <p><b>What we don&rsquo;t do.</b> We don&rsquo;t set cookies or store anything else in your browser to identify you. We don&rsquo;t use analytics or advertising trackers, and we don&rsquo;t let other companies track you across sites through ours. When you follow a source link, that site&rsquo;s own privacy policy applies.</p>

      <h2>If you work for a school district</h2>
      <p><b>Where pay figures come from.</b> We use salary schedules, union contracts and staff pay reports that states, districts and unions publish. Some of the state reports list individual employees.</p>
      <p><b>What we leave out.</b> We remove names and staff ID numbers before figures go on the site. We show medians, averages and ranges by district, job, education and experience.</p>
      <p><b>What can still point to someone.</b> We show figures for small groups, including groups of one. If a district has only one librarian, the figure for librarians there is that person&rsquo;s pay, and someone who knows the district could work out whose it is. The original public record that we link to may also include names.</p>
      <p><b>If a figure is about you.</b> Email {LEGAL.email} with the district, the job and your concern. We&rsquo;ll review it and correct mistakes. We may keep an accurate figure that comes from a public record, but we&rsquo;ll consider any safety concern you raise. We can&rsquo;t change the original record, so contact the agency that published it about that.</p>

      <h2>Who we share information with</h2>
      <p>We don&rsquo;t sell personal information or share it for advertising. Apart from the figures published on the site, we disclose it only to:</p>
      <ul>
        <li>companies that run the site or our email for us</li>
        <li>authorities or others, when the law requires it or to protect someone&rsquo;s safety or legal rights</li>
        <li>a new operator, if the site changes hands, who must follow this policy or tell you about changes</li>
      </ul>

      <h2>How long information is kept</h2>
      <p>Our host keeps technical logs for the period set by its own policies and our plan. We don&rsquo;t keep a separate copy. We keep emails for as long as we need them to deal with your request and keep a record of corrections.</p>

      <h2>Your choices</h2>
      <p>You can ask what personal information we hold about you, or ask us to correct or delete it, by emailing {LEGAL.email}. Depending on where you live, the law may give you these or other rights. We may need to confirm who you are first. We won&rsquo;t treat you differently for asking.</p>
      <p>Some browsers send &ldquo;Do Not Track&rdquo; or Global Privacy Control signals. We don&rsquo;t track visitors across sites or sell their information, so the site works the same way with or without them.</p>

      <h2>Children</h2>
      <p>The site is meant for adults. We don&rsquo;t knowingly collect personal information from children under 13. If you think a child has sent us some, email us and we&rsquo;ll delete it.</p>

      <h2>Security and location</h2>
      <p>The site uses an encrypted connection, but no website or email is completely secure. The site is run from the United States, and information may be handled there.</p>

      <h2>Changes</h2>
      <p>If we change this policy, we&rsquo;ll post the new version here with a new effective date. If the change is significant, we&rsquo;ll also put a notice on the site before it takes effect.</p>

      <h2>Contact</h2>
      <p><a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a></p>
    </LegalPage>
  );
}

import type { Metadata } from "next";
import { LegalPage } from "@/components/Legal";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms of service | teachers.fyi", description: "The terms for using teachers.fyi." };

export default function Terms() {
  return (
    <LegalPage title="Terms of service">
      <p>These terms cover your use of teachers.fyi. &ldquo;We&rdquo; and &ldquo;us&rdquo; mean the person who runs the site. By using the site you agree to these terms. If you don&rsquo;t agree, please don&rsquo;t use it.</p>

      <h2>What the site is</h2>
      <p>teachers.fyi shows what school districts pay teachers and other school staff. It is free and needs no account.</p>
      <p>We are independent. We are not part of, or endorsed by, any school district, government agency or union whose figures appear here.</p>

      <h2>What the figures mean</h2>
      <ul>
        <li><b>Posted</b> pay is what a district&rsquo;s or state&rsquo;s salary schedule says. It usually leaves out stipends and benefits.</li>
        <li><b>Paid</b> figures are medians or averages of what staff were paid. They come from state or district records, or are worked out from federal data.</li>
        <li><b>≈</b> marks a figure that rests on an assumption, which the page explains.</li>
        <li>Figures come from different school years. The year is shown with them.</li>
      </ul>

      <h2>Check before you rely on a figure</h2>
      <p>We collect figures from many documents, some of them scans, and use software to read them. Some figures will be wrong, incomplete or out of date. A figure is not a job offer or a promise of what any district will pay you.</p>
      <p>Before you accept a job, negotiate or make another decision that depends on pay, confirm the number with the district. The search box uses AI to turn your question into filters. It can misread a question, so check the filters it sets. The AI doesn&rsquo;t write the pay figures. Nothing here is legal, financial or career advice.</p>

      <h2>Using the site fairly</h2>
      <p>You may look up, quote and share figures, including in news stories, research and pay negotiations. Please credit teachers.fyi and give the school year.</p>
      <p>Please don&rsquo;t:</p>
      <ul>
        <li>use the site to work out who a figure belongs to, or to harass or contact someone because of their pay</li>
        <li>use a figure to decide whether to hire, lend to, insure or rent to a particular person</li>
        <li>overload the site, try to break its security, or get around limits we set</li>
        <li>present changed figures as ours, or suggest that we endorse you</li>
        <li>break the law</li>
      </ul>

      <h2>Who owns what</h2>
      <p>The site&rsquo;s code is open source under the MIT License. That license covers the code only, not the pay figures or the documents they come from. The teachers.fyi name is ours.</p>
      <p>The original schedules and reports belong to whoever published them. We don&rsquo;t claim to own the facts in them, and we can&rsquo;t give you rights to the documents themselves. Their publishers may set their own terms.</p>

      <h2>Links to other sites</h2>
      <p>Source links go to sites we don&rsquo;t control. We aren&rsquo;t responsible for what they say or how they handle your information.</p>

      <h2>Corrections and complaints</h2>
      <p>If a figure is wrong, or you think something here infringes your rights, email {LEGAL.email}. Tell us the page, what is wrong and, if you can, where the right information is. We&rsquo;ll review it and fix or remove what we agree is wrong.</p>

      <h2>No warranty</h2>
      <p>The site is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. As far as the law allows, we make no warranties, express or implied, including warranties of accuracy, merchantability, fitness for a particular purpose and non-infringement.</p>

      <h2>Limit on our liability</h2>
      <p>As far as the law allows, we are not liable for indirect, incidental, special, consequential or punitive damages, or for lost pay, profits or opportunities, arising from your use of the site. Our total liability for all claims about the site is limited to $100.</p>
      <p>Some places don&rsquo;t allow some of these limits, so they may not all apply to you. Nothing in these terms limits liability that the law says can&rsquo;t be limited.</p>

      <h2>Changes</h2>
      <p>We may change, pause or close the site, and we may block anyone who breaks these terms. If we change the terms, we&rsquo;ll post the new version here with a new effective date. It applies to your use of the site from that date.</p>

      <h2>Law and disputes</h2>
      <p>If you have a dispute with us, please email us first so we can try to settle it. Nothing in these terms takes away rights that the law where you live gives you.</p>
      <p>If part of these terms can&rsquo;t be enforced, the rest still applies.</p>

      <h2>Contact</h2>
      <p><a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a></p>
    </LegalPage>
  );
}

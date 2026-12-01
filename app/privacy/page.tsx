import type { Metadata } from "next";
import Link from "next/link";
import { InfoShell } from "@/components/landing/InfoShell";
import { DATA_REGION, UPDATED } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy & child safety", description: "What Overlap stores, who can see it, and how we look after children's information." };

/* Plain-English privacy and child-safety page, written for club committees and parents. */

export default function Privacy() {
  return (
    <InfoShell kicker="Privacy & child safety" title="How Overlap looks after your club's information" updated={UPDATED.privacy}>
      <section>
        <h2>The short version</h2>
        <ul className="ip-ticks">
          <li>Each club&apos;s information is only visible to that club. Clubs can&apos;t see each other&apos;s data.</li>
          <li>Inside a club, people only see what their role needs: families see their own child, coaches see their teams.</li>
          <li>We don&apos;t sell data, show ads, or share it with anyone for marketing.</li>
          <li>Team chat is off for younger players by default, and private messages are never open to players.</li>
          <li>Clubs can download all of their data at any time, and ask us to delete it.</li>
        </ul>
      </section>

      <section>
        <h2>Who we are</h2>
        <p>
          Overlap is a club app for grassroots football, built and run by Aidan Scarr in Newcastle, Australia. The club that invites you decides who joins and what they can do; Overlap provides and looks after the app. If you have a question about your own information, you can ask your
          club, or contact us using the <Link href="/help#contact">contact form</Link> (choose &ldquo;Privacy request&rdquo;).
        </p>
      </section>

      <section>
        <h2>What we store</h2>
        <table className="ip-table">
          <tbody>
            <tr>
              <th>Accounts</th>
              <td>Name, email address and a securely stored password (or sign-in links). Your role at the club (admin, coach, assistant, parent or player).</td>
            </tr>
            <tr>
              <th>Players</th>
              <td>Name, team(s), position, shirt number, birth year (used for age groups and chat settings), and whether they&apos;re available or injured.</td>
            </tr>
            <tr>
              <th>Training &amp; matches</th>
              <td>Session plans, who replied and who attended, match squads, line-ups, minutes, goals and assists.</td>
            </tr>
            <tr>
              <th>Development &amp; fitness</th>
              <td>Coach ratings, goals and notes, self-reviews, and fitness test results.</td>
            </tr>
            <tr>
              <th>Match reviews</th>
              <td>Only for teams where a club admin has switched match review on. A link to the match video, the coach&apos;s stats, rating and notes for each player, and AI-drafted feedback. All of it is visible only to that team&apos;s coaching staff and the club&apos;s admins, never to players or parents.</td>
            </tr>
            <tr>
              <th>Injuries</th>
              <td>What the injury is, when it happened, notes, and the return-to-play step. This is health information, so it is only visible to the player&apos;s own family and the coaches and admins of their team.</td>
            </tr>
            <tr>
              <th>Messages</th>
              <td>Team, group and private chat messages, reactions and photos, and club announcements.</td>
            </tr>
            <tr>
              <th>Trials</th>
              <td>What families enter on a trial sign-up form: player name, date of birth, current club, positions, parent contact details and the boxes they ticked (for example filming consent). Only that team&apos;s coaches and the club&apos;s admins can see it.</td>
            </tr>
            <tr>
              <th>Devices</th>
              <td>If you turn on notifications, the address your phone gives us for sending them. Basic technical logs needed to keep the service running and secure.</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h2>Who can see what</h2>
        <ul>
          <li>
            <b>Parents and players</b> see their own player&apos;s schedule, replies, whether they&apos;re in a match squad, results and goal scorers, development and injuries, their own moments of pride (goals, assists, player of the match, development goals reached: other families never see them), team chat (if allowed for their age) and club news. Line-ups, positions and fitness test results are for coaching staff only.
          </li>
          <li>
            <b>Coaches and assistants</b> see the teams they work with. What they can change is set by the club&apos;s admins.
          </li>
          <li>
            <b>Club admins</b> manage members, roles and settings for their club.
          </li>
          <li>
            <b>Overlap</b> only looks at a club&apos;s information when it&apos;s needed to provide support, fix a problem, or when the law requires it.
          </li>
        </ul>
        <p>These rules are enforced by the database itself, not just by the screens you see, so a person can&apos;t get around them by changing a link.</p>
      </section>

      <section>
        <h2>Children and young players</h2>
        <ul>
          <li>Children usually join through a parent. Parents can see everything about their own child.</li>
          <li>Each club chooses the age from which players can use team chat. Younger players can&apos;t see chat at all unless the club changes this.</li>
          <li>Private messages between an adult and a player are never available, whatever the settings.</li>
          <li>People only see the chats they&apos;re in: a team&apos;s chat is for that team&apos;s coaches, families and players, group chats and private messages are for the people in them, and the coaches &amp; staff chat is for admins and coaches only. The club&apos;s admins can also read every chat in the club, including private messages, to keep everyone safe; they can&apos;t post in groups or private messages they aren&apos;t part of. Any group chat with a player in it must include at least two adults.</li>
          <li>Concussion injuries can&apos;t be moved to full training or marked recovered without a doctor&apos;s clearance being recorded.</li>
          <li>
            <b>Photos:</b> photos shared in chat are only visible to members of that chat. Clubs should follow their own photo and filming consent policy; trial sign-up forms can record a filming consent box.
          </li>
          <li>If you&apos;re worried about something you&apos;ve seen in the app, tell your club&apos;s Member Protection Officer and contact us.</li>
        </ul>
      </section>

      <section>
        <h2>AI help for coaches (match review)</h2>
        <ul>
          <li>On Overlap Pro, a club admin can switch match review on for a team, after checking the rules for that age group and the club&apos;s own policies. It is off for every team until they do.</li>
          <li>It is a coaching tool. Players and parents can&apos;t see match review stats, notes, videos or AI feedback.</li>
          <li>
            When a coach asks for draft feedback, Overlap sends the AI service (Anthropic&apos;s Claude) the team&apos;s age group, each player&apos;s position, the coach&apos;s stats and notes, and the club&apos;s drill names. Players are sent as
            &ldquo;Player 1, Player 2&rdquo;: <b>no names, dates of birth, photos, video or contact details are sent</b>, and names typed into notes are removed first.
          </li>
          <li>
            Coaches can also upload a match video for automatic team stats such as possession. It goes to private storage (Cloudflare) and is analysed on a cloud computer (Modal) that only counts where the players and ball are. It
            doesn&apos;t recognise faces; it reads shirt numbers so coaches can see stats per player, and a coach confirms who wore each number. The video is deleted as soon as the analysis finishes; only the stats are kept, and no pictures of players. If the coach uses a publicly shared Veo link instead, the video is read straight from Veo and Overlap doesn&apos;t store a copy. Positions (dots on the pitch, marked only with team and shirt number, no names) are kept for 30 days so the coach can map the pitch, then deleted.
          </li>
          <li>
            If a club admin switches on <b>AI analyst reports</b> for a team (off by default), short frame strips from the key moments of that team&apos;s match videos are sent to Anthropic&apos;s Claude, which writes a post-match analysis for the coaching staff. These frames can show players. Anthropic doesn&apos;t use them to train its AI, and the report is coaching staff only.
          </li>
          <li>
            If a club admin agrees to <b>help improve Overlap&apos;s automatic analysis</b> for a team (off by default), short low-resolution clips around the events tagged on that team&apos;s match videos, with their labels (for example &ldquo;shot, on target&rdquo;), are kept to train and test Overlap&apos;s own analysis models. No names, shirt numbers or contact details are stored with them. They&apos;re never sold or shared, and they&apos;re deleted if the club stops sharing.
          </li>
          <li>Coaches and analysts can also tag events on the match video (shots, tackles, set pieces) and write opposition scouting reports. These are coaching staff only, like the rest of match review.</li>
          <li>Anthropic doesn&apos;t use this information to train its AI models, and it is processed under its commercial data terms. These requests may be processed outside Australia.</li>
        </ul>
      </section>

      <section>
        <h2>Where it&apos;s kept and how it&apos;s protected</h2>
        <p>
          Overlap runs on established cloud providers: the database and file storage on Supabase{DATA_REGION ? ` (in ${DATA_REGION})` : ""}, and the website on Vercel. If a club sets its home ground, its location (not anyone&apos;s personal details) is sent to Open-Meteo for the weather forecast. When something goes wrong in the app, an error report goes to Sentry so we can fix it; we remove names, email addresses, cookies and private links from these reports first. Information is sent over encrypted connections, passwords are never stored in
          plain text, and photos (including profile pictures) are kept in private storage that only the right people can open. Anyone can turn on two-step sign-in, with a code from an authenticator app, and we encourage club admins to. So the app works with no signal at the ground, your phone keeps a copy of the pages you open (and any register ticks made offline, until they&apos;re sent); signing out deletes them.
        </p>
      </section>

      <section>
        <h2>If something goes wrong (a data breach)</h2>
        <p>A data breach is when information is seen, changed, lost or taken by someone who shouldn&apos;t have it. If we find or are told about one:</p>
        <ul>
          <li>We act straight away to stop it, for example by locking accounts, changing keys and closing the gap.</li>
          <li>We work out what happened, which clubs and people are affected, and what information was involved.</li>
          <li>We tell the affected clubs&apos; admins as soon as we can, and within 72 hours of confirming it: what happened, what information, and what we&apos;re doing about it.</li>
          <li>
            If it could cause someone serious harm, we tell the people affected (or help their club to) and the Office of the Australian Information Commissioner, following the Notifiable Data Breaches scheme, and say what they can do to protect
            themselves.
          </li>
          <li>Afterwards we fix the cause and keep a record of what happened and what we changed.</li>
        </ul>
        <p>If you think your account or your club&apos;s information has been misused, change your password and contact us straight away using the contact form (choose &ldquo;Privacy request&rdquo;).</p>
      </section>

      <section>
        <h2>How long we keep it, and deleting it</h2>
        <ul>
          <li>Information stays while your club uses Overlap. Club admins can remove players and members at any time.</li>
          <li>A parent can ask their club, or us, to delete their child&apos;s information.</li>
          <li>Club admins can download a full copy of the club&apos;s data from the Club page whenever they like.</li>
          <li>If a club stops using Overlap, we delete its information when the club asks.</li>
        </ul>
      </section>

      <section>
        <h2>Emails and notifications</h2>
        <p>
          We send emails and phone notifications about your club: sign-in links, session changes, messages, trial results and similar. You can change what you get on the Notifications page. We don&apos;t send marketing emails to
          families.
        </p>
      </section>

      <section>
        <h2>Questions or requests</h2>
        <p>
          To see, correct or delete your information, or to raise a concern, use the <Link href="/help#contact">contact form</Link> and choose &ldquo;Privacy request&rdquo;. If you&apos;re not happy with our answer, you can contact the
          Office of the Australian Information Commissioner (oaic.gov.au).
        </p>
      </section>
    </InfoShell>
  );
}

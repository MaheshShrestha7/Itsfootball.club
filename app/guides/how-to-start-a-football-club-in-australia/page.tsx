import Link from 'next/link';
import GuidePage, { GuideJoin, GuideTable } from '@/components/GuidePage';
import { linkStyle } from '@/components/ToolLandingPage';
import { pageMetadata } from '@/lib/seo';
import { SOURCES, guideByPath } from '@/lib/guides';
import { LINEUP_TOOL, SEASON_FEE_TOOL, toolOgImage } from '@/lib/tool-pages';

const PATH = '/guides/how-to-start-a-football-club-in-australia';
const guide = guideByPath(PATH);

export const metadata = pageMetadata({
  title: 'How to Start a Football Club in Australia: Steps and Costs',
  description: 'Start 3 to 6 months out: form a committee, incorporate ($86 to $220 depending on the state), join your association, book council grounds, then open registrations.',
  path: PATH,
  image: toolOgImage(guide.tool.path),
});

const ANSWER = 'To start a community football (soccer) club in Australia, get a founding committee together and adopt a constitution, then incorporate as a not-for-profit association with your state’s fair trading office. After that, apply to join your local football association, book grounds with the council, and put up a club website so players can register.';

export default function HowToStartClubPage() {
  return (
    <GuidePage
      path={PATH}
      badge="STARTING A CLUB · STEP BY STEP"
      h1="How to start a football club in Australia: from constitution to kick-off"
      answer={ANSWER}
      answerMore={
        <p>
          Give yourself 3 to 6 months before the winter season starts in March or April. These are the steps in the order most new clubs do them.
        </p>
      }
      sections={[
        {
          id: 'roadmap',
          heading: 'The six steps, with timings',
          body: (
            <div className="guide-body">
              <GuideTable
                caption="Steps to start a new Australian football club"
                head={['Step', 'What to do', 'Who you deal with', 'When']}
                rows={[
                  ['1. Founding committee', 'Elect at least 3 officers: President, Secretary and Treasurer', 'Founding members', '6 months before the season'],
                  ['2. Incorporation', 'Adopt the model constitution and register as an incorporated association', 'State Fair Trading / Consumer Affairs', '5 months before the season'],
                  ['3. Affiliation', 'Apply to join your local football association', 'District football association', '4 to 5 months before the season'],
                  ['4. Grounds', 'Apply to the council for winter sportsground bookings', 'Local city or shire council', '4 months before the season'],
                  ['5. Bank account and kit', 'Open a club bank account, connect Stripe and order kit samples', 'Your bank and kit supplier', '3 months before the season'],
                  ['6. Website and registrations', 'Put up the club website, open player registration and publish the squad', 'itsfootball.club (free)', '2 months before the season'],
                ]}
              />
            </div>
          ),
        },
        {
          id: 'legal-governance',
          heading: 'Incorporation and the model constitution',
          body: (
            <div className="guide-body">
              <p>
                Most Australian sports clubs are incorporated associations (Inc.) under state law, such as the <em>Associations Incorporation Act 2009</em> in NSW. Incorporating gives committee members limited liability, and it lets the club hold a bank account, sign a lease and take out insurance in its own name.
              </p>
              <p>
                Most states publish a &ldquo;model constitution&rdquo; you can adopt as is. It covers:
              </p>
              <ul>
                <li>What the club is for, as a not-for-profit sporting club.</li>
                <li>How voting works at the Annual General Meeting (AGM).</li>
                <li>How committee office-bearers are elected.</li>
                <li>That profits can&apos;t be paid out to members and have to go back into the club.</li>
              </ul>
            </div>
          ),
        },
        {
          id: 'costs',
          heading: 'What incorporation costs in each state',
          body: (
            <div className="guide-body">
              <GuideTable
                caption="Fee to incorporate an association, 2026–27 (checked 7 December 2026)"
                head={['State', 'With the model rules', 'With your own rules']}
                rows={[
                  ['NSW', '$220, or $171 if you reserved the name first', 'Same fee'],
                  ['VIC', '$86.40', '$518.10'],
                  ['WA', '$165', '$206'],
                  ['QLD', <>See the <a href={SOURCES.qldAssocFees.url} target="_blank" rel="noopener" style={linkStyle}>Queensland fees page</a></>, 'Fees rose 3.4% on 1 July 2026'],
                ]}
              />
              <p>
                Using the model rules is the cheap option in Victoria and WA, and you can change the rules later at a general meeting.
                Incorporation is the one fixed cost. Association fees, council ground hire, insurance and kit vary a lot from place to place,
                so ask your association and council for their numbers before you set player fees.
              </p>
            </div>
          ),
        },
        {
          id: 'ground-affiliation',
          heading: 'Joining an association and getting a ground',
          body: (
            <div className="guide-body">
              <p>
                A club can&apos;t register players on its own. You need to affiliate with a member association, such as Southern Districts SFA, Eastern Suburbs FA or a Football Victoria hub, to play in its weekend leagues and be covered by Football Australia&apos;s insurance.
              </p>
              <p>
                At the same time, get in touch with your council&apos;s sportsground or recreation team. Councils give out seasonal licences for grounds (April to August for winter football), and applications usually close between October and December the year before.
              </p>
            </div>
          ),
        },
        {
          id: 'launch-website',
          heading: 'Your club website and registrations',
          body: (
            <div className="guide-body">
              <p>
                Once the association accepts you, you&apos;ll want a website where new players can find you, your sponsors get seen and you can post trial dates.
              </p>
              <p>
                At <Link href="/create-club" style={linkStyle}>itsfootball.club/create-club</Link> you can set up a free club website in about 5 minutes, with your colours, logo, fixtures and a match centre that works on phones. Players and parents can then add the{' '}
                <Link href="/football-club-app" style={linkStyle}>football club app</Link>{' '}
                to their phones, with nothing to download from a store.
              </p>
              <GuideJoin title="Run the first season from one place">
                Players join from your site and pay their fees by card, coaches pick teams from who&apos;s available, and supporters follow
                scores live. It&apos;s free for the club, so the start-up money goes on balls and kit.
              </GuideJoin>
            </div>
          ),
        },
      ]}
      cta={{
        tool: LINEUP_TOOL,
        text: 'Once you have a squad, make your first lineup graphic for the team chat. It’s free and you don’t need an account.',
        more: [SEASON_FEE_TOOL],
      }}
      questions={[
        {
          q: 'How much does it cost to start a football club in Australia?',
          a: 'Incorporation costs $86.40 in Victoria (model rules), $165 in WA (model rules) and $220 in NSW. On top of that come your association’s affiliation fee, council ground hire, insurance, balls and kit, which vary by area, so ask your association and council early.',
        },
        {
          q: 'How many people do you need on a club committee?',
          a: 'At least 3. Under state incorporation rules, an incorporated club needs three different people as President (or Chairperson), Secretary and Treasurer.',
        },
        {
          q: 'How long before the season should we start planning?',
          a: 'At least 5 to 6 months ahead. For the winter season, council ground applications and association affiliation usually close between October and December.',
        },
      ]}
      sources={[SOURCES.nswIncorporation, SOURCES.nswAssocFees, SOURCES.vicAssocFees, SOURCES.waAssocFees, SOURCES.qldAssocFees, SOURCES.ascGovernance]}
    />
  );
}

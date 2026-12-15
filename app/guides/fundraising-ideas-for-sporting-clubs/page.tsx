import Link from 'next/link';
import GuidePage, { GuideJoin, GuideTable } from '@/components/GuidePage';
import { linkStyle } from '@/components/ToolLandingPage';
import { pageMetadata } from '@/lib/seo';
import { SOURCES, guideByPath } from '@/lib/guides';
import { toolOgImage } from '@/lib/tool-pages';

const PATH = '/guides/fundraising-ideas-for-sporting-clubs';
const guide = guideByPath(PATH);

export const metadata = pageMetadata({
  title: 'Fundraising Ideas for Sporting Clubs in Australia',
  description: '18 fundraising ideas for Australian sporting clubs, sorted by how many volunteers they need, with raffle rules for NSW, Victoria and Queensland.',
  path: PATH,
  image: toolOgImage(guide.tool.path),
});

const ANSWER = 'Good fundraisers for a small sporting club reuse what you already have: a canteen on home game days, a raffle, a sausage sizzle, a gala day, a sponsor night. Pick one with a clear goal (“new goals for the under-9s”), count the volunteers before you count the money, and check your state’s raffle rules before you sell a ticket.';

const SMALL = [
  ['Canteen or coffee on home days', '2 to 3 a shift', 'Regular money all season. Ask the council what your ground hire allows'],
  ['Raffle', '1 or 2', 'Ask local businesses for the prizes, so ticket sales are mostly profit. Rules are further down'],
  ['Guess the score', '1', 'Entry by the canteen before kick-off. It can count as gaming, so check the rules'],
  ['Second-hand boots and kit stall', '2', 'Families clear out, others save money. Good at sign-on day'],
  ['Club merch pre-order', '1', 'Take the orders and the money first, then buy only what’s sold'],
  ['Container refunds', '1', 'Collect cans and bottles after games and return them through your state’s container scheme'],
  ['Match ball sponsor', '1', 'A local business pays for one game and gets a thank-you post and a photo'],
];

const BIGGER = [
  ['Sausage sizzle', 'About 6 at once', 'The crowd is already there. Book the store early'],
  ['Trivia night', '4 to 6', 'Sell tables, not seats. Add a raffle and a silent auction'],
  ['Penalty shootout or beat the keeper', '3 to 4', 'Pay per go. Works at a fete, a gala day or half-time'],
  ['Gala day or 5-a-side cup', '8 or more', 'Team entry fees, plus the canteen all day'],
  ['Presentation night', '4 to 6', 'Ticket price covers the room and food; the auction makes the money'],
  ['Past players’ day', '3 to 4', 'An old boys and girls game, then lunch. Good for finding sponsors too'],
  ['Sponsored run or juggling challenge', '2 to 3', 'Kids collect pledges for laps or touches'],
  ['Movie or international match night', '3 to 4', 'Check the screening licence first'],
];

const RAFFLES = [
  ['NSW', 'Total prizes up to $30,000, run by or for a charity or not-for-profit', 'At least 40% of gross proceeds must go to the club'],
  ['VIC', 'Total prizes up to $23,060, if the VGCCC has declared your club a community or charitable organisation', 'The declaration comes first, even for a small raffle. The prize limit is indexed'],
  ['QLD', 'Ticket sales up to $2,000, or up to $50,000 if your club is an “eligible association”', 'Based on ticket sales, not prizes. At $2,000 or under, prizes must be worth at least 20% of the estimated sales'],
];

// A list, not a GuideTable: on a phone the long idea names push the last column off screen
function IdeaList({ ideas }: { ideas: string[][] }) {
  return (
    <ul>
      {ideas.map(([name, people, how]) => <li key={name}><strong>{name}</strong> (volunteers: {people.toLowerCase()}). {how}.</li>)}
    </ul>
  );
}

export default function FundraisingIdeasGuidePage() {
  return (
    <GuidePage
      path={PATH}
      badge="FUNDRAISING · CLUB COMMITTEE"
      h1="Fundraising ideas for sporting clubs, sorted by how many volunteers you have"
      answer={ANSWER}
      answerMore={
        <p>
          Written for volunteer-run football clubs, but nearly all of it works for netball, cricket or any other community club. The volunteer numbers are our own rule of
          thumb, not a requirement.
        </p>
      }
      sections={[
        {
          id: 'small',
          heading: 'Easy fundraisers for one to three people',
          body: (
            <div className="guide-body">
              <IdeaList ideas={SMALL} />
            </div>
          ),
        },
        {
          id: 'bigger',
          heading: 'Bigger events worth a working group',
          body: (
            <div className="guide-body">
              <p>Plan these a couple of months out.</p>
              <IdeaList ideas={BIGGER} />
              <p>
                Our <Link href="/guides/bunnings-sausage-sizzle-fundraiser" style={linkStyle}>sausage sizzle guide</Link> has the roster and the shopping list. For a gala day, the
                free <Link href="/tools/round-robin-fixture-generator" style={linkStyle}>round robin generator</Link> makes the draw and a live table teams can follow.
              </p>
              <GuideJoin title="Sell the tickets from your club site">
                On a free club website you can sell tickets to the trivia night, take merch orders in the club shop, and see what came in on one finance page.
              </GuideJoin>
            </div>
          ),
        },
        {
          id: 'no-event',
          heading: 'Money that doesn’t need an event',
          body: (
            <div className="guide-body">
              <ul>
                <li><strong>Sponsorship.</strong> A few local businesses paying for a season can beat several raffles. Start with the <Link href="/guides/how-to-get-sponsors-for-a-football-club" style={linkStyle}>guide to getting sponsors</Link>.</li>
                <li><strong>Grants.</strong> State, council and Football Australia money, mostly in short yearly rounds. See the <Link href="/guides/grants-for-football-clubs-australia" style={linkStyle}>grants guide</Link>.</li>
                <li><strong>Tax-deductible donations.</strong> Register a project with the Australian Sports Foundation and donations of $2 or more are tax-deductible. It keeps 5% of online donations.</li>
              </ul>
            </div>
          ),
        },
        {
          id: 'raffle-rules',
          heading: 'Raffle rules in NSW, Victoria and Queensland',
          body: (
            <div className="guide-body">
              <GuideTable caption="When a club raffle doesn’t need a permit (checked 15 December 2026)" head={['State', 'No permit needed for', 'Also know']} rows={RAFFLES} />
              <p>
                No permit doesn&apos;t mean no rules. Each state also covers what a ticket has to show, how long you can sell them and how the draw works, so read the
                regulator&apos;s page (linked under Sources) first. In another state or territory, look for your gaming regulator&apos;s raffle page.
              </p>
            </div>
          ),
        },
        {
          id: 'choosing',
          heading: 'How to pick one, and make it pay',
          body: (
            <div className="guide-body">
              <ul>
                <li><strong>Name what it&apos;s for.</strong> People give more easily to &ldquo;two portable goals&rdquo; than to &ldquo;club funds&rdquo;.</li>
                <li><strong>Work out the profit, not the takings.</strong> Say 150 tickets at $5 is $750. If the prize cost $200, the club made $550. If it was donated, $750.</li>
                <li><strong>Divide by the hours.</strong> A night that makes $900 with 45 volunteer hours is $20 an hour. The canteen might do better.</li>
                <li><strong>Don&apos;t ask the same families every month.</strong> Two or three good fundraisers a season, aimed partly at people outside the club, is plenty.</li>
                <li><strong>Say what happened.</strong> Post the total and a photo of what it bought. It makes the next one easier.</li>
              </ul>
            </div>
          ),
        },
      ]}
      cta={{
        tool: guide.tool,
        text: 'Find out how much you need to raise. Add up the season’s costs and see how much each fundraiser takes off the fee per player.',
      }}
      questions={[
        { q: 'What is the easiest fundraiser for a sports club?', a: 'A raffle with donated prizes. One or two people can run it alongside normal games, and most of the ticket money is profit. Check your state’s raffle rules first.' },
        { q: 'Do we need a permit for a club raffle?', a: 'Often not, for a small one. In NSW a not-for-profit doesn’t need one for prizes up to $30,000 in total. Victoria’s limit is $23,060, and the club must be declared by the VGCCC first. Queensland goes by ticket sales: up to $50,000 for an eligible association.' },
        { q: 'How can a small club raise money without an event?', a: 'Ask local businesses to sponsor, apply for a council or state grant, or set up a tax-deductible project through the Australian Sports Foundation.' },
        { q: 'How many fundraisers should a club run in a season?', a: 'There’s no rule. We’d suggest two or three planned ones plus a regular canteen, so the same families aren’t asked every few weeks.' },
      ]}
      sources={[SOURCES.nswRaffles, SOURCES.vicRaffles, SOURCES.qldRaffles, SOURCES.asfFaqs, SOURCES.bunningsCommunity]}
    />
  );
}

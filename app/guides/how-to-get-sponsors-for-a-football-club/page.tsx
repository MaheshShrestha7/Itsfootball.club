import Link from 'next/link';
import GuidePage, { GuideJoin, GuideTable } from '@/components/GuidePage';
import { linkStyle } from '@/components/ToolLandingPage';
import { pageMetadata } from '@/lib/seo';
import { SOURCES, guideByPath } from '@/lib/guides';
import { toolOgImage } from '@/lib/tool-pages';

const PATH = '/guides/how-to-get-sponsors-for-a-football-club';
const guide = guideByPath(PATH);

export const metadata = pageMetadata({
  title: 'How to Get Sponsors for a Local Football Club (Australia)',
  description: 'Where grassroots soccer clubs find sponsors, what to offer, how to price it from your budget, how to ask, GST, and how to keep sponsors coming back.',
  path: PATH,
  image: toolOgImage(guide.tool.path),
});

const ANSWER = 'Start with people who already know the club: parents, players and past players who own or work for a local business, then the shops and trades near your ground. Before you ask anyone, write down what a sponsor actually gets and price it from the gap in your season budget. Then ask in person, a few months before the season, while there’s still time to get logos on the kit.';

const ASK_STEPS = [
  'Ask a person, by name. "The owner of the café on Smith Street" beats "Dear business owner".',
  'Go in, or ring, and say who you are and which club. Bring one page that lists the packages and prices.',
  'Ask for one package. A clear "would you take the Silver spot for $800?" gets an answer; "would you like to support us?" usually doesn’t.',
  'Follow up within a week if they said "maybe". Most clubs lose sponsors here, not at the first ask.',
  'Put the yes in writing: what they get, for which season, the price and when it’s due.',
];

export default function GetSponsorsGuidePage() {
  return (
    <GuidePage
      path={PATH}
      badge="RUNNING A CLUB · SPONSORS"
      h1="How to get sponsors for a local football club"
      answer={ANSWER}
      answerMore={
        <p>
          A big brand rarely says yes to a cold email from a community club. A local business owner whose kid plays in your under 9s
          often does, because they see the club every Saturday.
        </p>
      }
      sections={[
        {
          id: 'where',
          heading: 'Where to look first',
          body: (
            <div className="guide-body">
              <ul>
                <li>
                  <strong>Your own members.</strong> Ask on the registration form or in a club email: &ldquo;Do you own or work for a
                  local business that might sponsor the club?&rdquo; Committee members are often surprised how many say yes.
                </li>
                <li><strong>Businesses near the ground.</strong> The café, the physio, the bakery, real estate agents, mechanics, tradies. Their customers are your families.</li>
                <li><strong>People you already pay.</strong> Your kit supplier, the canteen supplier, the printer. They have a reason to keep you happy.</li>
                <li><strong>Past players and life members</strong> who now run a business, and the local club or pub where the team goes after games.</li>
              </ul>
              <p>
                Goods and services count too. A printer who does your posters for free, or a physio who covers taping on game day, is a
                sponsor. List them like one.
              </p>
            </div>
          ),
        },
        {
          id: 'offer',
          heading: 'Work out what you can offer',
          body: (
            <div className="guide-body">
              <p>Write down every place a sponsor’s name can go, and who sees it. Only offer what you can deliver every week.</p>
              <GuideTable
                caption="Places a grassroots club can show a sponsor"
                head={['Where', 'Who sees it']}
                rows={[
                  ['Playing kit (front, back, sleeve, shorts)', 'Everyone at every game, and every team photo'],
                  ['Banner at the ground', 'Players, parents and visiting teams on game day'],
                  ['Club website and match pages', 'Families checking fixtures, results and live scores during the week'],
                  ['Match graphics and social posts', 'Followers of the club’s pages and the team chats they’re shared in'],
                  ['Club emails and newsletters', 'Every member who gets them'],
                  ['Training gear, awards night, a named trophy', 'Players and families at those events'],
                ]}
              />
            </div>
          ),
        },
        {
          id: 'price',
          heading: 'Price it from your budget',
          body: (
            <div className="guide-body">
              <p>
                Start from the season. Add up what it costs (association fees, ground hire, referees, kit, insurance), take away what player
                fees bring in, and the gap is what sponsors need to cover. That gives you a real number to ask for, and a reason you can say
                out loud: &ldquo;your money keeps junior fees down this season&rdquo;.
              </p>
              <p>
                Split the gap into three or four packages at different prices, so the café and the car dealer can both say yes. The{' '}
                <Link href="/guides/football-club-sponsorship-proposal-template" style={linkStyle}>sponsorship proposal template</Link> has a
                proposal outline and an email you can copy.
              </p>
            </div>
          ),
        },
        {
          id: 'ask',
          heading: 'How to ask',
          body: (
            <div className="guide-body">
              <ol>{ASK_STEPS.map(s => <li key={s}>{s}</li>)}</ol>
              <p>Ask between October and January for a winter season. Businesses are setting budgets, and kit orders haven’t closed.</p>
            </div>
          ),
        },
        {
          id: 'gst',
          heading: 'Sponsorship, gifts and GST',
          body: (
            <div className="guide-body">
              <p>
                The ATO treats sponsorship differently from a donation. A sponsor gets something back, such as advertising, signage or naming
                rights, so the payment isn’t a gift. If your club is registered for GST, it has to pay GST on the sponsorship it receives, so
                quote prices with that in mind. Where a sponsor gives goods or services instead of money and both sides are registered for GST,
                each side has GST on what it supplies and can claim a credit for what it gets.
              </p>
              <p>Not sure whether your club is registered for GST? Ask your treasurer before you send the first invoice. Sponsor invoices from an itsfootball.club site show GST when the club has entered an ABN and said it’s registered.</p>
            </div>
          ),
        },
        {
          id: 'keep',
          heading: 'Keep them for next season',
          body: (
            <div className="guide-body">
              <p>
                Most clubs only talk to sponsors twice: when they ask, and when they ask again. Send a short report at the end of the season
                with photos of the kit and banner, how often their logo was seen and clicked online, and a thank-you from the players. Then
                offer the renewal before the kit order goes in.
              </p>
              <GuideJoin title="Sponsors sign up, pay and get a report">
                On a free itsfootball.club site, sponsors pick a package and pay by card or get an invoice. Their logo shows on the club site
                and match pages, sized by tier, and the club can send each sponsor a report of views and clicks at the end of the season.
              </GuideJoin>
            </div>
          ),
        },
      ]}
      cta={{
        tool: guide.tool,
        text: 'Work out your season budget and the gap sponsors need to cover before you set package prices.',
      }}
      questions={[
        {
          q: 'How much should a local football club ask a sponsor for?',
          a: 'Work back from your season budget: total costs minus what player fees bring in is the gap sponsors need to fill. Split that into a few packages so small and bigger businesses can each find one that fits.',
        },
        {
          q: 'When is the best time to find sponsors?',
          a: 'Between October and January for a winter season. Businesses are planning their spending, and there is still time to put logos on the kit.',
        },
        {
          q: 'Is sponsorship a donation?',
          a: 'No. The sponsor gets advertising, signage or naming rights in return, so the ATO doesn’t treat it as a gift. If your club is registered for GST, it pays GST on sponsorship it receives.',
        },
        {
          q: 'What do sponsors want from a grassroots club?',
          a: 'To be seen by local families, to be thanked, and to know it was worth it. Show them where their name appeared during the season and how often it was seen and clicked online.',
        },
      ]}
      sources={[SOURCES.atoSponsorship]}
    />
  );
}

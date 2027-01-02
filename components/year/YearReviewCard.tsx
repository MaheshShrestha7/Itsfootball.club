import { storyColours } from '@/lib/year-colours';
import { yearReviewPath, type YearTeaser } from '@/lib/year-review';
import './year.css';

/** Opens the club's Year in review. A plain link: middleware.ts serves /{club}/2026, and a full page load
 *  gives the story the whole screen */
export default function YearReviewCard({ club, teaser }: { club: { slug: string; primary_color?: string | null; secondary_color?: string | null }; teaser: YearTeaser }) {
  const { club: colour, deep, second } = storyColours(club.primary_color || '', club.secondary_color || '');
  const nums = teaser.nums.slice(0, 3).map(([n, w]) => `${n} ${w}`);
  const line = nums.length > 1 ? `${nums.slice(0, -1).join(', ')} and ${nums[nums.length - 1]}, in about a minute.` : 'Our year, in about a minute.';
  return (
    <a href={yearReviewPath(club.slug, teaser.year)} className="yc" style={{ background: `linear-gradient(120deg, ${colour}, ${deep})` }}>
      <span className="yc-fan" aria-hidden="true">
        <span style={{ background: colour }}>{teaser.photo ? <img src={teaser.photo} alt="" loading="lazy" /> : null}</span>
        <span style={{ background: second }}>{teaser.photo2 ? <img src={teaser.photo2} alt="" loading="lazy" /> : teaser.nums[0]?.[0]}</span>
      </span>
      <span className="yc-tx">
        <h2>Our {teaser.year} is ready to watch</h2>
        <p>{line}</p>
        <span className="yc-go">Watch it</span>
      </span>
      <span className="yc-go" aria-hidden="true">Watch it</span>
    </a>
  );
}

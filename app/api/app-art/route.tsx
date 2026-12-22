import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';
import { findClubBySlug, publicQuery } from '@/lib/supabase/club-lookup';
import { isPrivateClub } from '@/lib/public-tournaments';
import { clubTimeZone, formatClock } from '@/lib/dates';
import { cardColors, fitInBox, fitSize, ogDay, rgba } from '@/lib/og-card';
import { loadFonts, photoData } from '@/lib/og-assets';
import { APP_COLORS, SHOTS, SHOT_H, SHOT_W, appTheme, isLaunchSize, type AppTheme } from '@/lib/app-art';

// The club app's install pictures (lib/app-art.ts): k=launch is an iPhone opening screen at one phone's
// exact size, k=fixtures|pass|news a screenshot for Chrome's install sheet. Public rows only (the anon
// key), and none at all for a private club, so a picture never shows more than the club's own pages.

type Palette = { bg: string; ink: string; muted: string; card: string; line: string; skeleton: string };
const PALETTES: Record<AppTheme, Palette> = {
  light: { bg: APP_COLORS.light, ink: '#0b0d12', muted: '#5b6574', card: '#ffffff', line: 'rgba(11,13,18,0.08)', skeleton: '#e3e7ee' },
  dark: { bg: APP_COLORS.dark, ink: '#f8fafc', muted: '#9aa4b2', card: '#141a24', line: 'rgba(255,255,255,0.10)', skeleton: '#1f2733' },
};

type Crest = { src: string; w: number; h: number } | null;

function CrestImg({ crest, box }: { crest: Crest; box: number }) {
  if (!crest) return <div style={{ width: box, height: box, borderRadius: box / 4, background: 'rgba(127,127,127,0.25)', display: 'flex' }} />;
  const s = fitInBox(crest, box, box);
  return (
    <div style={{ width: box, height: box, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <img alt="" src={crest.src} width={s.w} height={s.h} />
    </div>
  );
}

function Launch({ w, h, name, crest, p }: { w: number; h: number; name: string; crest: Crest; p: Palette }) {
  const box = Math.round(w * 0.32);
  return (
    <div style={{ width: w, height: h, background: p.bg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: Math.round(w * 0.05) }}>
      <CrestImg crest={crest} box={box} />
      <div style={{ display: 'flex', fontFamily: 'Outfit', fontWeight: 800, fontSize: fitSize(name, Math.round(w * 0.065), 16), color: p.ink, textAlign: 'center', maxWidth: w * 0.8 }}>{name}</div>
    </div>
  );
}

const Bar = ({ width, p, height = 30 }: { width: number | string; p: Palette; height?: number }) => (
  <div style={{ width, height, borderRadius: height / 2, background: p.skeleton, display: 'flex' }} />
);

function Card({ p, children, pad = 52 }: { p: Palette; children: React.ReactNode; pad?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: pad, background: p.card, borderRadius: 44, border: `2px solid ${p.line}` }}>
      {children}
    </div>
  );
}

type Fixture = { home_team_name: string; away_team_name: string; match_date: string; match_time: string | null; status: string };
type News = { title: string; published_at: string };

/** A member pass's code, drawn from the club slug: looks like the real pass, but scans as nothing */
function PassCode({ seed, size, ink }: { seed: string; size: number; ink: string }) {
  const n = 21;
  const cell = size / n;
  let x = 0;
  for (const ch of seed) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
  const finder = (r: number, c: number) => [[0, 0], [0, n - 7], [n - 7, 0]].some(([fr, fc]) => r >= fr && r < fr + 7 && c >= fc && c < fc + 7);
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let on: boolean;
      if (finder(r, c)) {
        const fr = r < 7 ? r : r - (n - 7), fc = c < 7 ? c : c - (n - 7);
        on = fr === 0 || fr === 6 || fc === 0 || fc === 6 || (fr >= 2 && fr <= 4 && fc >= 2 && fc <= 4);
      } else {
        x = (x * 1103515245 + 12345) >>> 0;
        on = (x >>> 16) % 2 === 0;
      }
      if (on) cells.push(<div key={`${r}-${c}`} style={{ position: 'absolute', left: c * cell, top: r * cell, width: cell + 0.5, height: cell + 0.5, background: ink, display: 'flex' }} />);
    }
  }
  return <div style={{ position: 'relative', width: size, height: size, display: 'flex' }}>{cells}</div>;
}

function Shot({ kind, label, club, crest, p, theme, fixtures, news, zone }: {
  kind: (typeof SHOTS)[number]['kind'];
  label: string;
  club: { name: string; short: string; slug: string; color: ReturnType<typeof cardColors> };
  crest: Crest;
  p: Palette;
  theme: AppTheme;
  fixtures: Fixture[];
  news: News[];
  zone: string;
}) {
  const c = club.color;
  const day = (d: string) => ogDay(d, zone, { weekday: 'short', day: 'numeric', month: 'short' });
  let body: React.ReactNode;
  if (kind === 'fixtures') {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
        {(fixtures.length ? fixtures : [null, null, null]).map((f, i) => (
          <Card key={i} p={p}>
            {f ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', fontSize: 38, color: p.muted, fontWeight: 600 }}>
                  {[day(f.match_date), f.match_time ? formatClock(f.match_time) : null].filter(Boolean).join(' · ')}
                </div>
                <div style={{ display: 'flex', fontFamily: 'Outfit', fontWeight: 800, fontSize: fitSize(`${f.home_team_name} v ${f.away_team_name}`, 58, 26), color: p.ink }}>
                  {`${f.home_team_name} v ${f.away_team_name}`}
                </div>
                {(f.status === 'live' || f.status === 'halftime') && (
                  <div style={{ display: 'flex', alignSelf: 'flex-start', padding: '6px 18px', borderRadius: 999, background: '#ef4444', color: '#fff', fontSize: 30, fontWeight: 700 }}>LIVE</div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <Bar width={300} height={36} p={p} />
                <Bar width={640} height={56} p={p} />
              </div>
            )}
          </Card>
        ))}
      </div>
    );
  } else if (kind === 'pass') {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 64, gap: 44, borderRadius: 52, background: c.main, color: c.onMain }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, alignSelf: 'stretch' }}>
          <CrestImg crest={crest} box={140} />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontFamily: 'Outfit', fontWeight: 800, fontSize: fitSize(club.name, 56, 20) }}>{club.name}</div>
            <div style={{ display: 'flex', fontSize: 38, opacity: 0.85 }}>{`Member pass ${new Date().getFullYear()}`}</div>
          </div>
        </div>
        <div style={{ display: 'flex', padding: 28, borderRadius: 28, background: '#ffffff' }}>
          <PassCode seed={club.slug} size={560} ink="#0b0d12" />
        </div>
        <div style={{ display: 'flex', fontSize: 38, opacity: 0.85 }}>Show this at the gate</div>
      </div>
    );
  } else {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
        {/* A phone notification: what a follower sees when the club posts */}
        <div style={{ display: 'flex', gap: 28, alignItems: 'center', padding: 40, borderRadius: 44, background: theme === 'light' ? 'rgba(255,255,255,0.92)' : 'rgba(30,37,48,0.95)', boxShadow: '0 20px 50px rgba(0,0,0,0.18)' }}>
          <CrestImg crest={crest} box={110} />
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 34, color: p.muted, fontWeight: 600 }}>
              <span>{club.short}</span>
              <span>now</span>
            </div>
            <div style={{ display: 'flex', fontSize: 42, color: p.ink, fontWeight: 600 }}>
              {news[0] ? news[0].title.slice(0, 70) : 'Kick-off times, scores and club news'}
            </div>
          </div>
        </div>
        {(news.length ? news.slice(1) : [null, null]).map((n, i) => (
          <Card key={i} p={p}>
            {n ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', fontSize: 36, color: p.muted, fontWeight: 600 }}>{day(n.published_at)}</div>
                <div style={{ display: 'flex', fontFamily: 'Outfit', fontWeight: 800, fontSize: fitSize(n.title, 54, 30), color: p.ink }}>{n.title.slice(0, 90)}</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <Bar width={240} height={36} p={p} />
                <Bar width={700} height={54} p={p} />
                <Bar width={520} height={54} p={p} />
              </div>
            )}
          </Card>
        ))}
      </div>
    );
  }

  const tabs = ['Home', 'Fixtures', 'My Club', 'Pass'];
  const active = kind === 'pass' ? 'Pass' : kind === 'fixtures' ? 'Fixtures' : 'My Club';
  return (
    <div style={{ width: SHOT_W, height: SHOT_H, display: 'flex', flexDirection: 'column', background: p.bg, color: p.ink, fontFamily: 'Plus Jakarta Sans', position: 'relative' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '120px 72px 96px', backgroundImage: `linear-gradient(160deg, ${c.main} 0%, ${rgba(c.main, 0.82)} 100%)`, color: c.onMain }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 34, fontWeight: 600, opacity: 0.9 }}>
          <CrestImg crest={crest} box={64} />
          {club.short}
        </div>
        <div style={{ display: 'flex', fontFamily: 'Outfit', fontWeight: 900, fontSize: 100, lineHeight: 1.05 }}>{label}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', padding: '72px 64px', flex: 1 }}>{body}</div>
      <div style={{ display: 'flex', justifyContent: 'space-around', padding: '28px 24px 52px', background: p.card, borderTop: `2px solid ${p.line}` }}>
        {tabs.map(t => (
          <div key={t} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, fontSize: 26, fontWeight: 600, color: t === active ? c.main : p.muted }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: t === active ? c.main : p.skeleton, display: 'flex' }} />
            {t}
          </div>
        ))}
      </div>
    </div>
  );
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const origin = request.nextUrl.origin;
  const kind = q.get('k') || '';
  const theme = appTheme(q.get('t'));
  const p = PALETTES[theme];
  const shot = SHOTS.find(s => s.kind === kind);
  const w = Number(q.get('w')), h = Number(q.get('h'));
  if (!shot && !(kind === 'launch' && isLaunchSize(w, h))) return new Response('Not found', { status: 404 });

  // Drawing takes a second or more, and phones fetch these once per install: kept in Cloudflare's edge
  // cache like the link preview cards (app/api/og). No cache in next dev.
  const edge = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const cacheKey = new Request(request.nextUrl.toString());
  const cached = await edge?.match(cacheKey).catch(() => undefined);
  if (cached) return cached;

  const club = await findClubBySlug(q.get('c') || '');
  if (!club) return new Response('Not found', { status: 404 });
  const short = club.short_name || club.name;
  const [fonts, crest] = await Promise.all([loadFonts(), photoData(club.logo_url, origin)]);

  let element: React.ReactElement;
  let size: { width: number; height: number };
  if (!shot) {
    element = <Launch w={w} h={h} name={short} crest={crest} p={p} />;
    size = { width: w, height: h };
  } else {
    const zone = clubTimeZone(club);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: zone });
    // A private club's pictures show its name and crest only
    const open = !isPrivateClub(club);
    const [fixtures, news] = await Promise.all([
      open && kind === 'fixtures'
        ? publicQuery<Fixture>(`matches?select=home_team_name,away_team_name,match_date,match_time,status&club_id=eq.${club.id}&match_date=gte.${today}&order=match_date,match_time&limit=3`, 600)
        : null,
      open && kind === 'news'
        ? publicQuery<News>(`news_articles?select=title,published_at&club_id=eq.${club.id}&published_at=lte.${new Date().toISOString().slice(0, 13)}:59:59Z&order=published_at.desc&limit=3`, 600)
        : null,
    ]);
    element = (
      <Shot kind={shot.kind} label={shot.label} crest={crest} p={p} theme={theme} zone={zone}
        club={{ name: club.name, short, slug: club.slug, color: cardColors(club.primary_color) }}
        fixtures={fixtures || []} news={news || []} />
    );
    size = { width: SHOT_W, height: SHOT_H };
  }

  try {
    const png = await new ImageResponse(element, { ...size, fonts }).arrayBuffer();
    const response = new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600, s-maxage=3600' } });
    await edge?.put(cacheKey, response.clone()).catch(() => undefined);
    return response;
  } catch (err) {
    console.error('app art failed', kind, err);
    return new Response('Could not draw', { status: 500 });
  }
}

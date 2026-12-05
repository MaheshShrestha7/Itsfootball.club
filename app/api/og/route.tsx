import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';
import {
  findClubBySlug,
  findClubEvent,
  findClubMatch,
  findClubTournament,
  findNewsBySlug,
  findPublicPlayer,
  publicQuery,
  type ClubMetadataRow,
} from '@/lib/supabase/club-lookup';
import { isPrivateClub } from '@/lib/public-tournaments';
import { clubTimeZone, formatClock } from '@/lib/dates';
import { POSITION_NAMES } from '@/lib/positions';
import { playerFigures } from '@/lib/top-players';
import { tournamentMatchLabel } from '@/lib/tournament-engine';
import { decodeSlugParam } from '@/lib/slugs';
import { SITE_NAME } from '@/lib/seo';
import { cardColors, fitInBox, fitSize, foundedYear, goalLine, imageSize, ogDay, pickSeason, rgba, type GoalEvent } from '@/lib/og-card';

// Link preview cards (Open Graph / Twitter image, 1200 x 630) for shared club links: built from the
// database on request, so a card always shows what the page shows. lib/seo.ts ogCard() makes the URLs.
// Only public rows are read (the anon key), so a card can never show more than the page itself does.

const W = 1200;
const H = 630;
const INK = '#0b0d12';
const PAPER = '#f8fafc';
const MUTED = 'rgba(248, 250, 252, 0.72)';
const LINE = 'rgba(255, 255, 255, 0.16)';
const LAMP = '#ffd166';
const LIVE = '#ef4444';

// ---------- fonts: Outfit (headings) and Plus Jakarta Sans (text), as on the site ----------
type Font = { name: string; data: ArrayBuffer; weight: 500 | 600 | 700 | 800 | 900; style: 'normal' };
let fontsPromise: Promise<Font[]> | null = null;

async function googleFont(family: string, weight: Font['weight']): Promise<Font | null> {
  try {
    // Without a browser user agent Google Fonts answers with TrueType, which the renderer reads
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${weight}`)).text();
    const src = css.match(/src: url\(([^)]+)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!src) return null;
    const res = await fetch(src);
    return res.ok ? { name: family, data: await res.arrayBuffer(), weight, style: 'normal' } : null;
  } catch {
    return null;
  }
}

function loadFonts(): Promise<Font[]> {
  fontsPromise ??= Promise.all([
    googleFont('Outfit', 700), googleFont('Outfit', 800), googleFont('Outfit', 900),
    googleFont('Plus Jakarta Sans', 500), googleFont('Plus Jakarta Sans', 600),
  ]).then(list => {
    const fonts = list.filter((f): f is Font => !!f);
    if (fonts.length < list.length) fontsPromise = null; // try again on the next card
    return fonts;
  });
  return fontsPromise;
}

// ---------- images: fetched here so a broken or unsupported one is left out instead of failing the card ----------
const IMAGE_TYPES: [string, (b: Uint8Array) => boolean][] = [
  ['image/png', b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['image/jpeg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/gif', b => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46],
  ['image/webp', b => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50],
];
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CARD_BYTES = 580 * 1024;

async function imageData(src: string | null | undefined, origin: string): Promise<string | null> {
  return (await photoData(src, origin))?.src ?? null;
}

/** An image as a data URL with its size (for a photo shown whole), or null */
async function photoData(src: string | null | undefined, origin: string): Promise<{ src: string; w: number; h: number } | null> {
  if (!src) return null;
  const sized = (data: string, bytes: Uint8Array) => {
    const size = imageSize(bytes);
    return size ? { src: data, ...size } : null;
  };
  if (src.startsWith('data:')) {
    return /^data:image\/(png|jpeg|gif|webp);base64,/.test(src) ? sized(src, new Uint8Array(Buffer.from(src.slice(src.indexOf(',') + 1), 'base64'))) : null;
  }
  try {
    const url = new URL(src, origin);
    if (url.protocol !== 'https:' && url.origin !== origin) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok || Number(res.headers.get('content-length') || 0) > MAX_IMAGE_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) return null;
    const type = IMAGE_TYPES.find(([, test]) => test(bytes))?.[0];
    return type ? sized(`data:${type};base64,${Buffer.from(bytes).toString('base64')}`, bytes) : null;
  } catch {
    return null;
  }
}

// ---------- shared pieces ----------
type Colors = ReturnType<typeof cardColors>;

function Frame({ c, children, photo }: { c: Colors; children: React.ReactNode; photo?: string | null }) {
  return (
    <div style={{ width: W, height: H, display: 'flex', position: 'relative', background: INK, color: PAPER, fontFamily: 'Plus Jakarta Sans' }}>
      {photo && (
        <img alt="" src={photo} width={W} height={H} style={{ position: 'absolute', top: 0, right: 0, width: W, height: H, objectFit: 'cover' }} />
      )}
      <div style={{ position: 'absolute', top: 0, left: 0, width: W, height: H, display: 'flex', backgroundImage: `radial-gradient(circle at 0% 0%, ${rgba(c.main, 0.75)} 0%, ${rgba(c.main, 0)} 55%)` }} />
      <div style={{ position: 'absolute', top: 0, left: 0, width: W, height: H, display: 'flex', backgroundImage: `radial-gradient(circle at 100% 100%, ${rgba(c.main, 0.5)} 0%, ${rgba(c.main, 0)} 50%)` }} />
      {children}
    </div>
  );
}

const glass = {
  display: 'flex',
  backgroundImage: 'linear-gradient(140deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.05) 45%, rgba(255,255,255,0.03) 100%)',
  border: `1px solid ${LINE}`,
  borderRadius: 28,
  boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
} as const;

function Foot({ host, kind, live }: { host: string; kind?: string | null; live?: boolean }) {
  return (
    <div style={{ position: 'absolute', left: 56, right: 56, bottom: 34, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 22, color: MUTED }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {/* the site mark: a goal frame and a ball, as in /logo.png */}
        <div style={{ width: 34, height: 34, borderRadius: 8, background: '#0f172a', border: `1px solid ${LINE}`, display: 'flex', position: 'relative' }}>
          <div style={{ position: 'absolute', left: 5, top: 12, width: 24, height: 9, borderTop: '3px solid #f8fafc', borderLeft: '3px solid #f8fafc', borderRight: '3px solid #f8fafc', display: 'flex' }} />
          <div style={{ position: 'absolute', left: 9, top: 15, width: 6, height: 6, borderRadius: 3, background: '#10b981', display: 'flex' }} />
        </div>
        {host}
      </div>
      {kind && (
        <div style={{ display: 'flex', fontFamily: 'Outfit', fontWeight: 700, fontSize: 22, color: PAPER, padding: '8px 18px', borderRadius: 999, background: live ? LIVE : 'rgba(255,255,255,0.08)', border: `1px solid ${live ? LIVE : LINE}` }}>
          {kind}
        </div>
      )}
    </div>
  );
}

/** The crest, or the club's initials on its colour when it has none */
function Crest({ src, name, size, c }: { src: string | null; name: string; size: number; c: Colors }) {
  if (src) {
    return <img alt="" src={src} width={size} height={size} style={{ width: size, height: size, borderRadius: size / 2, objectFit: 'contain', background: PAPER, border: `3px solid ${PAPER}` }} />;
  }
  const initials = name.split(/\s+/).filter(w => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  return (
    <div style={{ width: size, height: size, borderRadius: size / 2, background: c.main, border: `4px solid ${PAPER}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Outfit', fontWeight: 900, fontSize: size * 0.38, color: c.onMain }}>
      {initials}
    </div>
  );
}

const head = (size: number, weight: 700 | 800 | 900 = 800) => ({ fontFamily: 'Outfit', fontWeight: weight, fontSize: size, lineHeight: 1.02, letterSpacing: -0.5 }) as const;

// ---------- the cards ----------
interface Base { club: ClubMetadataRow; c: Colors; crest: string | null; host: string }

const PIN = 'M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z';
const SHIELD = 'M12 3l8 4v5c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V7z';

function Fact({ icon, title, sub }: { icon: 'pin' | 'shield'; title: string; sub?: string | null }) {
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={PAPER} strokeWidth="2" style={{ marginTop: 4 }}>
        <path d={icon === 'pin' ? PIN : SHIELD} />
        {icon === 'pin' && <circle cx="12" cy="10" r="2.5" />}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ ...head(32, 700), display: 'flex' }}>{title}</div>
        {sub && <div style={{ fontSize: 22, color: MUTED, marginTop: 2, display: 'flex' }}>{sub}</div>}
      </div>
    </div>
  );
}

// The photo's box on the right of the club card
const BOX = { left: 620, top: 44, w: 536, h: 542 };

/** Club home (and other public club pages): crest, name and the club's own facts on the left, its photo
 *  whole in a frame on the right (big crest there when it has no photo) */
function ClubCard({ club, c, crest, host, photo, ground, founded }: Base & {
  photo: { src: string; w: number; h: number } | null; ground: { name: string; sub: string | null } | null; founded: number | null;
}) {
  const fit = photo && fitInBox(photo, BOX.w, BOX.h);
  return (
    <Frame c={c}>
      <div style={{ position: 'absolute', left: 56, top: 56, width: 500, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
          <Crest src={crest} name={club.name} size={132} c={c} />
          <div style={{ ...head(fitSize(club.name, 64, 18)), display: 'flex', flex: 1 }}>{club.name}</div>
        </div>
        <div style={{ fontSize: 24, color: MUTED, marginTop: 14, display: 'flex' }}>Fixtures, results and live scores</div>
        {(ground || founded) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 40, paddingTop: 30, borderTop: `1px solid ${LINE}` }}>
            {ground && <Fact icon="pin" title={ground.name} sub={ground.sub} />}
            {founded && <Fact icon="shield" title={`Since ${founded}`} />}
          </div>
        )}
      </div>
      {fit ? (
        <img alt="" src={photo.src} width={fit.w} height={fit.h} style={{
          position: 'absolute', left: BOX.left + (BOX.w - fit.w) / 2, top: BOX.top + (BOX.h - fit.h) / 2, width: fit.w, height: fit.h,
          borderRadius: 24, border: `1px solid ${LINE}`, boxShadow: '0 24px 60px rgba(0,0,0,0.45)', objectFit: 'cover',
        }} />
      ) : (
        <div style={{ position: 'absolute', left: BOX.left, top: BOX.top, width: BOX.w, height: BOX.h, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Crest src={crest} name={club.name} size={320} c={c} />
        </div>
      )}
      <Foot host={host} />
    </Frame>
  );
}

function PrivateCard({ club, c, crest, host }: Base) {
  return (
    <Frame c={c}>
      <div style={{ position: 'absolute', left: 60, right: 60, top: 96, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 26 }}>
        <Crest src={crest} name={club.name} size={150} c={c} />
        <div style={{ ...head(fitSize(club.name, 72, 26)), display: 'flex', textAlign: 'center' }}>{club.name}</div>
        <div style={{ fontSize: 28, color: MUTED, display: 'flex' }}>Members&apos; area. Sign in to see this page.</div>
      </div>
      <Foot host={host} />
    </Frame>
  );
}

interface MatchSide { name: string; crest: string | null; c: Colors }

function MatchCard({ c, host, home, away, state, homeScore, awayScore, day, time, meta }: {
  c: Colors; host: string; home: MatchSide; away: MatchSide;
  state: 'preview' | 'live' | 'halftime' | 'result' | 'played';
  homeScore: number; awayScore: number; day: string | null; time: string | null; meta: string | null;
}) {
  const scored = state === 'live' || state === 'halftime' || state === 'result';
  const side = (t: MatchSide) => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, width: 330 }}>
      <Crest src={t.crest} name={t.name} size={150} c={t.c} />
      <div style={{ ...head(fitSize(t.name, 40, 16), 700), display: 'flex', textAlign: 'center', justifyContent: 'center' }}>{t.name}</div>
    </div>
  );
  const digit = { ...head(120, 900), color: LAMP, textShadow: `0 0 24px ${rgba(LAMP, 0.6)}` };
  const label = { live: 'Live now', halftime: 'Half time', result: 'Result', played: 'Full time', preview: 'Match preview' }[state];
  return (
    <Frame c={c}>
      <div style={{ position: 'absolute', left: 56, right: 56, top: 100, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {side(home)}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, width: 360 }}>
          {scored && (
            <div style={{ ...glass, alignItems: 'center', gap: 18, padding: '16px 30px' }}>
              <div style={{ ...digit, display: 'flex' }}>{homeScore}</div>
              <div style={{ fontSize: 64, color: MUTED, display: 'flex' }}>-</div>
              <div style={{ ...digit, display: 'flex' }}>{awayScore}</div>
            </div>
          )}
          {!scored && day && <div style={{ fontSize: 30, fontWeight: 600, display: 'flex' }}>{day}</div>}
          <div style={{ ...head(scored ? 36 : time ? 64 : 72, 800), display: 'flex' }}>
            {scored ? (state === 'result' ? 'Full time' : state === 'halftime' ? 'Half time' : 'Live') : state === 'played' ? 'Full time' : time || 'vs'}
          </div>
        </div>
        {side(away)}
      </div>
      {meta && <div style={{ position: 'absolute', left: 80, right: 80, top: 430, display: 'flex', justifyContent: 'center', textAlign: 'center', fontSize: 28, color: MUTED }}>{meta}</div>}
      <Foot host={host} kind={label} live={state === 'live'} />
    </Frame>
  );
}

function PlayerCard({ club, c, crest, host, name, photo, number, line, figures }: Base & {
  name: string; photo: string | null; number: number | null; line: string | null; figures: { label: string; n: number }[];
}) {
  return (
    <Frame c={c}>
      {number != null && (
        <div style={{ position: 'absolute', right: photo ? 330 : 40, top: -40, display: 'flex', ...head(560, 900), color: 'rgba(255,255,255,0.09)' }}>{number}</div>
      )}
      {photo && (
        <img alt="" src={photo} width={400} height={540} style={{ position: 'absolute', right: 70, bottom: 0, width: 400, height: 540, objectFit: 'cover', borderRadius: '28px 28px 0 0' }} />
      )}
      <div style={{ position: 'absolute', left: 56, top: 64, width: photo ? 640 : 1000, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 24, fontWeight: 600 }}>
          <Crest src={crest} name={club.name} size={52} c={c} />
          {club.name}
        </div>
        <div style={{ ...head(fitSize(name, 104, 14), 900), display: 'flex' }}>{name}</div>
        {line && <div style={{ fontSize: 28, color: MUTED, display: 'flex' }}>{line}</div>}
        {figures.length > 0 && (
          <div style={{ ...glass, marginTop: 18, padding: '24px 8px', width: 640 }}>
            {figures.map(f => (
              <div key={f.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
                <div style={{ ...head(72, 900), display: 'flex' }}>{f.n}</div>
                <div style={{ fontSize: 22, color: MUTED, display: 'flex' }}>{f.label}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      <Foot host={host} />
    </Frame>
  );
}

function EventCard({ c, host, title, flyer, month, dayNum, when, place }: Base & {
  title: string; flyer: string | null; month: string | null; dayNum: string | null; when: string | null; place: string | null;
}) {
  return (
    <Frame c={c}>
      {flyer && (
        <img alt="" src={flyer} width={330} height={466} style={{ position: 'absolute', right: 80, top: 50, width: 330, height: 466, objectFit: 'cover', borderRadius: 18, transform: 'rotate(3deg)', boxShadow: '0 30px 60px rgba(0,0,0,0.45)' }} />
      )}
      <div style={{ position: 'absolute', left: 56, top: 64, width: flyer ? 660 : 1040, display: 'flex', flexDirection: 'column', gap: 26 }}>
        <div style={{ ...head(fitSize(title, flyer ? 84 : 92, flyer ? 26 : 36)), display: 'flex' }}>{title}</div>
        {(dayNum || place) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
            {dayNum && (
              <div style={{ ...glass, flexDirection: 'column', alignItems: 'center', width: 110, padding: '12px 0 14px', borderRadius: 20 }}>
                <div style={{ fontSize: 22, color: MUTED, display: 'flex' }}>{month}</div>
                <div style={{ ...head(58, 900), display: 'flex' }}>{dayNum}</div>
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', fontSize: 28, lineHeight: 1.35 }}>
              {when && <div style={{ display: 'flex' }}>{when}</div>}
              {place && <div style={{ display: 'flex', color: MUTED }}>{place}</div>}
            </div>
          </div>
        )}
      </div>
      <Foot host={host} kind="Club event" />
    </Frame>
  );
}

function NewsCard({ club, c, crest, host, title, cover }: Base & { title: string; cover: string | null }) {
  return (
    <Frame c={c} photo={cover}>
      {cover && <div style={{ position: 'absolute', top: 0, left: 0, width: W, height: H, display: 'flex', backgroundImage: `linear-gradient(180deg, ${rgba(INK, 0.1)} 0%, ${rgba(INK, 0.55)} 45%, ${rgba(INK, 0.95)} 100%)` }} />}
      <div style={{ ...glass, position: 'absolute', left: 56, right: 56, ...(cover ? { bottom: 110 } : { top: 140 }), padding: '30px 36px', alignItems: 'center', gap: 26, ...(cover ? { background: rgba(INK, 0.35) } : {}) }}>
        <Crest src={crest} name={club.name} size={84} c={c} />
        <div style={{ ...head(fitSize(title, 58, 40)), display: 'flex', flex: 1 }}>{title}</div>
      </div>
      <Foot host={host} kind="Club news" />
    </Frame>
  );
}

function TournamentCard({ club, c, crest, host, name, facts, banner }: Base & { name: string; facts: { big: string; small: string }[]; banner: { src: string; w: number; h: number } | null }) {
  // With a banner (often a busy flyer) the text keeps to the left and the banner sits whole in a frame on the right,
  // as on the club card, so nothing is drawn over it
  const fit = banner && fitInBox(banner, BOX.w, BOX.h);
  return (
    <Frame c={c}>
      <div style={{ position: 'absolute', left: 56, top: 56, width: fit ? 520 : W - 112, display: 'flex', flexDirection: 'column', gap: fit ? 18 : 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 24, fontWeight: 600 }}>
          <Crest src={crest} name={club.name} size={52} c={c} />
          {`Hosted by ${club.name}`}
        </div>
        <div style={{ ...head(fit ? fitSize(name, 60, 18) : fitSize(name, 92, 22)), display: 'flex', maxWidth: 900 }}>{name}</div>
        {facts.length > 0 && (
          <div style={{ display: 'flex', flexDirection: fit ? 'column' : 'row', gap: fit ? 12 : 18, marginTop: 8 }}>
            {facts.map(f => (
              <div key={f.small} style={{ ...glass, flexDirection: 'column', padding: fit ? '10px 22px' : '18px 28px', background: rgba(INK, 0.4) }}>
                <div style={{ ...head(fit ? 30 : 40, 800), display: 'flex' }}>{f.big}</div>
                <div style={{ fontSize: fit ? 18 : 22, color: MUTED, display: 'flex' }}>{f.small}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      {fit && (
        <img alt="" src={banner.src} width={fit.w} height={fit.h} style={{
          position: 'absolute', left: BOX.left + (BOX.w - fit.w) / 2, top: BOX.top + (BOX.h - fit.h) / 2, width: fit.w, height: fit.h,
          borderRadius: 24, border: `1px solid ${LINE}`, boxShadow: '0 24px 60px rgba(0,0,0,0.45)', objectFit: 'cover',
        }} />
      )}
      <Foot host={host} kind={fit ? null : 'Fixtures and table'} />
    </Frame>
  );
}

/** The card drawn smaller, keeping its layout */
function scaledCard(element: React.ReactElement, scale: number) {
  return (
    <div style={{ width: Math.round(W * scale), height: Math.round(H * scale), display: 'flex', overflow: 'hidden' }}>
      <div style={{ width: W, height: H, display: 'flex', transform: `scale(${scale})`, transformOrigin: 'top left' }}>{element}</div>
    </div>
  );
}

// ---------- the route ----------
const FORMATS: Record<string, string> = { knockout: 'Knockout', league: 'Round robin', round_robin: 'Round robin', group_knockout: 'Groups, then knockouts' };

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const origin = request.nextUrl.origin;
  const kind = q.get('k') || 'club';
  const id = q.get('id') || '';
  const fallback = () => Response.redirect(new URL('/og-image.jpg', origin), 302);
  // Chat apps give up on a slow preview image, and drawing one takes seconds: a drawn card is kept in
  // Cloudflare's edge cache for its max-age (a Worker's own responses aren't cached otherwise). No cache in next dev.
  const edge = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const cacheKey = new Request(request.nextUrl.toString());
  const cached = await edge?.match(cacheKey).catch(() => undefined);
  if (cached) return cached;

  const club = await findClubBySlug(q.get('c') || '');
  if (!club) return fallback();
  const c = cardColors(club.primary_color);
  const host = `${SITE_NAME}/${club.slug}`;
  const zone = clubTimeZone(club);
  const [fonts, crest] = await Promise.all([loadFonts(), imageData(club.logo_url, origin)]);
  const base: Base = { club, c, crest, host };
  // A live score changes the card's URL (lib/seo.ts ogCard v), so only those need a short cache
  const maxAge = kind === 'match' && /^(live|halftime)/.test(q.get('v') || '') ? 60 : 3600;

  const render = async (): Promise<React.ReactElement> => {
    const clubCard = async () => {
      // home_ground_id is asked on its own: it only exists once the grounds migration (20261109) has run
      const [photo, joined, homeGround] = await Promise.all([
        photoData(club.banner_url, origin),
        publicQuery<{ created_at: string | null }>(`clubs?select=created_at&id=eq.${club.id}`, 3600),
        publicQuery<{ home_ground_id: string | null }>(`clubs?select=home_ground_id&id=eq.${club.id}`, 600),
      ]);
      const groundId = homeGround?.[0]?.home_ground_id;
      const listed = groundId && UUID_RE.test(groundId) ? (await publicQuery<{ name: string; suburb: string; state: string }>(`grounds?select=name,suburb,state&id=eq.${groundId}`, 600))?.[0] : null;
      const typed = club.stadium_name?.trim();
      const address = club.stadium_address?.trim();
      const ground = listed ? { name: listed.name, sub: `${listed.suburb}, ${listed.state}` }
        : typed ? { name: typed, sub: address ? (address.length > 34 ? `${address.slice(0, 33).trim()}…` : address) : null } : null;
      return <ClubCard {...base} photo={photo} ground={ground} founded={foundedYear(club.founded_year, joined?.[0]?.created_at)} />;
    };
    // A private club's pages are members only, whatever was shared
    if (kind === 'private' || isPrivateClub(club)) return <PrivateCard {...base} />;

    if (kind === 'match') {
      const match = await findClubMatch(club.slug, id);
      if (!match || match.club_id !== club.id) return clubCard();
      const live = match.status === 'live' || match.status === 'halftime';
      const played = live || ['completed', 'full_time'].includes(match.status);
      const [homeCrest, awayCrest] = await Promise.all([imageData(match.home_team_logo, origin), imageData(match.away_team_logo, origin)]);
      // Our side wears the club colour; the other side a neutral slate
      const other = cardColors('#475569');
      const home: MatchSide = { name: match.home_team_name, crest: homeCrest, c: match.is_club_home === false ? other : c };
      const away: MatchSide = { name: match.away_team_name, crest: awayCrest, c: match.is_club_home === false ? c : other };
      let meta: string | null = null;
      if (played && !match.score_hidden && !live) {
        const goals = await publicQuery<GoalEvent>(`match_events?select=event_type,team_side,player_name,minute&match_id=eq.${match.id}&event_type=in.(goal,penalty,own_goal)&order=minute`, 30);
        meta = goalLine(goals || []);
      }
      if (!meta) {
        const competition = match.competition && match.competition !== 'Premier Regional League' ? match.competition : null;
        const stage = tournamentMatchLabel(match);
        meta = [competition && stage ? `${competition}, ${stage.toLowerCase()}` : competition || stage, match.venue].filter(Boolean).join('. ') || null;
      }
      return (
        <MatchCard c={c} host={host} home={home} away={away} meta={meta}
          state={match.score_hidden ? (played ? 'played' : 'preview') : match.status === 'halftime' ? 'halftime' : live ? 'live' : played ? 'result' : 'preview'}
          homeScore={match.home_score} awayScore={match.away_score}
          day={ogDay(match.match_date, zone, { weekday: 'short', day: 'numeric', month: 'short' })}
          time={match.match_time ? formatClock(match.match_time) : null} />
      );
    }

    if (kind === 'player') {
      const player = await findPublicPlayer(club.id, id);
      if (!player) return clubCard();
      const [photo, stats] = await Promise.all([
        imageData(player.photo_url, origin),
        publicQuery<{ season: string; appearances: number; goals: number; assists: number; clean_sheets: number; motm_awards: number }>(
          `player_stats?select=season,appearances,goals,assists,clean_sheets,motm_awards&club_id=eq.${club.id}&member_id=eq.${player.id}`),
      ]);
      const season = pickSeason(stats || []);
      const position = player.player_position ? POSITION_NAMES[player.player_position] || player.player_position : null;
      return (
        <PlayerCard {...base} name={player.full_name} photo={photo} number={player.jersey_number ?? null}
          line={[position, season && `${season.season} season`].filter(Boolean).join(', ') || null}
          figures={season ? playerFigures(player.player_position, season).map(f => ({ label: f.label.length > 12 && f.abbr ? f.abbr : f.label, n: f.n })) : []} />
      );
    }

    if (kind === 'event') {
      const event = await findClubEvent(club.slug, id);
      if (!event || event.club_id !== club.id) return clubCard();
      const start = event.start_time ? new Date(event.start_time) : null;
      const ok = start && !isNaN(start.getTime());
      const part = (o: Intl.DateTimeFormatOptions) => (ok ? start!.toLocaleString('en-AU', { timeZone: zone, ...o }) : null);
      return (
        <EventCard {...base} title={event.title} flyer={await imageData(event.flyer_url, origin)}
          month={part({ month: 'short' })} dayNum={part({ day: 'numeric' })}
          when={ok ? `${part({ weekday: 'long' })}, ${part({ hour: 'numeric', minute: '2-digit' })?.replace(/\s?([ap])\.?m\.?/i, ' $1m')}` : null}
          place={event.location} />
      );
    }

    if (kind === 'news') {
      const article = await findNewsBySlug(club.id, decodeSlugParam(id));
      if (!article) return clubCard();
      return <NewsCard {...base} title={article.title} cover={await imageData(article.cover_image_url, origin)} />;
    }

    if (kind === 'tournament') {
      const t = await findClubTournament(club.slug, id);
      if (!t || t.club_id !== club.id) return clubCard();
      const [banner, teams] = await Promise.all([
        photoData(t.banner_url, origin),
        publicQuery<{ id: string }>(`tournament_participants?select=id&tournament_id=eq.${t.id}`),
      ]);
      const from = ogDay(t.start_date, zone, { day: 'numeric', month: 'short' });
      const to = ogDay(t.end_date, zone, { day: 'numeric', month: 'short' });
      const facts = [
        from && { big: to && to !== from ? `${from.split(' ')[0]} to ${to}` : from, small: to && to !== from ? 'Dates' : 'Date' },
        teams && teams.length > 1 && { big: `${teams.length} teams`, small: (t.format && FORMATS[t.format]) || 'Teams' },
        t.venue && { big: t.venue.length > 22 ? `${t.venue.slice(0, 21).trim()}…` : t.venue, small: 'Venue' },
      ].filter((f): f is { big: string; small: string } => !!f);
      // The month of the start day only when it differs from the end's ("30 Nov to 2 Dec")
      if (from && to && from !== to && from.split(' ')[1] !== to.split(' ')[1]) facts[0].big = `${from} to ${to}`;
      return <TournamentCard {...base} name={`${t.name}${t.season && !t.name.includes(t.season) ? ` ${t.season}` : ''}`} facts={facts} banner={banner} />;
    }

    return clubCard();
  };

  try {
    const element = await render();
    // WhatsApp drops preview images of 600KB or more, and a card with a photo can pass that as a PNG:
    // such a card is drawn again smaller (same 1200:630 shape) until it fits
    let png: ArrayBuffer | null = null;
    for (const scale of [1, 0.8, 0.64]) {
      const w = Math.round(W * scale), h = Math.round(H * scale);
      png = await new ImageResponse(scale === 1 ? element : scaledCard(element, scale), { width: w, height: h, fonts }).arrayBuffer();
      if (png.byteLength < MAX_CARD_BYTES) break;
    }
    const response = new Response(png, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': `public, max-age=${maxAge}, s-maxage=${maxAge}` },
    });
    await edge?.put(cacheKey, response.clone()).catch(() => undefined);
    return response;
  } catch (err) {
    console.error('og card failed', kind, err);
    return fallback();
  }
}

'use client';

import React, { useDeferredValue, useEffect, useState } from 'react';
import { Check, Menu } from 'lucide-react';
import SilkBackdrop from '@/components/SilkBackdrop';
import { readCrestColours } from '@/lib/image-color';
import { DEFAULT_CREST, crestOnError } from '@/lib/crest';
import { FOOTBALL_COLOR_PALETTES, evaluateColorContrast, hexToRgb, passTintAlpha, readableClubInk } from '@/lib/theme-utils';

type Colours = { primary_color: string; secondary_color: string; accent_color: string };
type Part = keyof Colours;

const PARTS: { key: Part; label: string; use: string }[] = [
  { key: 'primary_color', label: 'Primary', use: 'leads your home page, buttons and member pass.' },
  { key: 'secondary_color', label: 'Secondary', use: 'is for player pages, graphics and the background of this admin.' },
  { key: 'accent_color', label: 'Accent', use: 'is for the member pass and graphics.' },
];
const COMMON: [string, string][] = [
  ['Red', '#d71920'], ['Maroon', '#7a0019'], ['Orange', '#f36c21'], ['Gold', '#f2b705'], ['Green', '#0b8a3e'], ['Dark green', '#0b3d2e'],
  ['Sky blue', '#6cabdd'], ['Royal blue', '#1d4ed8'], ['Navy', '#0b1f41'], ['Purple', '#5b2a86'], ['Black', '#111111'], ['White', '#ffffff'],
];
const SAMPLES = [['home', 'Home page'], ['player', 'Player page'], ['pass', 'Member pass']] as const;

const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const swatch = (hex: string) => ({ '--c': hex, '--on': evaluateColorContrast(hex).bestTextColor }) as React.CSSProperties;

function Swatches({ title, colours, value, onPick }: { title: string; colours: [string, string][]; value: string; onPick: (hex: string) => void }) {
  const id = React.useId();
  return (
    <>
      <span className="cc-label" id={id}>{title}</span>
      <div className="cc-swatches" role="group" aria-labelledby={id}>
        {colours.map(([name, hex]) => (
          <button key={hex} type="button" className="cc-swatch" aria-label={name} title={name} aria-pressed={same(hex, value)} style={swatch(hex)} onClick={() => onPick(hex)}>
            <Check aria-hidden="true" />
          </button>
        ))}
      </div>
    </>
  );
}

/** The Club colours fields: pick one of the three colours, then a new shade for it, with the club's own pages beside it */
export default function ClubColoursPanel({ colours, onChange, name, crestUrl, bannerUrl }: {
  colours: Colours;
  onChange: (patch: Partial<Colours>) => void;
  /** The club's short name, for the samples */
  name: string;
  crestUrl: string;
  /** The photo behind the home page's first slide, if the club has one */
  bannerUrl: string;
}) {
  const [part, setPart] = useState<Part>('primary_color');
  const [sample, setSample] = useState<(typeof SAMPLES)[number][0]>('home');
  // What's typed in the code box, until it's left or another colour is picked
  const [draft, setDraft] = useState<{ text: string; for: string; bad?: boolean } | null>(null);
  const [crest, setCrest] = useState<{ url: string; colours: string[] }>({ url: '', colours: [] });

  useEffect(() => {
    if (!crestUrl) return;
    let cancelled = false;
    readCrestColours(crestUrl).then(found => { if (!cancelled) setCrest({ url: crestUrl, colours: found }); });
    return () => { cancelled = true; };
  }, [crestUrl]);
  const crestColours = crest.url === crestUrl ? crest.colours : [];

  const value = colours[part];
  const now = PARTS.find(p => p.key === part)!;
  const typed = draft && draft.for === part + value ? draft : null;
  const pick = (hex: string) => { setDraft(null); onChange({ [part]: hex }); };
  const type = (raw: string) => {
    const text = raw.replace(/\s/g, '');
    const hex = text.replace(/^#?/, '#').toLowerCase();
    if (isHex(hex) && !same(hex, value)) onChange({ [part]: hex });
    setDraft({ text, for: part + (isHex(hex) && !same(hex, value) ? hex : value) });
  };
  const leaveCode = () => setDraft(typed && !isHex(typed.text.replace(/^#?/, '#')) ? { ...typed, bad: true } : null);
  const hardToRead = part === 'primary_color' && !evaluateColorContrast(value).isWcagAA;

  return (
    <div className="cc-panel">
      <p className="cc-lede">Choose one of your colours, then pick a new one.</p>
      <div className="cc">
        <div>
          <fieldset className="cc-strip">
            <legend className="sr-only">Colour to change</legend>
            {PARTS.map(p => (
              <label key={p.key} className="cc-part" style={swatch(colours[p.key])}>
                <input type="radio" name="colour_part" checked={part === p.key} onChange={() => { setDraft(null); setPart(p.key); }} />
                {p.label}
              </label>
            ))}
          </fieldset>
          <p className="cc-use" aria-live="polite"><strong>{now.label}</strong> {now.use}</p>

          {crestColours.length > 0 && (
            <Swatches title="From your crest" colours={crestColours.map(hex => [`Crest colour ${hex}`, hex])} value={value} onPick={pick} />
          )}
          <Swatches title="Common club colours" colours={COMMON} value={value} onPick={pick} />

          <div className="cc-own">
            <span className="btn btn-secondary cc-any">
              Any other colour
              <input type="color" aria-label={`Any other ${now.label.toLowerCase()} colour`} value={isHex(value) ? value.toLowerCase() : '#000000'} onChange={e => pick(e.target.value)} />
            </span>
            {/* The pattern stops Save while the code can't be used */}
            <input className="form-input cc-code" aria-label={`${now.label} colour code`} aria-describedby="branding-colour-note" aria-invalid={typed?.bad || undefined}
              pattern="#?[0-9a-fA-F]{6}" title="Use a code like #1a6edb" required spellCheck={false} autoComplete="off"
              value={typed ? typed.text : value.toLowerCase()} onChange={e => type(e.target.value)} onBlur={leaveCode} />
          </div>
          <p id="branding-colour-note" role="status" className={`cc-msg${typed?.bad ? ' is-bad' : ''}`}>
            {typed?.bad ? 'Use a code like #1a6edb.' : hardToRead ? 'Small text is hard to read on this colour. Try a darker or lighter shade.' : ''}
          </p>
        </div>

        <div className="cc-samples">
          <span className="cc-label" id="branding-colour-samples">How it looks on your site</span>
          <div className="cc-tabs" role="group" aria-labelledby="branding-colour-samples">
            {SAMPLES.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={sample === key} onClick={() => setSample(key)}>{label}</button>
            ))}
          </div>
          <Sample kind={sample} colours={colours} name={name} crestUrl={crestUrl || DEFAULT_CREST} bannerUrl={bannerUrl} />
        </div>
      </div>

      <span className="cc-label cc-sets-label" id="branding-colour-sets">Or start with a ready-made set</span>
      <div className="cc-sets" role="group" aria-labelledby="branding-colour-sets">
        {FOOTBALL_COLOR_PALETTES.map(p => {
          const set = [p.primary, p.secondary, p.accent];
          return (
            <button key={p.name} type="button" className="cc-set" aria-pressed={same(set.join(), PARTS.map(x => colours[x.key]).join())}
              onClick={() => { setDraft(null); onChange({ primary_color: p.primary, secondary_color: p.secondary, accent_color: p.accent }); }}>
              <span className="cc-set-strip" aria-hidden="true">{set.map(c => <i key={c} style={{ background: c }} />)}</span>
              {p.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Small copies of the club site's own pieces: ClubNavbar, the ClubHome hero and Top players leader, the player page band and VirtualPassCard */
function Sample({ kind, colours, name, crestUrl, bannerUrl }: { kind: (typeof SAMPLES)[number][0]; colours: Colours; name: string; crestUrl: string; bannerUrl: string }) {
  // The silk rebuilds on every colour change, so it may trail a finger dragging in the colour picker
  const { primary_color: primary, secondary_color: secondary, accent_color: accent } = useDeferredValue(colours);
  const p = hexToRgb(primary), a = hexToRgb(accent);
  const vars = {
    '--club-primary': primary,
    '--club-primary-rgb': p.rgbString,
    '--club-primary-contrast': evaluateColorContrast(primary).bestTextColor,
    '--cc-field': readableClubInk(primary, 'light'),
  } as React.CSSProperties;
  const crest = <img src={crestUrl} alt="" onError={crestOnError} />;
  const silk = <SilkBackdrop primary={primary} secondary={secondary} numberSelector=".cc-no" number={10} />;

  return (
    <div className="cc-stage" style={vars}>
      {kind === 'home' && (
        <div className="cc-home" role="img" aria-label="Your club home page in these colours">
          <div className="cc-home-nav">{crest}<b>{name}</b><Menu aria-hidden="true" /></div>
          <div className="cc-home-hero" style={bannerUrl ? { '--cc-photo': `url(${JSON.stringify(bannerUrl)}) center/cover no-repeat` } as React.CSSProperties : undefined}>
            <span className="cc-home-kick">Next match<i>Sat, 3:00 pm</i></span>
            <strong>{name} vs Opponent</strong>
            <span className="cc-home-btn">Match preview</span>
            <div className="cc-home-pills"><span className="on">Match</span><span>News</span><span>Club</span></div>
          </div>
          <div className="cc-home-games">
            <strong>Fixtures &amp; results</strong>
            <div className="cc-home-seg"><span className="on">Upcoming</span><span>Results</span></div>
            <span className="cc-home-link">All fixtures &amp; results</span>
          </div>
          <div className="cc-home-top cc-silk">{silk}<span className="cc-no">10</span><strong>Player name</strong><small>Top players</small></div>
        </div>
      )}
      {kind === 'player' && (
        <div className="cc-card cc-silk" role="img" aria-label="A player page in these colours">
          {silk}<span className="cc-no">10</span>
          <div className="cc-card-club">{crest}{name}</div>
          <div className="cc-card-name">Player name<small>Midfielder</small></div>
        </div>
      )}
      {kind === 'pass' && (
        <div className="cc-card cc-pass" role="img" aria-label="A member pass in these colours">
          <div className="cc-pass-glow" style={{
            background: [
              'linear-gradient(140deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 45%, rgba(255, 255, 255, 0.02))',
              `radial-gradient(circle at 10% 8%, rgba(${p.rgbString}, ${passTintAlpha(p)}) 0%, rgba(${p.rgbString}, ${passTintAlpha(p) * 0.35}) 45%, transparent 75%)`,
              `radial-gradient(circle at 92% 96%, rgba(${a.rgbString}, ${passTintAlpha(a) * 0.75}) 0%, transparent 55%)`,
            ].join(', '),
          }} />
          <div className="cc-card-club">{crest}{name}</div>
          <div className="cc-pass-face">MN</div>
          <div className="cc-card-name">Member name<small>Member pass</small></div>
        </div>
      )}
    </div>
  );
}

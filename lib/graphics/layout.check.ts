import assert from 'node:assert/strict';
import { computeGraphicLayout } from './composer';
import { defaultGraphicConfig, mergeGraphicConfig } from './config';
import { inkBounds, layoutTieredSponsors, resolveMainAndFooterSponsors } from './sponsors';
import { GRAPHIC_SIZES, SPONSOR_TIER_ORDER, type GraphicFormat, type GraphicSponsor } from './types';

const SAMPLE_SPONSORS: GraphicSponsor[] = [
  { id: 'p1', name: 'Apex Motors', tier: 'platinum', placement: 'main' },
  { id: 'p2', name: 'Summit Bank', tier: 'platinum', placement: 'footer' },
  { id: 'g1', name: 'Golden Brew', tier: 'gold', placement: 'footer' },
  { id: 'g2', name: 'Harbour Realty', tier: 'gold', placement: 'footer' },
  { id: 's1', name: 'Silver Physio', tier: 'silver', placement: 'footer' },
  { id: 's2', name: 'Metro Dental', tier: 'silver', placement: 'footer' },
  { id: 'b1', name: 'Bronze Bakery', tier: 'bronze', placement: 'footer' },
  { id: 'pt1', name: 'Local Gym', tier: 'partner', placement: 'footer' },
  { id: 'pt2', name: 'Corner Cafe', tier: 'partner', placement: 'footer' },
];

// 1. Tiered sponsor sizing strictly decreases Platinum > Gold > Silver > Bronze > Partner for BOTH tiles and text,
//    highest tier first, and the block fits its height
{
  const cfg = defaultGraphicConfig();
  const plan = layoutTieredSponsors(SAMPLE_SPONSORS, {
    availWidth: 960,
    maxHeight: 500,
    scale: 1,
    config: cfg.footer,
  });
  assert.ok(plan.totalH <= 500, `Sponsors fit their height (${plan.totalH})`);
  const order = plan.rows.flatMap(r => r.items.map(i => SPONSOR_TIER_ORDER.indexOf(i.tier)));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'Highest tier first');
  const allItems = plan.rows.flatMap(r => r.items);
  const byTier = new Map(allItems.map(it => [it.tier, it]));
  assert.ok(byTier.get('platinum')!.tileH > byTier.get('gold')!.tileH, 'Platinum tile > Gold tile');
  assert.ok(byTier.get('gold')!.tileH > byTier.get('silver')!.tileH, 'Gold tile > Silver tile');
  assert.ok(byTier.get('silver')!.tileH > byTier.get('bronze')!.tileH, 'Silver tile > Bronze tile');
  assert.ok(byTier.get('bronze')!.tileH > byTier.get('partner')!.tileH, 'Bronze tile > Partner tile');

  assert.ok(byTier.get('platinum')!.fontSize > byTier.get('gold')!.fontSize, 'Platinum font > Gold font');
  assert.ok(byTier.get('gold')!.fontSize > byTier.get('silver')!.fontSize, 'Gold font > Silver font');
  assert.ok(byTier.get('silver')!.fontSize > byTier.get('bronze')!.fontSize, 'Silver font > Bronze font');
  assert.ok(byTier.get('bronze')!.fontSize > byTier.get('partner')!.fontSize, 'Bronze font > Partner font');
}

// 1b. 11 and 16 equal-tier sponsors fill rows evenly: no lone last tile, and tiles fit the width
for (const n of [11, 13, 15, 16]) {
  for (const [w, h] of [[968, 460], [968, 1000], [968, 300]]) {
    const many: GraphicSponsor[] = Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: `Gold ${i}`, tier: 'gold', placement: 'footer' }));
    const plan = layoutTieredSponsors(many, { availWidth: w, maxHeight: h, scale: 1, config: defaultGraphicConfig().footer });
    const counts = plan.rows.map(r => r.items.length);
    assert.equal(counts.reduce((a, b) => a + b, 0), n, `${n}@${h}: every sponsor placed`);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `${n}@${h}: rows even (${counts.join('-')})`);
    assert.ok(plan.totalH <= h, `${n}@${h}: fits (${plan.totalH})`);
    const t = plan.rows[0].items[0];
    assert.ok(t.tileW <= w && t.tileH > 0, `${n}@${h}: tile fits (${t.tileW}x${t.tileH})`);
  }
}

// 1c. Stray specks next to a logo don't stop the white-space trim
{
  const ink = new Array(100).fill(0);
  for (let i = 20; i < 60; i++) ink[i] = 30; // logo
  ink[95] = 2; // speck
  assert.deepEqual(inkBounds(ink), [20, 59]);
  ink[62] = 3; // a nearby mark is part of the logo
  assert.deepEqual(inkBounds(ink), [20, 62]);
}

// 2. Uniform curve gives equal heights across tiers
{
  const cfg = defaultGraphicConfig({ footer: { tierCurve: 'uniform' } });
  const plan = layoutTieredSponsors(SAMPLE_SPONSORS, {
    availWidth: 960,
    maxHeight: 500,
    scale: 1,
    config: cfg.footer,
  });
  const heights = new Set(plan.rows.flatMap(r => r.items.map(it => it.tileH)));
  assert.equal(heights.size, 1, 'Uniform curve produces equal tile heights');
}

// 3. Main vs Footer sponsor partitioning respects config toggles & tier filters
{
  const cfg = defaultGraphicConfig({
    header: { showMainSponsor: true, mainSponsorMode: 'title-only' },
    footer: { excludeMainSponsors: true, visibleTiers: { partner: false } },
  });
  const { main, footer } = resolveMainAndFooterSponsors(SAMPLE_SPONSORS, cfg);
  assert.deepEqual(main.map(s => s.id), ['p1']);
  assert.ok(!footer.some(s => s.id === 'p1'), 'Main sponsor excluded from footer');
  assert.ok(!footer.some(s => s.tier === 'partner'), 'Partner tier hidden when toggled off');
  assert.ok(footer.some(s => s.id === 'p2'), 'Non-main platinum sponsor remains in footer');
}

// 4. Custom main sponsor selection & individual footer exclusions
{
  const cfg = defaultGraphicConfig({
    header: { mainSponsorMode: 'custom', mainSponsorIds: ['g1'] },
    footer: { excludeMainSponsors: true, excludedSponsorIds: ['b1'] },
  });
  const { main, footer } = resolveMainAndFooterSponsors(SAMPLE_SPONSORS, cfg);
  assert.deepEqual(main.map(s => s.id), ['g1']);
  assert.ok(!footer.some(s => s.id === 'g1'));
  assert.ok(!footer.some(s => s.id === 'b1'));
}

// 5. All 4 formats compute non-overlapping Top / Content / Bottom rectangles with QR & 9 sponsors
for (const format of ['story', 'post', 'square', 'paper'] as GraphicFormat[]) {
  const cfg = defaultGraphicConfig();
  const layout = computeGraphicLayout({
    format,
    config: cfg,
    header: {
      clubName: 'Riverside Rovers FC',
      title: 'Autumn Cup 2026',
      subtitle: 'Grand Final Day',
      tag: 'MATCHDAY',
      sponsors: SAMPLE_SPONSORS,
    },
    footer: {
      sponsors: SAMPLE_SPONSORS,
      qr: { dataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
      clubLink: 'riversiderovers.com.au',
    },
  });

  const dims = GRAPHIC_SIZES[format];
  assert.equal(layout.W, dims.w);
  assert.equal(layout.H, dims.h);
  assert.ok(layout.headerMetrics.totalH > 0, `${format}: header has positive height`);
  assert.ok(layout.footerMetrics.totalH > 0, `${format}: footer has positive height`);
  assert.ok(layout.contentRect.y >= layout.headerMetrics.totalH, `${format}: content starts below header`);
  assert.ok(
    layout.contentRect.y + layout.contentRect.h <= layout.H - layout.footerMetrics.totalH,
    `${format}: content ends above footer`,
  );
  assert.ok(layout.contentRect.h >= 300, `${format}: content rect has generous height (${layout.contentRect.h})`);
  assert.ok(layout.footerMetrics.qrMetrics.enabled, `${format}: QR enabled`);
}

// 6. Disabling header & footer expands contentRect cleanly
{
  const cfg = mergeGraphicConfig(defaultGraphicConfig(), {
    header: { enabled: false },
    footer: { enabled: false },
  });
  const layout = computeGraphicLayout({
    format: 'post',
    config: cfg,
    header: { clubName: 'Test FC', title: 'Test' },
    footer: {},
  });
  assert.equal(layout.headerMetrics.totalH, 0);
  assert.equal(layout.footerMetrics.totalH, 0);
  assert.ok(layout.contentRect.h > 1200, 'Content fills canvas when header & footer are disabled');
}

// 7. Disabling showSponsorName gives logo full sponsor area
{
  const withName = layoutTieredSponsors(SAMPLE_SPONSORS, {
    availWidth: 960,
    maxHeight: 280,
    scale: 1,
    config: defaultGraphicConfig({ footer: { showSponsorName: true } }).footer,
  });
  const logoOnly = layoutTieredSponsors(SAMPLE_SPONSORS, {
    availWidth: 960,
    maxHeight: 280,
    scale: 1,
    config: defaultGraphicConfig({ footer: { showSponsorName: false } }).footer,
  });
  const withNameRatio = withName.rows[0].items[0].logoH / withName.rows[0].items[0].tileH;
  const logoOnlyRatio = logoOnly.rows[0].items[0].logoH / logoOnly.rows[0].items[0].tileH;
  assert.ok(logoOnlyRatio > withNameRatio && logoOnlyRatio >= 0.94, 'showSponsorName: false expands logo ratio to full sponsor area');
}

// 8. Presenting sponsor ranks #1 in bottom sponsors, mainSponsorCoverPct scales header logo, and QR strip stays ultra-compact
{
  const withPresenting: GraphicSponsor[] = [
    { id: 'pres-1', name: 'Apex Motors', tier: 'presenting', placement: 'main', logoUrl: 'https://example.com/apex.png' },
    ...SAMPLE_SPONSORS,
  ];
  const smallCover = computeGraphicLayout({
    format: 'post',
    config: defaultGraphicConfig({ header: { mainSponsorCoverPct: 2.5 } }),
    header: { clubName: 'Riverside Rovers', title: 'Cup Final', sponsors: withPresenting },
    footer: { sponsors: withPresenting, qr: { dataUrl: 'data:image/png;base64,iVBORw0KGgo=' } },
  });
  const defaultCover = computeGraphicLayout({
    format: 'post',
    config: defaultGraphicConfig({ header: { mainSponsorCoverPct: 5 } }),
    header: { clubName: 'Riverside Rovers', title: 'Cup Final', sponsors: withPresenting },
    footer: { sponsors: withPresenting, qr: { dataUrl: 'data:image/png;base64,iVBORw0KGgo=' } },
  });
  assert.ok(
    defaultCover.headerMetrics.mainLogoH > smallCover.headerMetrics.mainLogoH,
    'mainSponsorCoverPct 5% renders larger logo than 2.5%',
  );
  assert.equal(defaultCover.footerSponsors[0].id, 'pres-1', 'Presenting sponsor appears in bottom sponsors by default');
  assert.equal(
    defaultCover.footerMetrics.sponsorPlan.rows[0].items[0].tier,
    'presenting',
    'Presenting sponsor is highest tier in bottom sponsors grid',
  );
  assert.ok(
    defaultCover.footerMetrics.qrMetrics.totalH <= 72,
    `QR dock stays ultra-compact (${defaultCover.footerMetrics.qrMetrics.totalH}px)`,
  );
}

// 9. Stress test: 0px overlap across all 180 combinations of format x mainSponsorCoverPct x sponsorsCoverPct x sponsorCount
{
  const makeSponsors = (n: number): GraphicSponsor[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `stress-sp-${i}`,
      name: i === 0 ? 'Apex Presenting Sports' : `Sponsor Partner ${i + 1}`,
      tier: i === 0 ? 'presenting' : i < 2 ? 'platinum' : i < 4 ? 'gold' : i < 7 ? 'silver' : 'bronze',
      placement: i === 0 ? 'main' : 'footer',
      logoUrl: 'https://example.com/logo.png',
    }));

  for (const format of ['square', 'post', 'story'] as const) {
    const minExpectedContent = format === 'square' ? 300 : format === 'story' ? 480 : 360;
    for (const mainPct of [2, 5, 10]) {
      for (const spPct of [10, 24, 40, 55]) {
        for (const spCount of [0, 1, 3, 6, 12]) {
          const sponsors = makeSponsors(spCount);
          const layout = computeGraphicLayout({
            format,
            config: defaultGraphicConfig({
              header: { mainSponsorCoverPct: mainPct, showMainSponsor: true },
              footer: { sponsorsCoverPct: spPct, showSponsors: true, showQr: true },
            }),
            header: {
              clubName: 'Westside United Football Club',
              title: 'Summer Invitational Championship Cup 2026',
              subtitle: 'Finals Weekend',
              tag: 'MATCHDAY',
              meta: [{ icon: 'calendar', text: 'Sat 12 Dec · 3:00 PM' }],
              sponsors,
            },
            footer: {
              sponsors,
              qr: { dataUrl: 'data:image/png;base64,AA==' },
              clubLink: 'itsfootball.club/westside',
            },
          });

          const tag = `${format} main=${mainPct}% sp=${spPct}% n=${spCount}`;
          assert.ok(layout.contentRect.y >= layout.headerMetrics.totalH, `${tag}: content starts at/below header`);
          assert.ok(
            layout.contentRect.y + layout.contentRect.h <= layout.H - layout.footerMetrics.totalH,
            `${tag}: content ends above footer (contentBottom=${layout.contentRect.y + layout.contentRect.h}, footerTop=${layout.H - layout.footerMetrics.totalH})`,
          );
          assert.ok(
            layout.contentRect.h >= minExpectedContent,
            `${tag}: content height >= ${minExpectedContent}px (got ${layout.contentRect.h}px)`,
          );
        }
      }
    }
  }
}

console.log('lib/graphics/layout.check.ts: ALL PASSED');



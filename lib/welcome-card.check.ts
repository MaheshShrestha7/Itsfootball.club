import assert from 'node:assert/strict';
import {
  WELCOME_HEADLINES,
  WELCOME_STYLES,
  defaultWelcomeHeadline,
  effectiveWelcomeStyle,
  getWelcomeHeadline,
  resolveWelcomePalette,
  resolveWelcomeRole,
  welcomeFileName,
} from './welcome-card-meta';

// Exactly 7 distinct variations, matching the Birthday card family
assert.equal(WELCOME_STYLES.length, 7);
assert.equal(new Set(WELCOME_STYLES.map(s => s.id)).size, 7);
assert.equal(WELCOME_STYLES.find(s => s.id === 'seal')?.worksWithoutPhoto, true);

// 3 headline presets
assert.equal(WELCOME_HEADLINES.length, 3);
assert.equal(getWelcomeHeadline('signing').bottom, 'SIGNING');
assert.equal(getWelcomeHeadline(undefined).short, 'WELCOME TO THE CLUB');

// No-photo fallback automatically picks Club Seal & Kit
assert.equal(effectiveWelcomeStyle('ucl', false), 'seal');
assert.equal(effectiveWelcomeStyle('magazine', false), 'seal');
assert.equal(effectiveWelcomeStyle('ucl', true), 'ucl');

// Palette resolution reuses shared contrast rules
const yellow = resolveWelcomePalette('#FACC15', '#111827', 'club');
assert.equal(yellow.inkOnPrimary, '#0A0A0C');

// Role resolution across any club member type
const playerRole = resolveWelcomeRole({
  roles: ['Player'],
  player_position: 'ST',
  jersey_number: 10,
  team_name: 'First Team',
});
assert.equal(playerRole.category, 'player');
assert.equal(playerRole.roleLabel, 'Striker');
assert.equal(playerRole.unitLabel, 'First Team');

const coachRole = resolveWelcomeRole({
  roles: ['Manager'],
  team_name: "Women's First Team",
});
assert.equal(coachRole.category, 'staff');
assert.equal(coachRole.roleLabel, 'Manager');
assert.equal(coachRole.unitLabel, "Women's First Team");

const committeeRole = resolveWelcomeRole({
  is_executive: true,
  executive_title: 'Club Treasurer',
  role: 'Executive Committee',
});
assert.equal(committeeRole.category, 'committee');
assert.equal(committeeRole.roleLabel, 'Club Treasurer');
assert.equal(committeeRole.unitLabel, 'Executive Committee');

const supporterRole = resolveWelcomeRole({
  role: 'supporter',
  membership_tier: 'Gold Supporter',
});
assert.equal(supporterRole.category, 'member');
assert.equal(supporterRole.roleLabel, 'Official Supporter');
assert.equal(supporterRole.unitLabel, 'Gold Supporter');
assert.equal(defaultWelcomeHeadline(supporterRole.category), 'member');

// Clean download filename
assert.equal(
  welcomeFileName('himalayan-fc', "Liam O'Connor", 'heritage', 'post'),
  'himalayan-fc-welcome-liam-o-connor-heritage-post.png',
);

console.log('welcome-card checks passed');

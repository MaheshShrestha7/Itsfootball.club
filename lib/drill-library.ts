// The default training library: drills a coach can add to a session plan, each with its diagram already drawn,
// and ready-made sessions built from them. Checked against Football Australia's National Curriculum, FIFA 11+,
// Fundamentals+ and the RAMP warm-up (Dec 2026). Once added, a coach can change any word, minute or drawing.
import type { Activity, Phase } from './session-plan';
import type { BoardItem, Pt } from './tactics-board';

/** What a drill works on, for the filter on the pick screen */
export const TOPICS = [
  'Warm-up', 'Rondos', 'Passing', 'Running with the ball', '1 v 1', 'Finishing', 'Transitions', 'Games', 'Set pieces', 'Keepers', 'Cool-down',
] as const;
export type Topic = (typeof TOPICS)[number];

/** Age bands on the pick screen; a drill shows under every band its ages touch */
export const AGES = [
  { key: 'young', label: '5 to 8', lo: 5, hi: 8 },
  { key: 'mid', label: '9 to 12', lo: 9, hi: 12 },
  { key: 'teen', label: '13 and up', lo: 13, hi: 99 },
] as const;
export type AgeKey = (typeof AGES)[number]['key'];

export interface Drill extends Activity { id: string; topic: Topic; ages: [number, number]; phase: Phase }

// ---- Diagram pieces, on the drill grid: [left, top] in percent of a 4 by 3 grid ----
const WHITE = '#FFFFFF', YELLOW = '#FACC15', BLUE = '#38BDF8';
const me = (x: number, y: number, n = 1): BoardItem => ({ t: 'mate', x, y, n });
const them = (x: number, y: number, n = 1): BoardItem => ({ t: 'opp', x, y, n });
const cone = (x: number, y: number): BoardItem => ({ t: 'cone', x, y });
const ball = (x: number, y: number): BoardItem => ({ t: 'ball', x, y });
const pass = (...p: Pt[]): BoardItem => ({ t: 'pass', c: WHITE, p });
const run = (...p: Pt[]): BoardItem => ({ t: 'run', c: YELLOW, p });
const dribble = (...p: Pt[]): BoardItem => ({ t: 'dribble', c: BLUE, p });
const box = (x0: number, y0: number, x1: number, y1: number) => [cone(x0, y0), cone(x1, y0), cone(x0, y1), cone(x1, y1)];
const goal = (x: number, y: number) => [cone(x - 4, y), cone(x + 4, y)];
const board = (...items: (BoardItem | BoardItem[])[]) => ({ items: items.flat() });

export const DRILLS: Drill[] = [
  // ---- Warm-up and activation ----
  {
    id: 'fifa-11', name: 'FIFA 11+ warm-up', topic: 'Warm-up', phase: 'warm', minutes: 20, ages: [14, 99], area: '30 m long, 2 lines of cones',
    how: 'Part 1, 8 min: running drills (straight, hip out, hip in, circle a partner, shoulder contact, quick forward and back). Part 2, 10 min: plank, side plank, Nordic hamstring, single-leg balance, squats, jumps. Part 3, 2 min: faster running with cutting. At least twice a week.',
    points: 'Knees over toes\nSoft landings\nStay tall\nDo the exercises in order', kit: '12 cones',
    board: board([10, 25, 40, 55, 70, 85].map(x => cone(x, 30)), [10, 25, 40, 55, 70, 85].map(x => cone(x, 70)), me(6, 30, 1), me(6, 70, 2), run([10, 30], [85, 30]), run([10, 70], [85, 70])),
  },
  {
    id: 'fundamentals', name: 'Fundamentals+', topic: 'Warm-up', phase: 'warm', minutes: 10, ages: [5, 13], area: '20 by 20 m',
    how: 'Football Australia’s injury-prevention and movement programme, adapted from FIFA 11+ Kids. Do at least 3 of its 7 exercises each session so the whole set gets done twice a week.',
    points: 'Keep it fun\nLand softly\nHold your balance\nMove up a level once the group does it well', kit: '8 cones',
    board: board(box(15, 15, 85, 85), me(30, 35, 1), me(50, 50, 2), me(70, 35, 3), me(40, 70, 4), me(65, 70, 5)),
  },
  {
    id: 'gates', name: 'Dribble through the gates', topic: 'Warm-up', phase: 'warm', minutes: 8, ages: [5, 99], area: '20 by 20 m',
    how: 'One ball each. Dribble through as many 1 m gates as you can in 60 seconds, rest, then go again.',
    points: 'Little touches\nHead up to find a free gate\nChange speed after the gate', kit: '20 cones, a ball each',
    board: board(
      [[25, 25], [50, 20], [75, 30], [30, 55], [62, 55], [25, 80], [55, 82], [80, 72]].flatMap(([x, y]) => [cone(x - 3, y), cone(x + 3, y)]),
      me(15, 40, 1), dribble([15, 40], [30, 55], [50, 20]), ball(16, 42), me(70, 88, 2), dribble([70, 88], [80, 72]),
    ),
  },
  {
    id: 'mobility', name: 'Dynamic mobility lanes', topic: 'Warm-up', phase: 'warm', minutes: 6, ages: [11, 99], area: '4 lanes of 20 m',
    how: 'One length each of leg swings, walking lunge with a twist, inchworm, world’s greatest stretch, high knees, A-skips, side shuffle and carioca. Finish with 2 runs to 80% and 2 at full speed.',
    points: 'Full range, no bouncing\nBreathe out on the stretch\nLast runs at full speed', kit: '8 cones',
    board: board([20, 40, 60, 80].flatMap(y => [cone(10, y), cone(90, y)]), [20, 40, 60, 80].map((y, i) => me(14, y, i + 1)), [20, 40, 60, 80].map(y => run([18, y], [88, y]))),
  },
  {
    id: 'rob-nest', name: 'Rob the nest', topic: 'Warm-up', phase: 'warm', minutes: 8, ages: [5, 10], area: '20 by 20 m',
    how: 'Four teams, a nest in each corner, all the balls in the middle. Dribble a ball home one at a time. When the middle is empty, steal from the other nests.',
    points: 'Dribble, don’t carry\nLook up to see which nest is open', kit: '16 cones, 12 balls',
    board: board(box(8, 8, 18, 18), box(82, 8, 92, 18), box(8, 82, 18, 92), box(82, 82, 92, 92), ball(48, 48), ball(52, 52), ball(52, 46), me(20, 20, 1), me(80, 80, 2), run([20, 20], [47, 46]), dribble([50, 52], [80, 80])),
  },
  {
    id: 'reaction', name: 'Colour reaction sprints', topic: 'Warm-up', phase: 'warm', minutes: 5, ages: [9, 99], area: '2 m apart, cones 5 m behind',
    how: 'Pairs face each other. The coach calls a colour and both race to that cone. Best of 5, then swap partners.',
    points: 'First step low and quick\nArms drive', kit: 'Coloured cones',
    board: board(me(40, 50, 1), them(60, 50, 2), cone(15, 30), cone(15, 70), cone(85, 30), cone(85, 70), run([38, 50], [17, 31]), run([62, 50], [83, 31])),
  },
  {
    id: 'welcome', name: 'Welcome and today’s focus', topic: 'Warm-up', phase: 'warm', minutes: 5, ages: [5, 99],
    how: 'Gather the players. Say what today works on and why, in one or two sentences.',
  },

  // ---- Rondos and keeping the ball ----
  {
    id: 'rondo-3v1', name: '3 v 1 triangle', topic: 'Rondos', phase: 'skill', minutes: 8, ages: [7, 10], area: '12 by 12 m to 15 by 15 m',
    how: 'Three keep the ball away from one in the middle. Whoever loses it swaps with the defender.',
    points: 'Move along your side to open a passing angle\nOpen your hips to receive', kit: '4 cones, 1 ball',
    board: board(box(15, 10, 85, 90), me(20, 30, 1), me(80, 30, 2), me(50, 85, 3), them(52, 45), ball(22, 32), pass([22, 30], [78, 30]), run([50, 85], [70, 70])),
  },
  {
    id: 'rondo-4v1', name: 'Keep the ball, 4 v 1', topic: 'Rondos', phase: 'skill', minutes: 10, ages: [8, 99], area: '10 by 10 m to 15 by 15 m',
    how: 'Four pass around one. Swap the middle player every minute, or when they win it.',
    points: 'Open your body to the next pass\nMove to make an angle\nPass to the side away from the defender', kit: '4 cones, 1 ball',
    board: board(box(15, 10, 85, 90), me(50, 12, 1), me(83, 50, 2), me(50, 88, 3), me(17, 50, 4), them(50, 50), ball(52, 14), pass([50, 14], [81, 50])),
  },
  {
    id: 'rondo-5v2', name: '5 v 2 rondo', topic: 'Rondos', phase: 'skill', minutes: 12, ages: [11, 99], area: '15 by 15 m to 15 by 20 m',
    how: 'Five outside, two inside. A pass between the two defenders scores a point. A defender who wins it swaps with the player who lost it.',
    points: 'Play to the far foot\nThink one pass ahead\nDefenders press as a pair and cut the split pass', kit: '4 cones, 1 ball, 2 bibs',
    board: board(box(12, 8, 88, 92), me(30, 10, 1), me(70, 10, 2), me(86, 60, 3), me(50, 90, 4), me(14, 60, 5), them(42, 45, 1), them(58, 52, 2), ball(32, 12), pass([30, 12], [50, 88])),
  },
  {
    id: 'possession-4v4-3', name: '4 v 4 plus 3', topic: 'Rondos', phase: 'skill', minutes: 15, ages: [11, 99], area: '30 by 25 m',
    how: 'Two teams of 4 and 3 neutral players, one on each end line and one in the middle, who play for the team with the ball. Six passes, or end to end through the middle player, scores a point.',
    points: 'Make the pitch big with the ball, small without it\nLook for the third man\nThe middle player plays forward', kit: '4 cones, 3 bibs per colour, neutral bibs',
    board: board(box(8, 8, 92, 92), me(50, 6, 9), me(50, 94, 9), me(50, 50, 9), me(25, 30, 1), me(75, 30, 2), me(25, 70, 3), me(75, 70, 4), them(40, 35, 1), them(60, 65, 2), them(30, 55, 3), them(70, 45, 4), pass([25, 70], [50, 52]), pass([50, 48], [50, 8])),
  },

  // ---- Passing ----
  {
    id: 'pairs', name: 'Passing in pairs', topic: 'Passing', phase: 'skill', minutes: 15, ages: [5, 99], area: '5 to 10 m apart',
    how: 'Two touches, then pass. Move back a step after five good ones. Then receive and turn.',
    points: 'Pass with the inside of the foot\nFirst touch out of your feet', kit: '1 ball per pair',
    board: board(me(25, 35, 1), me(75, 35, 2), me(25, 70, 3), me(75, 70, 4), ball(28, 35), pass([28, 35], [72, 35]), pass([72, 70], [28, 70]), ball(72, 70)),
  },
  {
    id: 'y-passing', name: 'Y passing', topic: 'Passing', phase: 'skill', minutes: 12, ages: [10, 99], area: '20 m stem, two 10 m arms',
    how: 'A passes up to B, B lays it back to C, C plays long to D on an arm. Everyone follows their pass.',
    points: 'Check away before you show\nReceive on your back foot\nPass firm along the ground', kit: '4 cones, 2 balls',
    board: board(cone(50, 90), cone(50, 55), cone(25, 15), cone(75, 15), me(50, 92, 1), me(50, 52, 2), me(42, 70, 3), me(25, 12, 4), ball(50, 88), pass([50, 88], [50, 56]), pass([50, 56], [44, 68]), pass([44, 68], [27, 16]), run([50, 92], [50, 60])),
  },
  {
    id: 'third-man', name: 'Third-man square', topic: 'Passing', phase: 'skill', minutes: 12, ages: [12, 99], area: '15 by 15 m',
    how: 'Corner to the middle, the middle lays it off to the next corner, who plays to the far corner the middle player made space for.',
    points: 'Lay-off to the receiver’s front foot\nThe third player moves just before the lay-off', kit: '4 cones, 2 balls',
    board: board(box(15, 10, 85, 90), me(15, 90, 1), me(50, 50, 2), me(85, 90, 3), me(85, 10, 4), me(15, 10, 5), ball(17, 88), pass([17, 88], [48, 52]), pass([52, 52], [83, 88]), pass([83, 88], [83, 12]), run([85, 14], [70, 20])),
  },
  {
    id: 'one-two', name: '1-2 through the gates', topic: 'Passing', phase: 'skill', minutes: 10, ages: [9, 99], area: '20 by 20 m',
    how: 'Pairs with one ball. Play a 1-2 with your partner to get through a gate.',
    points: 'Pass and move straight away\nReturn pass into the space ahead, not to feet', kit: '12 cones, 1 ball per pair',
    board: board([[35, 40], [65, 30], [50, 70]].flatMap(([x, y]) => [cone(x - 3, y), cone(x + 3, y)]), me(30, 60, 1), me(55, 52, 2), ball(32, 58), pass([32, 58], [53, 52]), run([30, 60], [35, 36]), pass([55, 50], [36, 32])),
  },
  {
    id: 'switches', name: 'Long switches', topic: 'Passing', phase: 'skill', minutes: 12, ages: [13, 99], area: 'Two 10 by 10 m boxes, 35 to 40 m apart',
    how: 'Three short passes in your box, then a driven or lofted pass to the other box.',
    points: 'Lock the ankle\nStrike through the middle of the ball\nFirst touch to kill it', kit: '8 cones, 2 balls',
    board: board(box(5, 30, 25, 70), box(75, 30, 95, 70), me(10, 40, 1), me(20, 60, 2), me(12, 62, 3), me(80, 40, 4), me(90, 60, 5), me(85, 50, 6), ball(20, 58), pass([10, 42], [20, 58]), pass([22, 58], [83, 48])),
  },

  // ---- Running with the ball and 1 v 1 ----
  {
    id: 'mastery', name: 'Ball mastery block', topic: 'Running with the ball', phase: 'skill', minutes: 10, ages: [5, 12], area: '15 by 15 m',
    how: '30 seconds each of toe taps, sole rolls, inside-outside, pull-back and go, Cruyff turn and step-over, then a “turn!” game called by the coach.',
    points: 'Soft touches, little steps\nHead up between moves\nBoth feet', kit: 'A ball each',
    board: board(box(20, 15, 80, 85), me(35, 35, 1), me(65, 35, 2), me(35, 65, 3), me(65, 65, 4), ball(38, 37), ball(68, 37), ball(38, 67), ball(68, 67)),
  },
  {
    id: 'sharks', name: 'Sharks and minnows', topic: 'Running with the ball', phase: 'warm', minutes: 10, ages: [5, 10], area: '20 by 20 m',
    how: 'Everyone dribbles across the grid. Two sharks try to knock the balls out.',
    points: 'Keep the ball close\nHead up to see the sharks', kit: '4 cones, a ball each, 2 bibs',
    board: board(box(10, 10, 90, 90), me(15, 30, 1), me(15, 55, 2), me(15, 80, 3), them(50, 40, 1), them(55, 70, 2), dribble([18, 30], [85, 30]), dribble([18, 55], [85, 60]), ball(18, 32)),
  },
  {
    id: '1v1-goals', name: '1 v 1 to small goals', topic: '1 v 1', phase: 'skill', minutes: 15, ages: [7, 99], area: '15 by 10 m',
    how: 'Go past your partner and score. The defender serves the ball in so it starts like a game. Swap partners every two minutes.',
    points: 'Attack at speed\nChange direction to go past', kit: '8 cones, 1 ball per pair',
    board: board(goal(50, 8), goal(50, 92), me(50, 80, 1), them(50, 30, 1), ball(50, 76), dribble([50, 76], [35, 50], [50, 12])),
  },
  {
    id: '1v1-defend', name: '1 v 1 defending: show them outside', topic: '1 v 1', phase: 'skill', minutes: 12, ages: [10, 99], area: '10 m wide, 20 m long',
    how: 'The defender passes to the attacker and closes them down. The attacker scores by crossing the end line; a defender who wins it scores in the gate behind.',
    points: 'Close down fast, slow down for the last 2 m\nSide-on, stay on your feet\nShow them onto the weak foot or the touchline', kit: '6 cones, balls',
    board: board(cone(25, 8), cone(75, 8), cone(25, 92), cone(75, 92), goal(50, 96), them(50, 15, 1), me(50, 70, 1), pass([50, 68], [50, 18]), run([50, 70], [44, 30])),
  },
  {
    id: '2v1', name: '2 v 1 to goal', topic: '1 v 1', phase: 'skill', minutes: 15, ages: [9, 99], area: '25 by 20 m, a goal and keeper',
    how: 'Two attackers from halfway against one defender on the edge of the box. Finish within 8 seconds.',
    points: 'Dribble at the defender to commit them\nPass when they come to you\nSupport player stays wide and level', kit: 'Goal, balls, cones',
    board: board(goal(50, 6), them(50, 8, 1), them(50, 40, 2), me(40, 85, 1), me(70, 85, 2), ball(40, 81), dribble([40, 81], [45, 50]), run([70, 85], [70, 40]), pass([46, 48], [68, 38])),
  },

  // ---- Finishing ----
  {
    id: 'shoot-follow', name: 'Shoot and follow', topic: 'Finishing', phase: 'skill', minutes: 10, ages: [5, 99], area: 'Penalty box',
    how: 'One touch out of your feet, shoot, get your ball and join the back of the other line.',
    points: 'Head over the ball\nHit the corners', kit: 'Goal, balls, 2 cones',
    board: board(goal(50, 6), them(50, 8, 1), cone(30, 60), cone(70, 60), me(30, 64, 1), me(70, 64, 2), ball(32, 60), pass([32, 58], [44, 9]), run([30, 60], [40, 25], [72, 64])),
  },
  {
    id: 'set-shoot', name: 'Set and shoot', topic: 'Finishing', phase: 'skill', minutes: 12, ages: [10, 99], area: 'Edge of the box',
    how: 'The shooter passes to a server, who lays it off for a first-time strike.',
    points: 'Approach at an angle\nPlant foot beside the ball\nAim low across the keeper', kit: 'Goal, balls',
    board: board(goal(50, 6), them(50, 8, 1), me(50, 40, 2), me(35, 80, 1), ball(37, 78), pass([37, 78], [49, 42]), pass([49, 42], [42, 55]), run([35, 80], [42, 57]), pass([42, 55], [55, 9])),
  },
  {
    id: 'cut-back', name: 'Cut-back finishing', topic: 'Finishing', phase: 'skill', minutes: 15, ages: [12, 99], area: 'Half a pitch',
    how: 'The winger dribbles to the byline and cuts it back. One striker attacks the near post, one the penalty spot.',
    points: 'Wingers look up before the cut-back\nStrikers arrive late, on the move, one near, one far', kit: 'Goal, balls',
    board: board(goal(50, 6), them(50, 8, 1), me(88, 70, 7), ball(88, 66), dribble([88, 66], [86, 12]), pass([86, 12], [55, 24]), me(55, 60, 9), me(40, 65, 10), run([55, 60], [58, 14]), run([40, 65], [52, 26])),
  },
  {
    id: 'waves-3v2', name: 'Finishing waves 3 v 2', topic: 'Finishing', phase: 'skill', minutes: 15, ages: [11, 99], area: 'Half a pitch',
    how: 'Three attackers from halfway against two defenders and a keeper. If the defenders win it, they score by dribbling over halfway. The next wave starts when the ball is dead.',
    points: 'Go early, before the defence sets\nOne run in behind\nShoot when you see the target', kit: 'Goal, balls, bibs',
    board: board(goal(50, 6), them(50, 8, 1), them(40, 30, 2), them(60, 30, 3), me(25, 85, 1), me(50, 88, 2), me(75, 85, 3), ball(50, 84), dribble([50, 84], [50, 55]), run([75, 85], [66, 20]), pass([50, 55], [66, 24])),
  },

  // ---- Transitions ----
  {
    id: 'win-back', name: 'Win it back in 5', topic: 'Transitions', phase: 'skill', minutes: 15, ages: [11, 99], area: '30 by 25 m, small goals',
    how: '4 v 4. The team that loses the ball scores a bonus point if it wins it back within 5 seconds.',
    points: 'Nearest player presses at once\nOthers close the space around the ball', kit: '4 small goals or 8 cones, bibs',
    board: board(goal(50, 6), goal(50, 94), them(50, 50, 1), me(40, 45, 1), me(60, 58, 2), me(35, 70, 3), them(70, 40, 2), them(30, 30, 3), ball(52, 52), run([40, 45], [48, 50]), run([60, 58], [54, 53])),
  },
  {
    id: '3v2-2v1', name: '3 v 2, then 2 v 1 back', topic: 'Transitions', phase: 'skill', minutes: 15, ages: [11, 99], area: '40 by 25 m, a goal each end',
    how: 'Three attack two. When it ends, the two defenders attack the other way against one of the attackers.',
    points: 'Switch from attack to defence in your head straight away\nFirst pass after winning it goes forward', kit: '2 goals, balls, bibs',
    board: board(goal(50, 6), goal(50, 94), me(30, 40, 1), me(50, 35, 2), me(70, 40, 3), them(42, 20, 1), them(58, 20, 2), ball(50, 31), run([42, 20], [40, 80]), run([58, 20], [60, 80])),
  },

  // ---- Games ----
  {
    id: '4v4', name: '4 v 4 game', topic: 'Games', phase: 'game', minutes: 15, ages: [5, 99], area: '30 by 20 m',
    how: 'Two small pitches so nobody sits out. No keepers. This is the MiniRoos format for under 6 and 7.',
    points: 'Spread out\nTalk to each other', kit: '4 small goals, bibs',
    board: board(goal(50, 6), goal(50, 94), me(30, 70, 1), me(70, 70, 2), me(50, 55, 3), me(50, 85, 4), them(30, 30, 1), them(70, 30, 2), them(50, 45, 3), them(50, 15, 4), ball(52, 55)),
  },
  {
    id: '3v3-four-goals', name: '3 v 3 to four goals', topic: 'Games', phase: 'game', minutes: 15, ages: [6, 12], area: '25 by 20 m',
    how: 'Two small goals on each end line. Score in either goal you attack. A goal after a switch of play counts double.',
    points: 'Look up and switch to the open goal\nSpread wide', kit: '4 small goals, bibs',
    board: board(goal(22, 6), goal(78, 6), goal(22, 94), goal(78, 94), me(30, 65, 1), me(70, 70, 2), me(50, 50, 3), them(35, 35, 1), them(65, 30, 2), them(55, 60, 3), ball(32, 63), pass([32, 63], [68, 68]), dribble([70, 70], [78, 12])),
  },
  {
    id: '5v5', name: '5 v 5 with keepers', topic: 'Games', phase: 'game', minutes: 20, ages: [9, 99], area: '40 by 30 m',
    how: 'Free play in 3 minute games with 1 minute rest. Stop it rarely, and only to show the session’s topic.',
    points: 'Play the session’s topic', kit: '2 goals, bibs, balls',
    board: board(goal(50, 4), goal(50, 96), them(50, 6, 1), me(50, 94, 1), me(25, 70, 2), me(75, 70, 3), me(40, 50, 4), me(60, 40, 5), them(25, 30, 2), them(75, 30, 3), them(45, 60, 4), them(60, 25, 5), ball(42, 52)),
  },
  {
    id: 'conditioned', name: 'Conditioned game', topic: 'Games', phase: 'game', minutes: 20, ages: [9, 99], area: 'Half a pitch, 7 v 7 or 8 v 8',
    how: 'A game with a rule that rewards the topic. For example: a goal after a cut-back counts double, or win it in the front third and score within 10 seconds for 3 points.',
    points: 'Freeze play to show one good example, then let them play', kit: '2 goals, bibs, balls',
    board: board(goal(50, 4), goal(50, 96), { t: 'zone', c: YELLOW, x: 5, y: 8, w: 18, h: 40 }, { t: 'zone', c: YELLOW, x: 77, y: 8, w: 18, h: 40 }, them(50, 6, 1), me(50, 94, 1), me(15, 35, 7), me(45, 30, 9), me(60, 55, 8), them(40, 20, 2), them(60, 22, 3), ball(15, 32), pass([15, 32], [43, 32])),
  },
  {
    id: 'match-play', name: 'Match play', topic: 'Games', phase: 'game', minutes: 20, ages: [5, 99], area: 'The team’s match format',
    how: 'A proper game with no stoppages: 4 v 4 for under 6 and 7, 7 v 7 for under 8 and 9, 9 v 9 for under 10 and 11. Watch the topic and save notes for the chat.',
    kit: '2 goals, bibs',
  },

  // ---- Set pieces ----
  {
    id: 'corners-attack', name: 'Attacking corners', topic: 'Set pieces', phase: 'skill', minutes: 15, ages: [12, 99], area: 'Full penalty box',
    how: 'Practise two routines, such as a near-post flick and a back-post run, and a short corner.',
    points: 'A signal for each routine\nStart runs late and together\nSomeone guards the edge of the box', kit: 'Goal, balls, bibs',
    board: board(goal(50, 4), them(50, 6, 1), me(95, 4, 7), ball(94, 6), pass([94, 6], [60, 16]), me(55, 40, 9), me(40, 38, 5), me(30, 45, 4), me(50, 60, 8), run([55, 40], [60, 18]), run([40, 38], [35, 14]), them(55, 20, 2), them(40, 22, 3)),
  },
  {
    id: 'corners-defend', name: 'Defending corners', topic: 'Set pieces', phase: 'skill', minutes: 12, ages: [12, 99], area: 'Full penalty box',
    how: 'Decide zonal or man to man and practise it against live attackers.',
    points: 'A player on the near post\nClear it high and wide\nStep up together after the clearance', kit: 'Goal, balls, bibs',
    board: board(goal(50, 4), me(50, 6, 1), me(44, 6, 2), me(42, 14, 5), me(52, 14, 4), me(62, 14, 6), me(55, 24, 8), them(95, 4, 7), ball(94, 6), them(48, 30, 9), them(60, 32, 10)),
  },
  {
    id: 'free-kicks', name: 'Free kicks and the wall', topic: 'Set pieces', phase: 'skill', minutes: 12, ages: [12, 99], area: '20 to 25 m from goal',
    how: 'Free kicks from 20 to 25 m with a wall of 3 or 4 players or cones.',
    points: 'One player lines up the wall with the keeper\nOthers pick up runners', kit: 'Goal, balls',
    board: board(goal(50, 4), them(50, 6, 1), them(40, 35, 2), them(45, 35, 3), them(50, 35, 4), me(42, 65, 10), ball(42, 60), pass([42, 60], [58, 8])),
  },
  {
    id: 'throw-ins', name: 'Quick throw-ins', topic: 'Set pieces', phase: 'skill', minutes: 8, ages: [7, 12], area: 'The touchline',
    how: 'Groups of 3: a thrower and two runners. A point for getting the ball back from a runner within 3 seconds.',
    points: 'Both feet down\nBall from behind the head\nThrow to feet or into space ahead', kit: 'Balls',
    board: board(me(6, 50, 1), ball(5, 47), me(30, 40, 2), me(35, 65, 3), run([30, 40], [25, 25]), pass([7, 48], [24, 27]), run([6, 50], [15, 40])),
  },

  // ---- Keepers ----
  {
    id: 'keeper', name: 'Keeper warm-up and handling', topic: 'Keepers', phase: 'warm', minutes: 12, ages: [9, 99], area: 'The goal',
    how: 'Footwork through cones, catches at chest and head height, low saves to both sides, then shots from 12 m.',
    points: 'Hands in a W behind the ball\nGet your body behind it\nSet your feet before the shot', kit: 'Goal, 6 balls, 4 cones',
    board: board(goal(50, 6), them(50, 9, 1), cone(35, 25), cone(45, 25), cone(55, 25), cone(65, 25), me(50, 50, 2), ball(50, 47), pass([50, 47], [44, 12])),
  },

  // ---- Cool-down ----
  {
    id: 'walk-down', name: 'Jog and walk-down', topic: 'Cool-down', phase: 'cool', minutes: 3, ages: [5, 99],
    how: 'Easy jog, then walk, a few deep breaths.',
  },
  {
    id: 'stretches', name: 'Static stretches', topic: 'Cool-down', phase: 'cool', minutes: 8, ages: [11, 99],
    how: 'Hold each 20 to 30 seconds a side: hamstring, quad, kneeling hip flexor, calf, glute (figure four), groin (butterfly), lower back (knee hug). Keep these for after training, not before.',
    points: 'Hold still, no bouncing\nA stretch, not a pain',
  },
  {
    id: 'chat', name: 'Pack up and chat', topic: 'Cool-down', phase: 'cool', minutes: 5, ages: [5, 99],
    how: 'Everyone picks up five cones. One thing that went well, and one thing to remember for the next game.',
  },
];

const byId = new Map(DRILLS.map(d => [d.id, d]));

/** A drill as it goes into a plan: the library's own fields left behind */
export function asActivity({ id: _id, topic: _t, ages: _a, ...a }: Drill, patch?: Partial<Activity>): Activity {
  return { ...a, ...(a.board ? { board: { items: a.board.items.map(i => ({ ...i })) } } : {}), ...patch };
}

export const fitsAge = (d: Pick<Drill, 'ages'>, age: AgeKey | '') => {
  const band = AGES.find(a => a.key === age);
  return !band || (d.ages[0] <= band.hi && d.ages[1] >= band.lo);
};

export interface ReadySession { id: string; name: string; focus: string; ages: [number, number]; bring: string; items: [string, number, Partial<Activity>?][] }

/** Whole sessions built from the drills, with their minutes */
export const SESSIONS: ReadySession[] = [
  {
    id: 'fun-young', name: 'Fun football', focus: 'Dribbling and having fun', ages: [5, 8], bring: 'Balls, cones, bibs, small goals',
    items: [['rob-nest', 8], ['fundamentals', 7, { name: 'Fundamentals+, 3 exercises' }], ['1v1-goals', 8], ['4v4', 18], ['chat', 4]],
  },
  {
    id: 'keep-ball', name: 'Keep the ball', focus: 'First touch and keeping the ball', ages: [9, 12], bring: 'Balls, cones, bibs, 2 goals',
    items: [['welcome', 5], ['fundamentals', 7], ['pairs', 8, { how: 'Two touches, then pass. Then receive across your body and turn.' }], ['rondo-3v1', 6], ['rondo-4v1', 6], ['possession-4v4-3', 15], ['conditioned', 23, { how: 'A goal after 6 passes in a row counts double.' }], ['chat', 5]],
  },
  {
    id: 'final-third', name: 'Attacking in the final third', focus: 'Creating and finishing chances from wide', ages: [13, 99], bring: 'Balls, cones, bibs, 2 goals',
    items: [['fifa-11', 20], ['rondo-5v2', 10], ['cut-back', 15], ['waves-3v2', 15], ['conditioned', 22, { how: 'A goal after a cut-back counts double.' }], ['walk-down', 2], ['stretches', 4], ['chat', 2]],
  },
  {
    id: 'defending', name: 'Defending and winning it back', focus: 'Pressing together and defending 1 v 1', ages: [13, 99], bring: 'Balls, cones, bibs, 2 goals',
    items: [['mobility', 6], ['reaction', 4], ['1v1-defend', 12], ['win-back', 15], ['3v2-2v1', 15], ['conditioned', 15, { how: 'Win it in the front third and score within 10 seconds for 3 points.' }], ['stretches', 5], ['chat', 3]],
  },
  {
    id: 'day-before', name: 'Day before the game', focus: 'Sharp, fresh and set pieces ready', ages: [13, 99], bring: 'Balls, cones, bibs, 2 goals',
    items: [['mobility', 6], ['rondo-5v2', 10, { how: 'Short blocks of 2 minutes. Keep it quick and sharp.' }], ['set-shoot', 10], ['corners-attack', 10], ['corners-defend', 10], ['5v5', 10, { how: 'Short games of 2 minutes.' }], ['chat', 4, { how: 'Team and plan for the game.' }]],
  },
  {
    id: 'recovery', name: 'Recovery', focus: 'Recover and loosen up', ages: [13, 99], bring: 'Balls, cones',
    items: [['walk-down', 8], ['mobility', 8], ['rondo-4v1', 10, { how: 'Light, two touches.' }], ['stretches', 12], ['chat', 7, { how: 'Look back at the game.' }]],
  },
  {
    id: 'pre-match', name: 'Pre-match warm-up', focus: 'Ready to play at full speed from kick-off', ages: [9, 99], bring: 'Balls, cones, bibs',
    items: [
      ['fifa-11', 6, { name: 'Raise and protect', how: 'Easy jog, then FIFA 11+ part 1 in 20 m lanes: straight, hip out, hip in, circle a partner, shoulder contact, quick forward and back. Under 14s do Fundamentals+.' }],
      ['mobility', 3, { name: 'Mobilise', how: 'Leg swings, walking lunge with a twist, world’s greatest stretch, A-skips, carioca. Build from half speed to 80%.' }],
      ['rondo-5v2', 5, { name: 'Rondo', how: 'Two touches. Defenders change every set. A pass between the two defenders scores a point.' }],
      ['possession-4v4-3', 6, { name: 'Possession to the end players', how: 'Keep it and play end to end through the neutral players for a point. Short games with a rest between.' }],
      ['reaction', 2, { name: 'Reaction sprints', how: 'Pairs face each other. The coach calls a colour and both race to that cone. Walk back. The last one is at match speed.' }],
      ['set-shoot', 3, { name: 'Finishing with the keepers', how: 'Pass, lay-off, strike first time. One line at a time, so the keeper can set. Everyone scores at least twice.' }],
    ],
  },
  {
    id: 'pre-match-young', name: 'Pre-match warm-up, under 9s', focus: 'Warm and on the ball before kick-off', ages: [5, 8], bring: 'Balls, cones',
    items: [['gates', 7], ['4v4', 6, { name: 'Quick 3 v 3', how: 'A quick small game, everyone on the ball.' }]],
  },
];

/** Minutes a pre-match warm-up ends before kick-off: water, shirts on and one message from the coach */
export const WARMUP_GAP = 5;

/** The pre-match warm-up's six blocks in 15, 25 or 35 minutes, each block a little longer as time allows */
export const WARMUP_LENGTHS: Record<string, number[]> = { '15': [4, 2, 3, 3, 1, 2], '25': [6, 3, 5, 6, 2, 3], '35': [8, 4, 6, 9, 3, 5] };
/** How many turned up: the groups and grid sizes for the rondo, possession and finishing blocks, by block number */
export const WARMUP_PLAYERS = ['8', '12', '16', '20'] as const;
export const WARMUP_SETUPS: Record<number, Record<string, string>> = {
  2: { '8': '2 groups of 3 v 1, 12 by 12 m', '12': '2 groups of 4 v 2, 15 by 15 m', '16': '2 groups of 6 v 2, 15 by 20 m', '20': '4 groups of 4 v 1, 12 by 12 m' },
  3: { '8': '3 v 3 and 2 end players, 25 by 20 m', '12': '5 v 5 and 2 end players, 30 by 25 m', '16': '6 v 6 and 4 neutrals, 35 by 25 m', '20': '2 games of 4 v 4 and 2, 30 by 25 m' },
  5: { '8': '2 lines, 1 goal', '12': '2 lines, 1 goal', '16': '4 lines, 2 goals', '20': '4 lines, 2 goals' },
};

/** A ready-made session as a plan's activities, with the session's own minutes and words */
export const sessionActivities = (s: ReadySession): Activity[] =>
  s.items.flatMap(([id, minutes, patch]) => {
    const d = byId.get(id);
    return d ? [asActivity(d, { minutes, ...patch })] : [];
  });

export const sessionMinutes = (s: ReadySession) => s.items.reduce((n, [, m]) => n + m, 0);

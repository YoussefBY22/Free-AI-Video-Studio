/* Pose and expression library for « Film muet 2 ». Adapted from the Lemo-Opuscar silent-film demo (demo/poses.js), MIT License,
   Copyright (c) 2026 Lemomo (LemoLab) (full licence text at the top of ./ink.js). Built on figure.js P0().
   Rule of the rig: raise arms by abduction (sideways) when the face must stay visible; keyframes are always eased by the caller. */
import { P0, runPose, walkPose, mixPose } from './figure.js';

export const EXPRS = {
  deadpan: { open: .78, brow: 0, look: [0, 0] },
  proud: { open: .32, brow: .5, browA: -.35, smile: .75, look: [0, -.3] },
  alarm: { open: 1.35, brow: 1.3, browA: .5, mouthOpen: .55, mouthW: .75 },
  tender: { open: .55, brow: .35, browA: .85, smile: .65, look: [.2, .5] },
  worry: { open: .95, brow: .5, browA: .6, smile: -.2 },
  glad: { open: .62, brow: .45, browA: -.7, smile: .75, look: [0, -.1] },
  hope: { open: 1.0, brow: .7, browA: -1.0, smile: .1, look: [0, -.2] },
  sad: { open: .6, brow: .55, browA: .9, smile: -.5, look: [0, .45] },
  wink: { open: .9, brow: .3, smile: .7, wink: 1, winkAmt: 1 },
};
export const clonePose = (p) => mixPose(p, p, 0);
const arm = (fl, abd, el, wr, hand, edge) => ({ fl, abd, el, wr, hand, ...(edge != null ? { edge } : {}) });
const legs = (p, L, R) => { p.L = { abd: .08, ankle: 0, ...L }; p.R = { abd: .05, ankle: 0, ...R }; return p; };

// poseByName(name, t): t = seconds in the pose (only the animated ones use it)
export function poseByName(name, t = 0) {
  const p = P0();
  switch (name) {
    case 'work': Object.assign(p, { lean: .36, nod: .22 }); p.aL = arm(.95, .1, .55, .1, 'relax'); p.aR = arm(.85, .12, .6, .1, 'relax'); legs(p, { hip: .12, knee: .1 }, { hip: -.04, knee: .04 }); p.expr = 'deadpan'; break;
    case 'lift': Object.assign(p, { lean: -.1, nod: -.28 }); p.aL = arm(2.85, .1, .55, .15, 'grip', .8); p.aR = arm(2.85, .1, .55, .15, 'grip', .8); legs(p, { hip: .1, knee: .05 }, { hip: -.12, knee: 0, ankle: .05 }); p.expr = 'proud'; break;
    case 'carry': p.aL = arm(.75, .05, .95, .1, 'grip'); p.aR = arm(.75, .05, .95, .1, 'grip'); p.expr = 'proud'; break;
    case 'proud': Object.assign(p, { lean: -.08, nod: -.14 }); p.aL = arm(.15, .5, 1.5, .1, 'fist'); p.aR = arm(.1, .5, 1.5, .1, 'fist'); p.expr = 'proud'; break;
    case 'doubletake': case 'alarm': Object.assign(p, { lean: -.12, nod: -.15 }); p.aL = arm(1.25, .5, 1.35, -.3, 'open'); p.aR = arm(1.15, .5, 1.45, -.3, 'open'); legs(p, { hip: .15, knee: .15 }, { hip: -.1, knee: .05 }); p.expr = 'alarm'; break;
    case 'stop': Object.assign(p, { lean: -.12, nod: -.05 }); legs(p, { hip: .45, abd: .1, knee: .15, ankle: -.1 }, { hip: -.25, abd: .08, knee: .3 }); p.aL = arm(.6, .3, .6, 0, 'open'); p.aR = arm(.3, .3, .6, 0, 'open'); p.expr = 'deadpan'; break;
    case 'knees': Object.assign(p, { lean: .55, nod: .1 }); legs(p, { hip: .45, abd: .12, knee: .55, ankle: .1 }, { hip: .35, abd: .1, knee: .5, ankle: .1 }); p.aL = arm(.55, .2, .15, 0, 'relax'); p.aR = arm(.5, .2, .15, 0, 'relax'); p.expr = 'worry'; break;
    case 'bend': Object.assign(p, { lean: .75, nod: .3 }); legs(p, { hip: .5, knee: .45, ankle: .1 }, { hip: .3, knee: .4, ankle: .1 }); p.aL = arm(1.3, .12, .1, 0, 'open'); p.aR = arm(1.2, .12, .1, 0, 'open'); p.expr = 'deadpan'; break;
    case 'kneel': Object.assign(p, { lean: .12, nod: .2 }); p.L = { hip: 1.45, abd: .08, knee: 1.5, ankle: .1 }; p.R = { hip: -.15, abd: .05, knee: 1.95, ankle: -.95 }; p.aL = arm(.6, .06, .95, .1, 'grip'); p.aR = arm(.6, .06, .95, .1, 'grip'); p.expr = 'tender'; break;
    case 'give': Object.assign(p, { lean: .14, nod: .06 }); p.aL = arm(.95, .1, .35, 0, 'grip'); p.aR = arm(.95, .1, .35, 0, 'grip'); p.expr = 'tender'; break;
    case 'hold': p.aL = arm(.7, .18, .9, .05, 'open'); p.aR = arm(.7, .18, .9, .05, 'open'); p.expr = 'deadpan'; break;
    case 'reach': Object.assign(p, { lean: .26, nod: .12 }); p.aL = arm(1.25, .1, .1, 0, 'open'); p.aR = arm(1.2, .1, .1, 0, 'open'); legs(p, { hip: .3, knee: .2 }, { hip: -.1, knee: .1 }); p.expr = 'worry'; break;
    case 'sad': Object.assign(p, { lean: .12, nod: .4, headTilt: .08 }); p.aL = arm(.04, .02, .1, .1, 'relax'); p.aR = arm(.02, .02, .1, .1, 'relax'); p.expr = 'sad'; break;
    case 'sit': Object.assign(p, { lean: .06, nod: .12, headTilt: .08 }); p.L = { hip: 1.5, abd: .12, knee: 1.55, ankle: .15 }; p.R = { hip: 1.4, abd: .06, knee: 1.45, ankle: .2 }; p.aL = arm(.3, .12, .75, .15, 'relax'); p.aR = arm(.25, .12, .8, .15, 'relax'); p.expr = 'deadpan'; break;
    case 'point': p.aR = arm(1.5, .25, .1, 0, 'point'); p.aL = arm(.05, .03, .25, .1, 'relax'); p.expr = 'alarm'; break;
    case 'think': Object.assign(p, { nod: .25, headTilt: .06 }); p.aR = arm(1.6, .12, 2.1, .2, 'point'); p.aL = arm(.7, .1, 1.2, .1, 'relax'); p.expr = 'worry'; break;
    case 'cheer': Object.assign(p, { lean: -.08, nod: -.15 }); p.aL = arm(.3, 2.4, .3, .2, 'open'); p.aR = arm(.3, 2.4, .3, .2, 'open'); p.expr = 'glad'; break;
    case 'wave': { const w = Math.sin(t * 10) * .22; p.aR = arm(.3, 2.1 + w, .5, 0, 'open'); p.aL = arm(.04, .03, .2, .1, 'relax'); p.expr = 'glad'; break; }
    case 'tiptoe': Object.assign(p, { lean: .06, nod: -.05 }); legs(p, { hip: .35, knee: .5, ankle: -.6 }, { hip: -.25, knee: .35, ankle: -.8 }); p.aL = arm(.4, .25, 1.4, .4, 'relax'); p.aR = arm(-.3, .25, 1.2, .4, 'relax'); p.expr = 'worry'; break;
    default: p.nod = .03; p.expr = 'deadpan';   // stand
  }
  return p;
}
export { runPose, walkPose, mixPose, P0 };
export const ARMS_LOCKED = new Set(['work', 'lift', 'carry', 'give', 'hold', 'reach', 'kneel', 'sit', 'point', 'think', 'cheer', 'wave', 'sad', 'proud', 'knees', 'bend']);

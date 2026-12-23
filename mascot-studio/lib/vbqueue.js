// File d'attente unique pour toutes les voix fabriquées sur le PC (Voicebox surtout : ~4 Go de mémoire par lancement).
// Un seul travail à la fois pour tout le serveur : les clics suivants attendent leur tour au lieu de lancer
// plusieurs modèles en même temps (ce qui a saturé la mémoire et planté le PC le 09/12/2026).
// cancelAll() arrête tout : le processus en cours est tué et les travaux en attente sont abandonnés (bouton « Annuler »).
import { spawn } from 'node:child_process';

let tail = Promise.resolve();
let waiting = 0, running = 0, gen = 0;
const procs = new Set();

export function queueState() { return { running, waiting }; }
export const queueLength = () => waiting;
export const generation = () => gen;

// enregistre un processus lancé pour une voix, pour pouvoir l'arrêter
export function track(p) {
  if (!p) return p;
  procs.add(p);
  p.on('close', () => procs.delete(p));
  return p;
}

export function enqueue(fn) {
  const my = gen;
  waiting++;
  const run = tail.then(async () => {
    waiting--;
    if (my !== gen) throw new Error('Annulé.');
    running++;
    try { return await fn(); } finally { running--; }
  });
  tail = run.catch(() => {});
  return run;
}

// « Annuler » : tue le processus en cours (et ses enfants) et abandonne les travaux en attente
export function cancelAll() {
  gen++;
  let n = 0;
  for (const p of procs) {
    n++;
    try { if (process.platform === 'win32') spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }); else p.kill('SIGKILL'); } catch {}
  }
  procs.clear();
  return { stopped: n, dropped: waiting };
}

globalThis.voiceQueue = { enqueue, queueState, cancelAll, track };

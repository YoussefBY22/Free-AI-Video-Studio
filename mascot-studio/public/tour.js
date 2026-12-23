// Coquille commune de toutes les pages (refonte du 23/12/2026) :
// menu latéral (repliable sur téléphone), en-tête de page avec « ? », paragraphes d'aide changés en bulles « ? »,
// onglets de l'espace Voix, thème clair/sombre et visite guidée. Demande ui.js (chargé dans le <head>).
(() => {
  const PAGE = location.pathname.replace(/\/$/, '') || '/';
  const I = (n, s) => (window.UI ? UI.icon(n, s) : '');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ----- menu : mêmes mots et même ordre partout -----
  const MAIN = [['/', 'Tableau de bord', 'home'], ['/mascotte', 'Vidéos', 'film'], ['/clipping', 'Clipping', 'scissors'], ['/publier', 'Publier', 'send'], ['/chaines', 'Chaînes', 'tv']];
  const MAKE = [['/voix', 'Voix et son', 'mic'], ['/styles', 'Styles', 'palette'], ['/auto', 'Mode automatique', 'layers'], ['/assemblage', 'Assemblage', 'merge'], ['/skills', 'Skills', 'book']];
  const active = PAGE.startsWith('/voix') ? '/voix' : PAGE.startsWith('/chaines') ? '/chaines' : PAGE;
  const link = ([h, l, ic]) => `<a class="nl${h === active ? ' on' : ''}" href="${h}">${I(ic, 18)}<span>${l}</span>${h === '/publier' ? '<span class="n" id="navPub"></span>' : ''}</a>`;
  const side = document.createElement('aside');
  side.className = 'side';
  side.innerHTML = `<a class="brand" href="/"><i>${I('play', 14)}</i>Studio</a>${MAIN.map(link).join('')}<div class="grp">Fabrication</div>${MAKE.map(link).join('')}
    <div class="foot"><button type="button" id="bTour" title="Visite guidée de cette page">${I('help', 16)}<span>Visite</span></button><button type="button" id="bTheme" title="Mode clair ou sombre"></button></div>`;
  document.body.prepend(side);
  const scrim = document.createElement('div'); scrim.className = 'scrim'; document.body.prepend(scrim);
  document.body.classList.add('shell');
  scrim.onclick = () => document.body.classList.remove('nav-open');
  fetch('/api/pub/state').then((r) => r.json()).then((s) => {
    const n = (s.items || []).filter((i) => i.state === 'draft').length, el = document.getElementById('navPub');
    if (el && n) { el.textContent = n; el.title = n + ' à valider'; }
  }).catch(() => {});

  // ----- thème -----
  const bTheme = document.getElementById('bTheme');
  const setTheme = (light) => { document.documentElement.classList.toggle('light', light); localStorage.setItem('studio-theme', light ? 'light' : 'dark'); bTheme.innerHTML = I(light ? 'moon' : 'sun', 16) + `<span>${light ? 'Sombre' : 'Clair'}</span>`; };
  setTheme(localStorage.getItem('studio-theme') === 'light');
  bTheme.onclick = () => setTheme(!document.documentElement.classList.contains('light'));

  // ----- barre du haut (téléphone) et en-tête de page -----
  const header = document.querySelector('body > header');
  const main = document.querySelector('main');
  const moved = header ? [...header.children].filter((c) => !c.matches('h1, nav, .grow, .hbtn')) : [];
  if (header) header.innerHTML = `<button type="button" class="ibtn" id="bNav" aria-label="Menu">${I('menu', 20)}</button><a class="brand" href="/">Studio</a>`;
  document.getElementById('bNav')?.addEventListener('click', () => document.body.classList.toggle('nav-open'));
  const PAGES = {
    '/mascotte': ['Vidéos', 'Un script devient une vidéo animée, voix et sous-titres compris. Tout est fabriqué sur ton PC (0 token) ; seul un script écrit par Claude coûte des tokens.'],
    '/clipping': ['Clipping', 'Une longue vidéo devient des clips verticaux sous-titrés : télécharger, transcrire, choisir les moments, monter. Seul le choix des moments peut passer par Claude.'],
    '/styles': ['Styles', 'Les 99 styles visuels de la galerie. « Dans le studio » : ton PC les fabrique seul (0 token). « À la demande » : Claude écrit le film (tokens).'],
    '/voix': ['Voix et son', 'Toutes les voix (sur ton PC ou en ligne, gratuites). Choisis-en une par personnage ; « Copier » donne le nom à écrire dans le script.'],
    '/voix/creer': ['Voix et son', 'Un vocal à partir d\'un paragraphe, avec des émotions et des effets. Fabriqué sur ton PC (0 token).'],
    '/voix/jeu': ['Voix et son', 'Le jeu d\'acteur : chaque émotion jouée par une voix. Tu écoutes, tu valides ou tu demandes de refaire.'],
    '/voix/son': ['Voix et son', 'La banque de bruitages et de musiques (dossier sounds). Le cœur marque un favori : Claude le préfère quand il va avec la scène.'],
    '/skills': ['Skills', 'Les fiches de méthode que Claude lit avant de travailler. L\'ancienne version est gardée dans _corbeille/skills à chaque enregistrement.'],
    '/chaines': ['Chaînes', 'Tes comptes : abonnés, vues et progression vers la monétisation. Les chiffres se relèvent tout seuls une fois par jour (0 token).'],
    '/auto': ['Mode automatique', 'Plusieurs vidéos d\'un coup : tu prépares un lot, le PC les fabrique l\'une après l\'autre, même la nuit (0 token).'],
    '/assemblage': ['Assemblage', 'Colle des vidéos bout à bout (intro, vidéo, clip, outro) en un seul fichier, sur ton PC (0 token).'],
  };
  if (main && !main.querySelector('.pagehead') && PAGES[PAGE] && window.UI) {
    const [title, help] = PAGES[PAGE];
    const ph = document.createElement('div');
    ph.innerHTML = UI.pageHead({ title, help, actions: moved.length ? ' ' : '' });
    const head = ph.firstElementChild; main.prepend(head);
    const acts = head.querySelector('.ph-a'); if (acts) { acts.textContent = ''; moved.forEach((m) => acts.appendChild(m)); }
  } else if (main && moved.length) {
    const acts = main.querySelector('.pagehead .ph-a'); if (acts) moved.forEach((m) => acts.appendChild(m));
  }

  // ----- espace Voix et son : mêmes onglets en haut des quatre pages -----
  if (PAGE.startsWith('/voix') && main && !main.querySelector('.subtabs')) {
    const t = document.createElement('nav'); t.className = 'subtabs';
    t.innerHTML = [['/voix', 'Voix'], ['/voix/creer', 'Créer un vocal'], ['/voix/jeu', 'Jeu des voix'], ['/voix/son', 'Son']].map(([h, l]) => `<a href="${h}"${h === PAGE ? ' class="on"' : ''}>${l}</a>`).join('');
    const ph = main.querySelector('.pagehead'); ph ? ph.after(t) : main.prepend(t);
  }

  // ----- paragraphes d'aide permanents → bulles « ? » à côté du titre de leur bloc -----
  function anchorOf(p) {
    for (let s = p.previousElementSibling; s; s = s.previousElementSibling) {
      if (/^(H[1-4]|B|STRONG|SUMMARY)$/.test(s.tagName)) return s;
      const h = s.matches('.row, .ch, .dph, div') && s.querySelector(':scope > h2, :scope > h3, :scope > .ph-h h1');
      if (h) return h;
    }
    const box = p.parentElement?.closest('section, .panel, details, .card, .modalIn, .fpane');
    return box ? box.querySelector('h2, h3, summary') || box.querySelector(':scope > b, :scope > strong') : null;
  }
  if (window.UI) {
    document.querySelectorAll('main p.hint:not([id]), .modal p.hint:not([id]), .ed p.hint:not([id])').forEach((p) => {
      const html = p.innerHTML.trim(); if (!html || p.closest('[data-keep-hint]')) return;
      const a = anchorOf(p);
      if (a) {
        let b = a.querySelector(':scope > .aide.conv');
        if (b) b.dataset.aideHtml += '<br><br>' + html;
        else { a.insertAdjacentHTML('beforeend', ' ' + UI.aide(p.textContent.trim()).replace('class="aide"', 'class="aide conv"')); b = a.querySelector(':scope > .aide.conv'); b.dataset.aideHtml = html; }
        p.remove();
      } else {
        const s = document.createElement('span'); s.className = 'hint-q';
        s.innerHTML = UI.aide(p.textContent.trim()); s.firstElementChild.dataset.aideHtml = html; p.replaceWith(s);
      }
    });
  }

  // « ? » écrits directement dans le HTML (sans icône) : on pose l'icône
  if (window.UI) document.querySelectorAll('button.aide:empty').forEach((b) => { b.type = 'button'; b.innerHTML = UI.icon('help', 14); b.setAttribute('aria-label', 'Aide : ' + (b.dataset.aide || '')); });

  // ----- visite guidée -----
  const ORDER = ['/', '/mascotte', '/clipping', '/publier', '/chaines', '/voix', '/styles'];
  const NAMES = { '/': 'Tableau de bord', '/mascotte': 'Vidéos', '/styles': 'Styles', '/voix': 'Voix et son', '/auto': 'Mode automatique', '/assemblage': 'Assemblage', '/clipping': 'Clipping', '/chaines': 'Chaînes', '/publier': 'Publier', '/voix/son': 'Son', '/skills': 'Skills' };
  const STEPS = {
    '/': [
      [null, 'Le tableau de bord', 'Ce qui se passe dans le studio : vidéos fabriquées, publications, consommation de Claude et vues des chaînes.'],
      ['.side', 'Le menu', 'Toutes les pages, toujours au même endroit. Sur téléphone, il s\'ouvre avec le bouton en haut à gauche.'],
      ['#dStats', 'Chiffres clés', 'Chaque carte compare la période choisie à la période d\'avant (flèche verte ou rouge).'],
      ['#dCurve', 'Évolution', 'Survole la courbe pour lire un jour ; clique pour voir le détail de ce jour. Les boutons changent la mesure affichée.'],
      ['#dTodo', 'À faire', 'Ce qui attend une action de ta part : publications à valider, demandes pour Claude, disque.'],
    ],
    '/mascotte': [
      [null, 'Une vidéo animée = un script', 'Deux façons : « Texte libre » ou « Script balisé ». Le plus simple : décrire ta vidéo à Claude Code, il écrit le script et lance tout.'],
      ['#tabFree', 'Texte libre', 'Tu écris ton texte en anglais. Le studio le découpe et choisit les images. Rapide, 0 token.'],
      ['#tabTagged', 'Script balisé', 'Le plan de tournage : chaque bloc entre crochets [ ] est un plan, la ligne en dessous est ce qui est dit.'],
      ['#btnPreview', 'Créer l\'aperçu', 'Fabrique la voix et joue l\'animation à droite. Aucun fichier vidéo n\'est encore créé.'],
      ['#btnFinal', 'Rendu final', 'Crée le fichier à publier (1080p). « Brouillon » fait une version légère pour vérifier.'],
      ['#lib', 'Bibliothèque', 'Toutes tes vidéos. Clique une vignette pour ouvrir sa fiche : qui a fait quoi, la conso, le script et les voix.'],
    ],
    '/styles': [
      [null, 'La galerie des styles', 'Tous les styles visuels possibles, pour choisir avant de faire une vidéo.'],
      ['#grid', 'Les cartes', '« Dans le studio » : ton PC le fabrique tout seul. « À la demande » : Claude écrit le film (tokens).'],
    ],
    '/voix': [
      [null, 'Les voix', 'Toutes les voix : sur ton PC (hors ligne) et en ligne (gratuites). Choisis-en une par personnage.'],
      ['.subtabs', 'Quatre onglets', 'Voix, Créer un vocal, Jeu des voix et Son : le même espace.'],
    ],
    '/auto': [
      [null, 'Le mode automatique', 'Tu prépares plusieurs vidéos d\'un coup, tu lances, et le PC les fabrique l\'une après l\'autre. 0 token.'],
      ['#addBox', '1. Préparer', 'Colle un ou plusieurs textes (une ligne --- entre deux vidéos) et ajoute-les à un lot.'],
      ['#lots', '2. Lancer et suivre', 'Chaque lot montre ses vidéos, l\'avancement et le résultat du contrôle.'],
    ],
    '/assemblage': [
      [null, 'L\'assemblage', 'Coller des vidéos bout à bout : intro, vidéo, clip, outro. Le résultat est un seul fichier.'],
      ['#avail', '1. Choisir', 'Toutes tes vidéos rendues. « Ajouter » la met dans la séquence.'],
      ['#seq', '2. Ordonner', 'Les flèches montent ou descendent une vidéo, la croix l\'enlève.'],
      ['#go', '3. Assembler', 'Le PC colle le tout en quelques secondes. Le fichier va dans le dossier assemblages.'],
    ],
    '/clipping': [
      [null, 'Le clipping en 4 étapes', 'Télécharger, transcrire, choisir les moments, monter. Seul le choix des moments peut utiliser Claude.'],
      ['#btnNew', 'Nouvelle vidéo', 'Colle un lien YouTube (ou le chemin d\'un fichier), choisis le nombre de clips, puis « Préparer ».'],
      ['#clips', 'Tes clips', 'Une vignette par clip. Clique-la pour l\'éditeur : lecteur à gauche, réglages à droite, piste de temps en bas.'],
    ],
    '/voix/son': [
      [null, 'La banque de sons', 'Les bruitages et musiques du dossier sounds. Rien n\'est chargé avant que tu cliques sur lecture.'],
      ['.toolbar', 'Chercher et filtrer', 'Par nom, par catégorie, ou seulement tes favoris.'],
    ],
    '/skills': [
      [null, 'Les skills', 'Les fiches de méthode que Claude lit avant de travailler.'],
      ['#list', 'Choisir', 'Clique un skill pour le lire et le modifier (Ctrl+S enregistre).'],
    ],
    '/chaines': [
      [null, 'Tes comptes', 'Le suivi de tes chaînes : abonnés, vues, et ce qu\'il reste avant la monétisation.'],
      ['#btnAdd', 'Ajouter un compte', 'Nom, plateforme et adresse. Les chiffres se relèvent ensuite tout seuls.'],
      ['#cards', 'Progression', 'Chaque compte montre où il en est des seuils de monétisation.'],
    ],
    '/publier': [
      [null, 'Publier', 'La file des vidéos à sortir. Rien ne part sans ta validation.'],
      ['#pStepper', 'Nouvelle publication', 'Cinq étapes, une décision par étape : la vidéo, les comptes, le texte, la date, puis la vérification.'],
      ['#pTabs', 'La file', 'À valider, prévues, publiées. Un clic sur une ligne l\'ouvre ; le bouton jaune est l\'action suivante.'],
    ],
  };
  let i = 0, hole = null, pop = null;
  const visible = (el) => el && el.offsetParent !== null && !el.hidden;
  function close() { hole?.remove(); pop?.remove(); hole = pop = null; }
  function show() {
    const steps = STEPS[PAGE] || [[null, NAMES[PAGE] || 'Cette page', 'Les « ? » à côté des titres expliquent chaque partie.']];
    const [sel, title, text] = steps[i];
    const el = sel ? document.querySelector(sel) : null, ok = visible(el);
    if (!hole) { hole = document.createElement('div'); hole.id = 'tourHole'; pop = document.createElement('div'); pop.id = 'tourPop'; document.body.append(hole, pop); }
    const next = ORDER[ORDER.indexOf(PAGE) + 1], last = i === steps.length - 1;
    pop.innerHTML = `<h4></h4><p></p><div class="r"><span>${i + 1} / ${steps.length}</span><button data-a="close" class="ghost">Fermer</button><button data-a="prev" ${i ? '' : 'disabled'}>Précédent</button><button data-a="next" class="main">${last ? (next ? esc(NAMES[next]) + ' →' : 'Terminer') : 'Suivant'}</button></div>`;
    pop.querySelector('h4').textContent = title;
    pop.querySelector('p').textContent = text + (sel && !ok ? ' (Cette partie apparaît plus tard.)' : '');
    pop.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'close') return close();
      if (a === 'prev') { i--; return show(); }
      if (last) { close(); if (next) location.href = next + '?tour=1'; return; }
      i++; show();
    };
    if (ok) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => {
      if (!pop) return;
      if (!ok) { hole.style.cssText = 'left:50%;top:50%;width:0;height:0;border:0'; pop.style.left = Math.max(12, innerWidth / 2 - 190) + 'px'; pop.style.top = Math.max(12, innerHeight / 2 - 90) + 'px'; return; }
      const r = el.getBoundingClientRect(), pad = 6;
      const top = Math.max(4, r.top - pad), h = Math.min(innerHeight - top - 4, r.height + pad * 2);
      hole.style.cssText = `left:${Math.max(4, r.left - pad)}px;top:${top}px;width:${Math.min(innerWidth - 8, r.width + pad * 2)}px;height:${h}px`;
      const ph = pop.offsetHeight, below = top + h + 12;
      pop.style.top = (below + ph < innerHeight ? below : Math.max(8, top - ph - 12 > 0 ? top - ph - 12 : innerHeight - ph - 12)) + 'px';
      pop.style.left = Math.min(innerWidth - pop.offsetWidth - 12, Math.max(12, r.left)) + 'px';
    }, ok ? 380 : 0);
  }
  document.getElementById('bTour').onclick = () => { document.body.classList.remove('nav-open'); i = 0; show(); };
  if (new URLSearchParams(location.search).has('tour')) setTimeout(() => { i = 0; show(); }, 700);
})();

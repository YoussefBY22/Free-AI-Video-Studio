// Tutoriel guide (bulles a cote des boutons) + bouton "Explications" qui montre ou cache les textes d'aide.
(() => {
  const PAGE = location.pathname.replace(/\/$/, '') || '/';
  const ORDER = ['/', '/mascotte', '/styles', '/voix', '/auto', '/assemblage', '/clipping', '/chaines', '/publier'];
  const NAMES = { '/': 'Accueil', '/mascotte': 'Vidéos animées', '/styles': 'Styles', '/voix': 'Voix', '/auto': 'Mode automatique', '/assemblage': 'Assemblage', '/clipping': 'Clipping', '/chaines': 'Chaînes', '/publier': 'Publier', '/modifier': 'Modifier' };
  const STEPS = {
    '/': [
      [null, 'Bienvenue dans le studio', 'Il fait trois choses : des vidéos animées, du clipping, et de l\'assemblage. Tout tourne sur ton PC. Claude ne sert que pour réfléchir (écrire un script, choisir des moments).'],
      ['#kpis', 'Tes chiffres', 'Combien de vidéos et de clips existent, et la place qu\'ils prennent.'],
      ['.home a[href="/mascotte"]', 'Vidéos animées', 'Tu donnes un script, le PC fabrique la vidéo (blocs 3D, stickman ou motion design). 0 token.'],
      ['.home a[href="/clipping"]', 'Clipping', 'Tu donnes une longue vidéo, tu obtiens des clips verticaux sous-titrés.'],
      ['#quick', 'Accès rapide', 'Voix, Chaînes et Publier en un clic, avec le chiffre utile de chacune.'],
      ['#disk', 'Espace disque', 'La place prise par le studio. Les boutons ouvrent les dossiers dans l\'Explorateur Windows.'],
      ['#tips', 'Recommandations', 'Ce que tu peux nettoyer ou surveiller.'],
      ['#usage', 'Consommation Claude', 'Seul le travail confié à Claude apparaît ici. Passe la souris sur un nombre de tokens pour voir le détail.'],
    ],
    '/mascotte': [
      [null, 'Une vidéo animée = un script', 'Il y a deux façons d\'obtenir ce script : « Texte libre » ou « Script balisé ». Tu n\'utilises qu\'une des deux. Le plus simple reste de décrire ta vidéo à Claude Code : il écrit le script et lance tout.'],
      ['#tabFree', 'Texte libre', 'Tu écris ton texte normalement, en anglais. Le studio le découpe et choisit les images avec des règles simples. Rapide, 0 token, résultat moyen.'],
      ['#tabTagged', 'Script balisé', 'Le vrai plan de tournage. Chaque bloc entre crochets [ ] est un plan (quelle image), la ligne en dessous est ce qui est dit. C\'est ce que Claude écrit pour toi.'],
      ['#btnPreview', 'Créer / aperçu', 'Fabrique la voix et joue l\'animation à droite. Aucun fichier vidéo n\'est encore créé.'],
      ['#btnDraft', 'Brouillon', 'Crée un fichier vidéo léger (540p) pour vérifier vite.'],
      ['#btnFinal', 'Final', 'Crée le fichier à publier (1080p).'],
      ['#power', 'Puissance du rendu', 'Équilibré : rapide et ton PC reste utilisable. Maximum : plus rapide, PC lent. Économe : lent, PC libre.'],
      ['#stage', 'Aperçu', 'L\'animation avec la voix. Clique dessus pour lire ou mettre en pause. Elle te suit en petit quand tu descends.'],
      ['#pipeBox', 'Qui fait quoi', 'Pour la vidéo ouverte : qui a fait chaque étape, en combien de temps, et combien de tokens.'],
      ['#editorBox', 'Éditeur', 'Les pistes : Plans (images), Voix, Sous-titres, Textes libres, Sons. Clique un plan pour le supprimer ou en insérer un, une voix pour la remplacer, un mot pour le corriger. Ajoute un son, un texte, coupe un passage, puis « Enregistrer les retouches » et re-rends.'],
      ['#projSel', 'Mes vidéos', 'Rouvre une vidéo déjà créée. Elle s\'affiche seule avec son script.'],
      ['#lib', 'Bibliothèque', 'Toutes tes vidéos, filtrables par style. « Dossier » ouvre le fichier dans Windows.'],
    ],
    '/styles': [
      [null, 'La galerie des styles', 'Tous les styles visuels possibles, pour choisir avant de faire une vidéo : cartoon, documentaire, histoire, manga…'],
      ['#cats', 'Catégories', 'Tes priorités en premier. Clique une catégorie pour voir seulement celle-ci.'],
      ['#need', 'Ce que ça demande', 'Filtre : déjà dans le studio (0 token), faisable en code, ou qui demande des images générées.'],
      ['#grid', 'Les cartes', 'Vert : ton PC le fabrique tout seul. Rose : Claude écrit le film à la demande (tokens).'],
    ],
    '/voix': [
      [null, 'Les voix', 'Toutes les voix disponibles : en ligne (edge, gratuites) et sur ton PC (Kokoro, hors ligne). Choisis-en une pour chaque personnage.'],
      ['#vfilters', 'Filtres', 'Langue, homme ou femme, moteur, ou une recherche libre.'],
      ['#vgrid', 'Les cartes', '« Écouter » joue une phrase en exemple. « Copier » met le nom à écrire dans ton script : # voice: NARRATOR=nom.'],
    ],
    '/auto': [
      [null, 'Le mode automatique', 'Tu prépares plusieurs vidéos d\'un coup, tu lances, et le PC les fabrique l\'une après l\'autre pendant que tu dors. 0 token.'],
      ['#addBox', '1. Préparer', 'Colle un ou plusieurs textes (une ligne --- entre deux vidéos) et ajoute-les à un lot. Claude peut aussi écrire les scripts pour toi : ils apparaissent ici.'],
      ['#power', 'Puissance', 'Équilibré laisse ton PC utilisable pendant le lot.'],
      ['#lots', '2. Lancer et suivre', 'Chaque lot montre ses vidéos, l\'avancement en direct et le résultat du contrôle : OK, à vérifier ou échec. « Lancer » démarre tout sans terminal.'],
    ],
    '/assemblage': [
      [null, 'À quoi sert l\'assemblage', 'À coller des vidéos bout à bout : par exemple une intro, puis une vidéo animée, puis un clip, puis une outro. Le résultat est un seul fichier.'],
      ['#avail', '1. Choisir', 'Toutes tes vidéos rendues. « Voir » pour vérifier, « + Ajouter » pour la mettre dans la séquence.'],
      ['#seq', '2. Ordonner', 'L\'ordre de collage. Les flèches montent ou descendent une vidéo, la croix l\'enlève.'],
      ['#go', '3. Assembler', 'Le PC colle le tout (quelques secondes, 0 token). Le fichier va dans le dossier assemblages.'],
    ],
    '/clipping': [
      [null, 'Le clipping en 4 étapes', 'Télécharger, transcrire, choisir les moments, monter. Seul le choix des moments peut utiliser Claude.'],
      ['#btnNew', '1. Nouvelle vidéo', 'Colle un lien YouTube (ou le chemin d\'un fichier), choisis le nombre de clips, clique « Préparer ». Le PC télécharge et transcrit tout seul.'],
      ['#pipeBox', 'Qui fait quoi', 'L\'avancement en direct, avec l\'auteur de chaque étape.'],
      ['#chooseBox', '3. Choisir les moments', 'Deux possibilités. Avec Claude : ouvre Claude Code dans le dossier Video Making et écris la commande affichée (clip suivi du nom). Ou à la main, en cliquant les phrases du transcript.'],
      ['#clips', 'Tes clips', 'Une vignette par clip. Clique-la (ou « Modifier ») : l’éditeur s’ouvre en une seule vue. Le lecteur à gauche (lecture, barre, volume, « Agrandir »), les réglages à droite en onglets (Couper, Sous-titres, Accroche…), la piste de temps en bas.'],
      ['#srcVideo', 'Vidéo d\'origine', '« Voir dans la source » sur une carte te place ici, au début du passage.'],
    ],
    '/modifier': [
      [null, 'Modifier une vidéo', 'Tout se fait sur ton PC, 0 token. Le haut montre l\'aperçu, en dessous les pistes.'],
      ['#stageBox', 'Barre de lecture', 'Sous l\'aperçu : lecture, pause et curseur. Clique aussi dans les pistes pour te placer ; les boutons « ici » reprennent cette position.'],
      ['#rangeBox', 'Modifier une plage', 'Choisis un début et une fin, écris le nouveau texte, puis « Remplacer la plage ».'],
      ['.rgSeg', 'Les trois modes', 'Texte libre : le studio met en scène seul. Balises : tu écris le plan. Demander à Claude : une demande est préparée (tokens).'],
      ['#musicBox', 'Musique de fond', 'Choisis un morceau, écoute-le, règle le volume puis « Appliquer la musique ».'],
      ['#coverBox', 'Couverture', 'Une image d\'accroche de 0,15 s au début, à choisir comme miniature sur Instagram, TikTok ou YouTube.'],
      ['#pubBox', 'Paquet de publication', 'Titre, description et mots-clés prêts à copier. Visible quand la vidéo a été rendue.'],
      ['#btnExport', 'Exporter pour montage', 'Copie vidéo, voix et sous-titres dans un dossier pour OpenShot, CapCut ou DaVinci.'],
    ],
    '/chaines': [
      [null, 'Tes comptes', 'Le suivi de tes chaînes et pages : abonnés, vues, et ce qu\'il reste avant la monétisation.'],
      ['#btnAdd', 'Ajouter un compte', 'Nom, plateforme et adresse du compte. Les chiffres se relèvent ensuite tout seuls.'],
      ['#cards', 'Barres de monétisation', 'Chaque compte montre sa progression vers les seuils de monétisation.'],
      ['#brief', 'Point du jour', 'Un résumé du jour. « Écouter » le lit à voix haute, en français ou en anglais.'],
    ],
    '/publier': [
      [null, 'Publier', 'La file des vidéos à sortir. Rien ne part sans ta validation.'],
      ['#aAdd', 'Ajouter à la file', 'Choisis la vidéo, les comptes, le titre et la date, puis ajoute. L\'élément reste en brouillon.'],
      ['#list', 'Valider', 'Clique « Valider » sur un élément quand tu l\'as relu : c\'est la seule façon qu\'il parte.'],
      ['#cal', 'Calendrier', 'Ce qui est prévu cette semaine. Un élément en jaune dépasse le plafond ou l\'espacement.'],
      ['#gBox', 'Mode manuel ou envoi', 'Le mode manuel marche tout de suite : tu copies le paquet et publies toi-même. L\'envoi YouTube demande de connecter Google.'],
    ],
  };

  const css = document.createElement('style');
  css.textContent = `
    body:not(.help) p.hint { display: none; }
    #tourHole { position: fixed; z-index: 90; border: 3px solid #ffd83d; border-radius: 10px; box-shadow: 0 0 0 9999px rgba(4,5,14,.72); pointer-events: none; transition: all .2s; }
    #tourPop { position: fixed; z-index: 91; width: min(380px, calc(100vw - 24px)); background: #1c1f3d; border: 1px solid #ffd83d; border-radius: 12px; padding: 14px; color: #eceefb; box-shadow: 0 12px 40px rgba(0,0,0,.6); }
    #tourPop h4 { margin: 0 0 6px; font-size: 15px; } #tourPop p { margin: 0 0 12px; font-size: 14px; line-height: 1.5; }
    #tourPop .r { display: flex; gap: 6px; align-items: center; } #tourPop .r span { flex: 1; color: #9aa0c6; font-size: 12px; }
    .float { position: fixed !important; right: 14px; bottom: 14px; width: 170px !important; z-index: 40; box-shadow: 0 10px 30px rgba(0,0,0,.6); }
  `;
  document.head.appendChild(css);

  const header = document.querySelector('header');
  const btn = (txt, title) => { const b = document.createElement('button'); b.textContent = txt; b.title = title; header.appendChild(b); return b; };
  const bTour = btn('Tutoriel', 'Visite guidée de cette page');
  const bHelp = btn('', 'Montrer ou cacher les textes d\'explication');
  const setHelp = (on) => { document.body.classList.toggle('help', on); localStorage.setItem('studio-help', on ? '1' : '0'); bHelp.textContent = on ? 'Explications : oui' : 'Explications : non'; };
  setHelp(localStorage.getItem('studio-help') === '1');
  bHelp.onclick = () => setHelp(!document.body.classList.contains('help'));

  let i = 0, hole = null, pop = null;
  const visible = (el) => el && el.offsetParent !== null && !el.hidden;
  function close() { hole?.remove(); pop?.remove(); hole = pop = null; }
  function show() {
    const steps = STEPS[PAGE] || [];
    const [sel, title, text] = steps[i];
    const el = sel ? document.querySelector(sel) : null, ok = visible(el);
    if (!hole) { hole = document.createElement('div'); hole.id = 'tourHole'; pop = document.createElement('div'); pop.id = 'tourPop'; document.body.append(hole, pop); }
    const next = PAGE === '/modifier' ? '/styles' : ORDER[ORDER.indexOf(PAGE) + 1], last = i === steps.length - 1;
    pop.innerHTML = `<h4></h4><p></p><div class="r"><span>${i + 1} / ${steps.length} · ${NAMES[PAGE]}</span><button data-a="prev" ${i ? '' : 'disabled'}>Précédent</button><button data-a="next" class="main">${last ? (next ? 'Page suivante : ' + NAMES[next] : 'Terminer') : 'Suivant'}</button><button data-a="close">Fermer</button></div>`;
    pop.querySelector('h4').textContent = title;
    pop.querySelector('p').textContent = text + (sel && !ok ? ' (Cette partie apparaît quand une vidéo est ouverte.)' : '');
    pop.onclick = (e) => {
      const a = e.target.dataset.a; if (!a) return;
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
      const ph = pop.offsetHeight, below = top + h + 10;
      pop.style.top = (below + ph < innerHeight ? below : Math.max(8, top - ph - 10 > 0 ? top - ph - 10 : innerHeight - ph - 10)) + 'px';
      pop.style.left = Math.min(innerWidth - pop.offsetWidth - 10, Math.max(10, r.left)) + 'px';
    }, ok ? 380 : 0);
  }
  bTour.onclick = () => { i = 0; show(); };
  if (new URLSearchParams(location.search).has('tour')) setTimeout(() => { i = 0; show(); }, 700);
})();

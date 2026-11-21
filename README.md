<div align="center">

# 🎬 Local AI Video Generator

**Un studio local qui transforme un script en short vertical animé, avec voix et sous-titres — sans API payante, sur ton PC.**

![Node](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-007808?style=for-the-badge&logo=ffmpeg&logoColor=white)
![Puppeteer](https://img.shields.io/badge/Puppeteer-40B5A4?style=for-the-badge&logo=puppeteer&logoColor=white)

<img src="docs/demo/demo.gif" alt="Aperçu d'une vidéo générée : un personnage 3D en blocs explique où part l'argent" width="260">

*Aperçu de 9 secondes. [Voir la vidéo complète (72 s)](docs/demo/demo.mp4)*

</div>

---

## Ce que ça fait

Tu écris (ou colles) un script en anglais. Le studio fabrique une vidéo verticale 1080×1920 : scène 3D animée, voix de synthèse, sous-titres mot par mot, bruitages, le tout rendu **image par image sur ta machine** avec Three.js, Chrome sans fenêtre et FFmpeg.

- **Six styles de vidéo** : blocs 3D, stickman, motion design, tableau blanc, cartoon années 30, histoire illustrée, plus diorama et jeu pixel.
- **Éditeur** : coupes, sons, sous-titres, insertion ou suppression de plans, voix ajoutée ou remplacée, ta propre voix (micro ou fichier).
- **Mode automatique** : un lot de scripts fabriqué d'un coup, avec contrôle de chaque vidéo (durée, son, image noire, texte hors cadre) et rapport.
- **Clipping** : une longue vidéo est transcrite puis découpée en clips verticaux sous-titrés, avec fond flou et bandeau d'accroche.
- **Rendu partiel** : seuls les plans modifiés sont refaits (46 s → 15 s pour un sous-titre changé).
- **Galerie de 99 styles visuels** de référence et plus de 360 voix (en ligne et locales).
- **Assemblage, chaînes, publication** : coller plusieurs vidéos, suivre ses comptes, valider avant de publier.

## La vidéo de démonstration

Une des vidéos générées par le studio, en style blocs 3D : un personnage explique d'où vient l'argent qui disparaît chaque mois.

| | | |
|---|---|---|
| <img src="docs/demo/frame_3.jpg" width="200"> | <img src="docs/demo/frame_14.jpg" width="200"> | <img src="docs/demo/frame_30.jpg" width="200"> |
| <img src="docs/demo/frame_45.jpg" width="200"> | <img src="docs/demo/frame_58.jpg" width="200"> | |

Le fichier complet est dans [`docs/demo/demo.mp4`](docs/demo/demo.mp4) (720×1280, 72 s).

## Captures de l'interface

**Accueil** — vidéos produites, espace disque, recommandations.

![Accueil](docs/captures/01-accueil.png)

**Éditeur de script** — format balisé (scène, plan, personnage, émotion, bruitage) ou texte libre mis en scène automatiquement.

![Éditeur](docs/captures/02-editeur-script.png)

**Mode automatique** — un lot de vidéos fabriquées d'un coup, avec contrôle qualité.

![Mode automatique](docs/captures/04-mode-automatique.png)

**Galerie de styles** — 99 styles de référence à reproduire.

![Styles](docs/captures/05-styles.png)

**Voix** — plus de 360 voix en ligne ou locales, favoris, écoute directe.

![Voix](docs/captures/07-voix.png)

## Comment ça marche

```
script texte ──► voix (edge-tts / Kokoro) ──► scène Three.js ──► rendu image par image (Chrome headless) ──► FFmpeg ──► short MP4
                                                                         ▲
                                              cache par plan : seuls les plans modifiés sont refaits
```

- La chaîne est **100 % locale** : voix, animation et rendu ne consomment aucun token ni aucune API.
- Un assistant de code peut rédiger les scripts si on le souhaite, mais ce n'est pas nécessaire : le texte libre est mis en scène automatiquement.
- Le **clipping** utilise `yt-dlp` pour récupérer la vidéo, `faster-whisper` pour la transcrire, puis un rendu `render.py` (coupes calées sur les mots, fond flou 9:16, sous-titres ASS).

## Lancer

```bash
cd mascot-studio
npm install
node server.js
```

Puis ouvrir http://localhost:8800.

Prérequis : Node.js, Python 3 avec `edge-tts` et `faster-whisper`, `ffmpeg` dans le PATH, et Chrome ou Edge.

Un script d'exemple se charge d'un clic dans l'interface (« Exemple blocs 3D », « Exemple stickman », etc.).

## Structure

| Dossier | Contenu |
|---|---|
| `mascot-studio/` | Serveur, interface, moteurs de scènes (blocs 3D, stickman, motion design, diorama…), rendu |
| `mascot-studio/public/` | Pages de l'interface et scènes Three.js |
| `mascot-studio/scripts/` | Scripts d'exemple par style |
| `clip-studio/` | Découpage d'une longue vidéo en clips verticaux |
| `sounds/` | Bruitages de base (crédits dans `sounds/CREDITS.json`) |

## Ce qui n'est pas dans le dépôt

Les vidéos produites, les caches, les voix et images personnelles, l'environnement de clonage de voix et la copie du dépôt de styles ne sont pas versionnés : voir `.gitignore`.

## Crédits

- Galerie de styles (`mascot-studio/public/styles.json`, `mascot-studio/public/styleposters/`) : [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) par Lemomo (LemoLab). Images sous licence CC BY 4.0, données sous licence MIT.
- Voix : edge-tts et Kokoro. Transcription : faster-whisper. Rendu : Three.js, Puppeteer, FFmpeg.

## Licence

© 2026 Youssef Ben Youssef. Tous droits réservés (voir [LICENSE](LICENSE)). Code publié pour consultation et évaluation. Les éléments listés dans les crédits gardent leur licence d'origine.

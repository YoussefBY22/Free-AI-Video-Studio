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

Tu écris (ou colles) un script en anglais. Le studio fabrique une vidéo verticale 1080×1920 : scène animée, voix de synthèse, sous-titres mot par mot, bruitages, le tout rendu **image par image sur ta machine** avec Three.js, Chrome sans fenêtre et FFmpeg.

- **Tableau de bord** : vidéos fabriquées, publications à valider, consommation et vues des chaînes, avec courbe d'évolution, répartitions et liste « à faire ».
- **Publication en 5 étapes** : la vidéo, les comptes, le titre et la description, la date (créneau libre proposé), puis la vérification. Rien ne part sans validation ; envoi YouTube automatique ou publication à la main pas à pas.
- **Dix styles de vidéo** : blocs 3D, stickman, motion design, tableau blanc, cartoon années 30, histoire illustrée, film muet, jeu pixel, diorama et cinéma 3D.
- **Éditeur** : coupes, sons, sous-titres, insertion ou suppression de plans, voix ajoutée ou remplacée, ta propre voix (micro ou fichier).
- **Voix** : voix locales et en ligne, jeu d'acteur (émotions par réplique), création de vocaux, banque de sons.
- **Mode automatique** : un lot de scripts fabriqué d'un coup, avec contrôle de chaque vidéo (durée, son, image noire, texte hors cadre) et rapport.
- **Clipping** : une longue vidéo est transcrite puis découpée en clips verticaux sous-titrés, avec fond flou et bandeau d'accroche.
- **Rendu partiel** : seuls les plans modifiés sont refaits (46 s → 15 s pour un sous-titre changé).
- **Chaînes, styles, assemblage** : suivi des comptes et de la monétisation, galerie de 99 styles de référence, vidéos collées bout à bout.

## L'interface

Une interface sobre, en français, pensée pour ne montrer que l'essentiel : menu latéral, un seul bouton principal par écran, l'aide dans des « ? » qui s'ouvrent au clic, thème sombre ou clair, et une mise en page qui tient sur téléphone.

**Tableau de bord** : chiffres clés comparés à la période précédente, courbe d'évolution, vidéos par chaîne et par style, ce qui attend une action.

![Tableau de bord](docs/captures/01-tableau-de-bord.png)

**Publier, en étapes** : une décision par écran, de la vidéo à la vérification.

| | |
|---|---|
| ![Choix des comptes](docs/captures/02-publier-comptes.png) | ![Titre et description](docs/captures/03-publier-texte.png) |

**Vidéos** : script balisé ou texte libre, exemples à charger, aperçu animé à droite.

![Vidéos](docs/captures/04-videos.png)

| Voix et son | Galerie de styles |
|---|---|
| ![Voix](docs/captures/05-voix.png) | ![Styles](docs/captures/06-styles.png) |

| Sur téléphone | Thème clair |
|---|---|
| <img src="docs/captures/07-telephone.png" width="300" alt="Tableau de bord sur téléphone"> | ![Thème clair](docs/captures/08-theme-clair.png) |

*Les noms de chaînes des captures sont des exemples.*

## La vidéo de démonstration

Une des vidéos générées par le studio, en style blocs 3D : un personnage explique d'où vient l'argent qui disparaît chaque mois.

| | | |
|---|---|---|
| <img src="docs/demo/frame_3.jpg" width="200"> | <img src="docs/demo/frame_14.jpg" width="200"> | <img src="docs/demo/frame_30.jpg" width="200"> |
| <img src="docs/demo/frame_45.jpg" width="200"> | <img src="docs/demo/frame_58.jpg" width="200"> | |

Le fichier complet est dans [`docs/demo/demo.mp4`](docs/demo/demo.mp4) (720×1280, 72 s).

## Comment ça marche

```
script texte ──► voix (locales ou edge-tts) ──► scène Three.js ──► rendu image par image (Chrome headless) ──► FFmpeg ──► short MP4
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

Un script d'exemple se charge d'un clic dans la page Vidéos (« Charger un exemple… »).

## Structure

| Dossier | Contenu |
|---|---|
| `mascot-studio/` | Serveur, interface, moteurs de scènes (blocs 3D, stickman, motion design, diorama…), rendu |
| `mascot-studio/public/` | Pages de l'interface (composants communs dans `ui.js`, `studio.css`, `tour.js`) et scènes Three.js |
| `mascot-studio/scripts/` | Scripts d'exemple par style |
| `clip-studio/` | Découpage d'une longue vidéo en clips verticaux |
| `sounds/` | Bruitages de base (crédits dans `sounds/CREDITS.json`) |

## Ce qui n'est pas dans le dépôt

Les vidéos produites, les caches, les voix et images personnelles, l'environnement de clonage de voix, la copie du dépôt de styles et les réglages des chaînes de l'auteur ne sont pas versionnés : voir `.gitignore`.

## Crédits

- Galerie de styles (`mascot-studio/public/styles.json`, `mascot-studio/public/styleposters/`) : [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) par Lemomo (LemoLab). Images sous licence CC BY 4.0, données sous licence MIT.
- Voix : edge-tts, Kokoro et Voicebox. Transcription : faster-whisper. Rendu : Three.js, Puppeteer, FFmpeg.

## Licence

© 2026 Youssef Ben Youssef. Tous droits réservés (voir [LICENSE](LICENSE)). Code publié pour consultation et évaluation. Les éléments listés dans les crédits gardent leur licence d'origine.

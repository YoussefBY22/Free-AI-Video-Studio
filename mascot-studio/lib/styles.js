// Registre unique des styles d'animation : id (valeur de "# style:"), nom affiche, moteur charge par stage.html, variantes, script d'exemple.
export const STYLES = [
  { id: 'blocks', name: 'Blocs 3D', engine: '/engine.js', variants: [], example: 'exemple_balise.txt' },
  { id: 'stick', name: 'Stickman', engine: '/stick.js', variants: ['paper', 'tv', 'dark', 'meme', 'pro'], example: 'exemple_stick.txt' },
  { id: 'motion', name: 'Motion design', engine: '/motion.js', variants: [], example: 'exemple_motion.txt' },
  { id: 'board', name: 'Tableau blanc', engine: '/board.js', variants: [], example: 'exemple_board.txt' },
  { id: 'toon', name: 'Cartoon années 30', engine: '/toon.js', variants: ['color'], example: 'exemple_toon.txt' },
  { id: 'story', name: 'Histoire illustrée', engine: '/story.js', variants: [], example: 'exemple_story.txt' },
  { id: 'silent', name: 'Film muet', engine: '/silent.js', variants: [], example: 'exemple_silent.txt' },
  { id: 'silent2', name: 'Film muet 2', engine: '/silent2.js', variants: [], example: 'exemple_silent2.txt' },
  { id: 'pixel', name: 'Jeu pixel', engine: '/pixel.js', variants: [], example: 'exemple_pixel.txt' },
  { id: 'diorama', name: 'Diorama', engine: '/diorama.js', variants: [], example: 'exemple_diorama.txt' },
  { id: 'cinema', name: 'Cinema 3D', engine: '/cinema.js', variants: [], example: 'exemple_cinema.txt' },
  { id: 'cine', name: 'Cine (plateau 3D, camera de cinema)', engine: '/cine.js', variants: [], example: 'exemple_cine.txt' },
];
export const engineFor = (style) => (STYLES.find((s) => s.id === style) || STYLES[0]).engine;

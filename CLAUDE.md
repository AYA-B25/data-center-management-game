# ServerOps 3D — notes pour Claude Code

Jeu 3D WebGL (projet étudiant) : le joueur gère un datacenter. Thème imposé : les serveurs.
Stack : React 18 + Vite 5, three.js 0.169 via @react-three/fiber 8 + drei 9, @react-three/postprocessing, zustand.

## Commandes
- `npm install` puis `npm run dev` (http://localhost:5173)
- `npm run build` pour vérifier qu'il n'y a pas d'erreur

## Architecture
- `src/game/engine.js` : TOUTE la logique (objet mutable `G`, `update(dt)`, actions du joueur, vagues, tutoriel `TUTORIAL`).
  Pas de setState à chaque frame : `sync()` pousse un snapshot dans le store toutes les 100 ms.
- `src/game/store.js` : store zustand lu par l'UI (`phase`, `snap`, `selectedId`, `banner`...).
- `src/game/sound.js` : sons synthétisés Web Audio (pas de fichiers audio).
- `src/scene/` : composants 3D. Ils lisent `G` dans `useFrame` (jamais via React state pour ce qui bouge).
  - `Effects.jsx` : paquets en InstancedMesh (clic via `e.instanceId`), particules, textes flottants.
  - `ServerRack.jsx` : racks + câbles animés. `Datacenter.jsx` : sol, portail, pare-feu, load balancer, emplacements vides.
  - `models.jsx` : chargement des .glb de `public/models/` + `normalize()` (mise à l'échelle, centrage, pose au sol).
    Si `public/models/rack.glb` existe (rack Sketchfab), il remplace automatiquement `rack-lowpoly.glb`.
  - `textures.js` : textures procédurales sur canvas (sol, aération, bandes de danger, murs, panneaux).
- `src/ui/` : HUD, menu, tutoriel, guide (+ onglet Crédits), game over (DOM par-dessus le canvas).

## Direction artistique
- Salle serveur réaliste mais vivante : pas de néon partout. Couleur d'équipe orange `#ff7a1a`,
  couleurs d'état (vert / orange / rouge), câbles aux couleurs réelles (bleu, jaune, vert…).
- Tout modèle importé doit être ajouté aux crédits : `CREDITS` dans `src/ui/Screens.jsx` ET `GUIDE_UTILISATEUR.md`.

## Conventions
- Textes du jeu en français.
- Couleurs > 1 + `toneMapped={false}` = objets qui brillent (bloom avec luminanceThreshold 1) : à réserver aux LEDs, lasers, étincelles.
- Pour ajouter une action joueur : fonction dans engine.js (vérifier `playable()`), appeler `sync()`, `emit('nom')` si le tutoriel en dépend.
- Le guide utilisateur existe en 2 endroits : `src/ui/Screens.jsx` (in-game) et `GUIDE_UTILISATEUR.md` — garder les deux à jour.

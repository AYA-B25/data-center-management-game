# ServerOps 3D — Guide utilisateur

## 1. Installation

Prérequis : [Node.js](https://nodejs.org) 18 ou plus récent.

```bash
npm install      # installe les dépendances
npm run dev      # lance le jeu sur http://localhost:5173
npm run build    # version de production dans le dossier dist/
```

Navigateurs conseillés : Chrome, Edge ou Firefox récents (WebGL 2 requis).

## 2. But du jeu

Tu es l'administrateur système d'un datacenter. Les **requêtes des utilisateurs** arrivent d'Internet,
traversent le **pare-feu**, puis le **load balancer** qui les envoie vers tes **serveurs**.

Garde ta **réputation** au-dessus de 0 le plus longtemps possible. Elle baisse quand :
- une requête arrive sur un serveur **surchargé** ou **hors service** ;
- un **virus** atteint un serveur ;
- un serveur **plante** (température à 100 °C).

Elle remonte doucement toute seule. Toutes les 25 s, une nouvelle **vague** arrive, plus difficile.

## 3. Commandes

| Action | Commande |
|---|---|
| Tourner la caméra | Clic gauche + glisser |
| Zoom | Molette |
| Sélectionner un serveur | Clic sur le rack, ou touches `1` à `8` |
| Détruire un virus / ramasser un bonus | Clic dessus |
| Acheter un serveur à un emplacement | Clic sur un emplacement vert « + » |
| Impulsion du pare-feu (détruit tous les virus) | `ESPACE` ou bouton Pare-feu en haut à droite (recharge : 12 s) |
| Refroidir le serveur sélectionné | `C` (recharge : 4 s) |
| Améliorer le serveur | `U` |
| Redémarrer un serveur HS | `R` ou clic sur le rack (4 fois) |
| Pause | `P` |
| Guide | `H` |
| Désélectionner | `Échap` |

## 4. Légende

| Élément | Signification |
|---|---|
| Capsule bleue | Requête utilisateur (+4 $ et des points si elle est servie) |
| Mine rouge à pics | Virus : clique dessus ! |
| Mine violette | Ransomware (vague 5 et plus), il faut 2 clics |
| Pièce dorée | Bonus : clique dessus pour +40 $ |
| LEDs vertes → orange → rouges | Charge du serveur |
| Barre du haut / du bas au-dessus d'un rack | Charge / température |
| Fumée + tremblement | Surchauffe, le serveur va bientôt planter |

## 5. Boutique

| Achat | Effet | Notion illustrée |
|---|---|---|
| Nouveau serveur | Un serveur de plus (prix croissant) | Scalabilité horizontale |
| ⬆ Améliorer | Le serveur traite plus vite (3 niveaux) | Scalabilité verticale |
| Load balancer intelligent | Envoie au serveur le moins chargé | Algorithmes de répartition |
| Climatisation | Refroidissement ×2 | Infrastructure physique |
| Cache CDN | 30 % des requêtes servies sans toucher les serveurs | Cache / CDN |
| Pare-feu automatique | Détruit un virus toutes les 2 s | Sécurité réseau |

## 6. Événements

- **Attaque DDoS** (toutes les 3 vagues) : énormément de virus, garde ton impulsion de pare-feu !
- **Black Friday** (toutes les 4 vagues) : le trafic dépasse d'environ 30 % la capacité de tes serveurs. Il faut ajouter un serveur, améliorer tes serveurs ou installer le load balancer intelligent. Beaucoup de pièces dorées.
- **Combo** : toutes les 25 requêtes servies sans perte, le multiplicateur de score augmente (jusqu'à ×3).

## 7. Grades

À la fin de la partie, ton score te donne un grade :

| Niveau | Grade | Score |
|---|---|---|
| 1 | Développeur junior | 0 – 1500 |
| 2 | Admin Sys | 1500 – 4000 |
| 3 | Ingénieur SRE | 4000 – 8000 |
| 4 | Architecte Cloud | plus de 8000 |

## 8. Objets 3D

- **Importés (glTF, Sketchfab et Poly Pizza) :** rack serveur 42U avec porte vitrée, climatiseurs, bureau, chaise, ordinateur, extincteurs, alarme incendie.
- **Construits en code avec three.js :** load balancer (switch 24 ports avec LEDs), portique pare-feu et rideau laser,
  baie d'arrivée Internet, câbles réseau colorés, chemin de câbles, gyrophares, dalles d'aération qui changent de couleur
  avec la chaleur, écran de supervision en direct, paquets, particules, salle et textures procédurales.
- **Animations sur les modèles importés :** le rack tombe et rebondit à l'achat, rougeoie quand il chauffe, s'assombrit
  en panne, et quand on sélectionne le rack sa porte vitrée s'ouvre puis un serveur sort comme un tiroir.

## 9. Crédits des modèles

| Modèle | Auteur | Licence |
|---|---|---|
| [Data Center Server Rack](https://sketchfab.com/3d-models/data-center-server-rack-01b49d9d1f694ba5b41e4b2b0e10d16e) | EntropyNine (Sketchfab) | CC-BY 4.0 |
| [Server rack](https://poly.pizza/m/6ijQclm8jxw) (version légère de secours) | Jeremy Eyring | CC-BY |
| [Air Conditioner](https://poly.pizza/m/zvwMPbf7tN) | J-Toastie | CC-BY |
| [Desk](https://poly.pizza/m/V86Go2rlnq) | Quaternius | CC0 |
| [Office Chair](https://poly.pizza/m/UfKvrZBK6C) | Quaternius | CC0 |
| [Desktop computer](https://poly.pizza/m/4Q4sEDTCk9X) | Poly by Google | CC-BY |
| [Fire Extinguisher](https://poly.pizza/m/71rR7PaeXNN) | Jarlan Perez | CC-BY |
| [Fire alarm](https://poly.pizza/m/8C_V3PSD5sw) | Poly by Google | CC-BY |

## 10. Astuces

1. Fais le **tutoriel** la première fois (bouton sur le menu).
2. Le load balancer intelligent est souvent le meilleur premier achat.
3. Un serveur à 80 °C ? Refroidis-le (touche `C`).
4. Garde l'impulsion du pare-feu pour les vagues DDoS.

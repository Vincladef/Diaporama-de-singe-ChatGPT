# Concepteur : bibliothèque de modèles
Le panneau Variantes contient désormais une bibliothèque de dispositions. Six dispositions inspirées des composants Slidev (image-left, image-right, two-cols, two-cols-header, center, cover) sont intégrées. Les sources sont identifiées dans les métadonnées. Ce sont des adaptations géométriques, pas les thèmes complets de Slidev. Licence du code Slidev : MIT, copyright (c) 2020-PRESENT Anthony Fu, https://github.com/slidevjs/slidev/blob/main/LICENSE.

## Import
- Télécharger un PPTX ou POTX depuis un site autorisé, ouvrir Modèles dans Variantes, importer puis sélectionner les dispositions à conserver.
- Les masques, dispositions et zones des diapositives exemples sont analysés sans copier les textes, images, polices ni animations.
- Les fichiers JSON au format `packSchema` sont aussi acceptés. Une URL publique raw.githubusercontent.com vers un PPTX, POTX ou JSON peut être importée directement côté navigateur, sans authentification ni exécution de code externe.
- Les packs sont persistés dans Neon ; la migration additive est `sql/slide_layout_packs.sql`. Limite : 50 packs, 100 dispositions par pack. La sélection d'un pack utilise toutes ses dispositions ; le mode toutes compositions considère jusqu'à 400 dispositions externes.
- L'agencement préserve le thème, les objets, les animations, les notes et les images de la diapositive active. Le moteur rejette les zones incompatibles, les chevauchements et les estimations de texte trop dense. Le score de lisibilité est heuristique ; pas de garantie de rendu pixel-perfect.
- Limites : les thèmes graphiques PowerPoint/Slidev/Marp complets, les décorations, le HTML/CSS arbitraire et les animations externes ne sont pas importés comme modèles. Aucun code de dépôt distant n'est exécuté. Les droits d'utilisation et la licence doivent être indiqués par l'utilisateur.

## Ressources
- https://www.slidescarnival.com/
- https://sli.dev/resources/theme-gallery
- https://github.com/marp-team/marp-core/tree/main/themes

Les liens de ressources n'impliquent pas une importation de leur catalogue, ni une autorisation de redistribution.
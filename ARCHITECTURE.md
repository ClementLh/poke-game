# 🎓 Guide Technique Exhaustif : Architecture et Implémentation de PokéGuess
**Version : 2.0 - Deep Dive Technique**

Ce document détaille précisément les choix techniques, la syntaxe et la logique interne de l'application. Il est conçu pour permettre à un développeur de comprendre non seulement *ce* qui a été fait, mais *comment* et *pourquoi* cela fonctionne.

---

## 1. Maîtrise des Signaux Angular (State Management)

L'application utilise les **Signals**, la nouvelle méthode de réactivité d'Angular, pour remplacer la détection de changement classique (Zone.js).

### A. Syntaxe et Types de Signaux
Nous utilisons trois types de primitives réactives :

1.  **`signal(initialValue)` (Writable Signal)** : 
    *   **Définition** : Une valeur que l'on peut lire et modifier.
    *   **Utilisation** : `readonly mode = signal('classic')`.
    *   **Modification** : 
        *   `.set(newValue)` : Remplace la valeur.
        *   `.update(fn)` : Calcule la nouvelle valeur basée sur l'ancienne (ex: `shadowReveal.update(r => r + 18)`).
    *   **Lecture** : On appelle le signal comme une fonction : `mode()`.

2.  **`computed(() => ...)` (Read-only Signal)** :
    *   **Définition** : Un signal dont la valeur est dérivée d'autres signaux.
    *   **Propriété clé** : La **mémoïsation**. Le calcul n'est exécuté que si l'un des signaux internes change.
    *   **Exemple** : `target = computed(() => this.gameService.target())`. Si le mode change, `target` est recalculé. Si on change juste la couleur du fond, `target` n'est pas recalculé.

3.  **`effect(() => ...)`** (Utilisé indirectement via le template) :
    *   Un effet s'exécute dès qu'un signal qu'il contient est modifié. Dans notre cas, c'est le template HTML qui agit comme un grand effet.

### B. Exploitation dans le HTML (Le Template)
L'intégration des signaux dans le HTML change la manière dont Angular met à jour le DOM :

*   **Appel de fonction** : Dans le HTML, on écrit `{{ localeService.locale() }}`. L'ajout des parenthèses `()` est crucial : c'est ainsi qu'Angular s'abonne au signal.
*   **Liaisons de propriétés (Property Binding)** : 
    *   `[class.active]="mode() === item.id"` : Le bouton devient actif instantanément dès que le signal `mode` change.
    *   `[style.filter]="'brightness(' + (shadowReveal() / 100) + ')'"` : Permet une animation fluide de la luminosité basée sur un signal numérique.
*   **Control Flow (`@if`, `@for`)** :
    *   `@if (loading()) { ... }` : Le bloc disparaît dès que `loading.set(false)` est appelé.
    *   `@for (suggestion of suggestions(); track suggestion.id)` : La liste se reconstruit chirurgicalement dès que le signal `suggestions` est mis à jour.

---

## 2. Analyse Logique des Fonctionnalités

### A. Le Système d'Auto-complétion (Flux de données)
C'est l'une des parties les plus réactives de l'application. Voici le cheminement technique :

1.  **Saisie Utilisateur** : L'utilisateur tape dans l'input $\rightarrow$ `[(ngModel)]="queryValue"`.
2.  **Setter Intercepteur** : `queryValue` n'est pas une variable simple, c'est un `setter` dans `app.ts` qui appelle `this.query.set(value)`.
3.  **Réaction du Signal `computed`** : Le signal `suggestions` dépend de `query()`. Dès que `query` change, `suggestions` se déclenche :
    *   Il appelle `normalizeSearch()` (via `LocaleService`) pour ignorer les accents et la casse (ex: "Évoli" $\rightarrow$ "evoli").
    *   Il filtre la liste `allPokemon()` complète.
    *   Il limite le résultat aux 8 premiers pour éviter de surcharger le DOM.
4.  **Mise à jour UI** : Le template détecte le changement de `suggestions()` $\rightarrow$ `@if (hasSuggestions())` devient vrai $\rightarrow$ la liste s'affiche.
5.  **Sélection** : `selectSuggestion(pokemon)` $\rightarrow$ `query.set(nameOf(pokemon))` $\rightarrow$ le cycle recommence et la liste disparaît car la recherche est maintenant exacte.

### B. Logique du Pokémon du Jour (Déterminisme)
Pour que tous les joueurs aient le même défi, nous utilisons un **système de seed**.

1.  **Clé Temporelle** : `getDailyKey()` génère une chaîne `YYYY-MM-DD`.
2.  **Hachage (Hashing)** : La fonction `seed(value)` transforme cette chaîne en un grand nombre entier via un algorithme de hachage (Imul).
3.  **Sélection Pseudo-Aléatoire** :
    *   On trie la liste des Pokémon par ID pour garantir le même ordre partout.
    *   On utilise `(seed + offset) % totalPokemon` pour piocher un index.
    *   On utilise un `Set` pour s'assurer que le Pokémon choisi pour le mode "Classic" n'est pas le même que pour le mode "Shadow".

### C. Gestion de la Localisation (Système de Clés)
Au lieu d'écrire du texte en dur, nous utilisons un dictionnaire.

*   **Structure** : `translations = { 'fr': { 'daily': 'Le Pokémon du jour' }, 'en': { 'daily': 'The Pokémon of the day' } }`.
*   **Méthode `text(key)`** : 
    *   Elle récupère le signal `locale()` (fr ou en).
    *   Elle retourne `translations[locale][key]`.
*   **Impact** : Le passage d'une langue à l'autre est instantané car tout le site est lié au signal `locale()`.

---

## 3. Détails de la Syntaxe Angular Moderne

### L'Injection de Dépendances (`inject`)
Nous avons abandonné le constructeur classique pour `inject()` :
`private readonly pokemonService = inject(PokemonService);`

**Avantages techniques :**
*   **Typage supérieur** : Meilleure inférence des types par TypeScript.
*   **Clarté** : On voit immédiatement les dépendances en haut de la classe.
*   **Flexibilité** : Permet d'utiliser l'injection dans des fonctions utilitaires en dehors des classes.

### Le Flux de Validation (Asynchronisme contrôlé)
Lorsqu'un utilisateur valide un Pokémon :
1.  `submitGuess()` est appelé.
2.  L'état `isRevealing` passe à `true` (bloque l'input, affiche un loader).
3.  Un `setTimeout` de 1100ms est lancé.
    *   **Pourquoi ?** Pour créer une tension psychologique et laisser le temps à l'utilisateur de voir le "Validation..." avant l'apparition du résultat.
4.  Après le délai, `isRevealing` repasse à `false` et la modale de victoire s'affiche si `isCorrect` est vrai.

---

## 4. Résumé du Cycle de Vie d'une Action
**Action : L'utilisateur choisit le mode "Zoom"**
1.  Clic sur le bouton $\rightarrow$ `selectMode('zoom')`.
2.  `gameService.setMode('zoom')` $\rightarrow$ `currentMode.set('zoom')`.
3.  **Réactions en chaîne** :
    *   `mode()` (computed) $\rightarrow$ se met à jour $\rightarrow$ le bouton "Zoom" devient bleu.
    *   `target()` (computed) $\rightarrow$ recalcule le Pokémon cible pour le mode Zoom.
    *   `currentTitle()` (computed) $\rightarrow$ demande au `LocaleService` le titre correspondant.
    *   Le HTML détecte `mode() === 'zoom'` $\rightarrow$ affiche l'image avec le filtre de zoom.
4.  **Résultat** : L'interface entière s'adapte en quelques millisecondes sans aucun appel manuel à une fonction de "refresh".
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { inject as vercelInject } from '@vercel/analytics';
import { FormsModule } from '@angular/forms';
import { PokemonService } from './services/pokemon.service';
import {
  GameMode,
  GuessResult,
  Locale,
  Pokemon,
  WeightDirection,
} from './models/pokemon.model';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit, OnDestroy {
  private readonly pokemonService = inject(PokemonService);

  protected readonly modes: { id: GameMode; label: string; icon: string }[] = [
    { id: 'classic', label: 'Classic', icon: '▦' },
    { id: 'shadow', label: 'Mystère', icon: '◒' },
    { id: 'evolution', label: 'Proximité', icon: '◉' },
    { id: 'zoom', label: 'Zoom', icon: '⌕' },
  ];

  protected readonly locale = signal<Locale>('fr');
  protected readonly mode = signal<GameMode>('classic');
  protected readonly query = signal('');

  get queryValue(): string {
    return this.query();
  }

  set queryValue(value: string) {
    this.query.set(value);
  }
  protected readonly allPokemon = signal<Pokemon[]>([]);
  protected readonly suggestions = computed(() => {
    const query = this.normalizeSearch(this.query());
    if (!query) {
      return [];
    }

    return this.allPokemon()
      .filter((pokemon) =>
        this.normalizeSearch(this.nameOf(pokemon)).includes(query),
      )
      .slice(0, 8);
  });
  protected readonly hasSuggestions = computed(
    () => this.suggestions().length > 0 && !this.isRevealing(),
  );
  protected readonly guessesPerMode = signal<Record<GameMode, GuessResult[]>>({
    classic: [],
    shadow: [],
    evolution: [],
    zoom: [],
  });
  protected readonly attemptsPerMode = signal<Record<GameMode, number>>({
    classic: 0,
    shadow: 0,
    evolution: 0,
    zoom: 0,
  });
  protected readonly shadowReveal = signal(0);
  protected readonly zoomLevel = signal(2);
  protected readonly heatLevel = signal<string>('froid');
  protected readonly notice = signal('');
  protected readonly loading = signal(true);
  protected readonly isRevealing = signal(false);
  protected readonly showWinModal = signal(false);
  protected readonly latestGuessId = signal<number | null>(null);
  private readonly dailyKey = signal(this.getDailyKey());
  private revealTimeout?: ReturnType<typeof setTimeout>;
  private midnightTimeout?: ReturnType<typeof setTimeout>;

  protected readonly closeness = computed(() => {
    const target = this.target();
    const lastGuess = this.guessesPerMode()[this.mode()][0]?.pokemon;
    if (!target || !lastGuess) return 0;
    const dist = Math.abs(target.id - lastGuess.id);
    return Math.max(0, Math.round((1 - dist / 1025) * 100));
  });

  protected readonly target = computed(() =>
    this.allPokemon().find((pokemon) => pokemon.id === this.dailyTargets()[this.mode()]),
  );
  protected readonly yesterdayTarget = computed(() => {
    const targetId = this.targetsFor(this.getPreviousDailyKey())[this.mode()];
    return this.allPokemon().find((pokemon) => pokemon.id === targetId);
  });

  protected readonly targetImage = computed(() => {
    const target = this.target();
    return target?.artwork ??
      (target
        ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${target.id}.png`
        : '');
  });

  private readonly dailyTargets = computed<Record<GameMode, number>>(() =>
    this.targetsFor(this.dailyKey()),
  );

  private targetsFor(dateKey: string): Record<GameMode, number> {
    const pokemon = [...this.allPokemon()].sort((left, right) => left.id - right.id);
    if (!pokemon.length) {
      return { classic: 0, shadow: 0, evolution: 0, zoom: 0 };
    }

    const selected = new Set<number>();
    const targets = {} as Record<GameMode, number>;
    const modes: GameMode[] = ['classic', 'shadow', 'evolution', 'zoom'];
    modes.forEach((mode, modeIndex) => {
      const start = this.seed(`${dateKey}-${mode}`) % pokemon.length;
      for (let offset = 0; offset < pokemon.length; offset += 1) {
        const candidate = pokemon[(start + offset) % pokemon.length];
        if (!selected.has(candidate.id)) {
          selected.add(candidate.id);
          targets[mode] = candidate.id;
          return;
        }
      }
      targets[mode] = pokemon[modeIndex % pokemon.length].id;
    });
    return targets;
  }

  protected readonly currentTitle = computed(() => {
    const titles = {
      classic: { fr: 'Le Pokémon du jour', en: 'Today’s Pokémon' },
      shadow: { fr: 'Qui se cache dans l’ombre ?', en: 'Who is hiding in the shadow?' },
      evolution: { fr: 'À quel point es-tu proche ?', en: 'How close are you?' },
      zoom: { fr: 'Un détail peut tout révéler', en: 'One detail can reveal it all' },
    };
    return titles[this.mode()][this.locale()];
  });

  ngOnInit(): void {
    vercelInject();
    this.scheduleMidnightRefresh();
    this.pokemonService.getAll().subscribe({
      next: (pokemon) => {
        this.allPokemon.set(pokemon);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.notice.set(this.text('loadError'));
      },
    });
  }

  ngOnDestroy(): void {
    this.cancelReveal();
    if (this.midnightTimeout) {
      clearTimeout(this.midnightTimeout);
    }
  }

  protected text(key: string): string {
    const labels: Record<string, Record<Locale, string>> = {
      daily: { fr: 'LE DÉFI DU JOUR', en: 'DAILY CHALLENGE' },
      subtitle: {
        fr: "Un nouveau Pokémon chaque jour. Combien d'essais te faudra-t-il ?",
        en: 'A new Pokémon every day. How many tries will you need?',
      },
      hint: { fr: 'Un indice se dévoile à chaque essai', en: 'A clue is revealed with every try' },
      range: {
        fr: 'Indice : son numéro Pokédex est entre',
        en: 'Hint: its Pokédex number is between',
      },
      heat: {
        fr: 'La chaleur se révèle après chaque proposition',
        en: 'Heat is revealed after every guess',
      },
      placeholder: {
        fr: "Entre le nom d'un Pokémon...",
        en: 'Enter a Pokémon name...',
      },
      guess: { fr: 'DEVINER', en: 'GUESS' },
      restart: { fr: 'Recommencer', en: 'Restart' },
      found: { fr: 'Bravo, tu as trouvé le Pokémon !', en: 'Great, you found the Pokémon!' },
      unknown: {
        fr: 'Pokémon inconnu dans le Pokédex. Essaie un autre nom.',
        en: 'Unknown Pokémon in the Pokédex. Try another name.',
      },
      duplicate: {
        fr: 'Tu as déjà tenté ce Pokémon.',
        en: 'You already tried this Pokémon.',
      },
      loadError: {
        fr: 'Impossible de charger le Pokédex pour le moment.',
        en: 'The Pokédex could not be loaded.',
      },
      copied: {
        fr: 'Résultat copié dans le presse-papiers !',
        en: 'Result copied to the clipboard!',
      },
      validated: {
        fr: 'Choix validé · révélation des indices…',
        en: 'Choice validated · revealing clues…',
      },
    };

    return labels[key]?.[this.locale()] ?? key;
  }

  protected nameOf(pokemon: Pokemon): string {
    return pokemon.nom[this.locale()] ?? '';
  }

  protected typesOf(pokemon: Pokemon): string[] {
    return pokemon.types[this.locale()];
  }

  protected talentOf(pokemon: Pokemon): string {
    return pokemon.talent[this.locale()].join(' · ');
  }

  protected modeLabel(mode: GameMode): string {
    return this.modes.find((item) => item.id === mode)?.label ?? mode;
  }

  protected selectMode(mode: GameMode): void {
    this.cancelReveal();
    this.showWinModal.set(false);
    this.mode.set(mode);
    this.shadowReveal.set(0);
    this.zoomLevel.set(34);
    this.heatLevel.set('froid');
    this.notice.set('');
  }

  protected toggleLocale(): void {
    this.locale.update((locale) => (locale === 'fr' ? 'en' : 'fr'));
    this.notice.set('');
  }

  protected submitGuess(): void {
    if (this.isRevealing()) {
      return;
    }

    const currentTarget = this.target();
    if (!currentTarget) {
      this.notice.set(this.text('loadError'));
      return;
    }

    const value = this.query().trim().toLocaleLowerCase(this.locale());
    const pokemon = this.allPokemon().find(
      (candidate) =>
        candidate.nom[this.locale()].toLocaleLowerCase(this.locale()) === value,
    );

    if (!pokemon) {
      this.query.set('');
      this.notice.set(this.text('unknown'));
      return;
    }

    const mode = this.mode();
    if (mode === 'classic') {
      const guess = this.submitClassicGuess(pokemon, currentTarget);
      if (guess) {
        this.guessesPerMode.update((all) => ({
          ...all,
          [mode]: [guess, ...all[mode]],
        }));
        this.attemptsPerMode.update((all) => ({
          ...all,
          [mode]: all[mode] + 1,
        }));
        this.finishAttempt(guess.pokemon.id === currentTarget.id);
      }
    } else {
      this.attemptsPerMode.update((all) => ({
        ...all,
        [mode]: all[mode] + 1,
      }));

      const dist = mode === 'evolution' ? Math.abs(pokemon.id - currentTarget.id) : 0;
      const closeness = mode === 'evolution' ? Math.max(0, Math.round((1 - dist / 1025) * 100)) : undefined;

      const result: GuessResult = {
        pokemon,
        nameMatch: pokemon.id === currentTarget.id,
        type1Match: false,
        type2Match: false,
        generationMatch: false,
        habitatMatch: false,
        talentMatch: false,
        weightMatch: false,
        weightDirection: 'equal',
        closeness: closeness,
      };
      this.guessesPerMode.update((all) => ({
        ...all,
        [mode]: [result, ...all[mode]],
      }));

      if (mode === 'shadow') {
        this.shadowReveal.update((reveal) => Math.min(75, reveal + 18));
      }
      if (mode === 'zoom') {
        this.zoomLevel.update((zoom) => Math.min(100, zoom + 13));
      }
      if (mode === 'evolution') {
        if (dist === 0) {
          this.heatLevel.set('brûlant');
        } else if (dist < 20) {
          this.heatLevel.set('très chaud');
        } else if (dist < 100) {
          this.heatLevel.set('chaud');
        } else if (dist < 300) {
          this.heatLevel.set('tiède');
        } else {
          this.heatLevel.set('froid');
        }
      }
      this.finishAttempt(pokemon.id === currentTarget.id);
    }

    this.query.set('');
  }

  private submitClassicGuess(pokemon: Pokemon, target: Pokemon): GuessResult | null {
    const mode = this.mode();
    if (this.guessesPerMode()[mode].some((guess) => guess.pokemon.id === pokemon.id)) {
      this.notice.set(this.text('duplicate'));
      return null;
    }

    const weightDirection: WeightDirection =
      pokemon.poids === target.poids
        ? 'equal'
        : pokemon.poids < target.poids
          ? 'up'
          : 'down';

    const result: GuessResult = {
      pokemon,
      nameMatch: pokemon.id === target.id,
      type1Match: pokemon.types.en[0] === target.types.en[0],
      type2Match: (pokemon.types.en[1] ?? null) === (target.types.en[1] ?? null),
      generationMatch: pokemon.generation === target.generation,
      habitatMatch: pokemon.habitat === target.habitat,
      talentMatch: pokemon.talent.en.some((talent) => target.talent.en.includes(talent)),
      weightMatch: pokemon.poids === target.poids,
      weightDirection,
    };

    this.latestGuessId.set(pokemon.id);
    return result;
  }

  protected selectSuggestion(pokemon: Pokemon): void {
    this.query.set(this.nameOf(pokemon));
    this.notice.set('');
  }

  private normalizeSearch(value: string): string {
    return value
      .trim()
      .toLocaleLowerCase(this.locale())
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  private finishAttempt(isCorrect: boolean): void {
    this.isRevealing.set(true);
    this.notice.set(this.text('validated'));
    this.revealTimeout = setTimeout(() => {
      this.isRevealing.set(false);
      if (isCorrect) {
        this.showWinModal.set(true);
      }
    }, 1100);
  }

  private cancelReveal(): void {
    if (this.revealTimeout) {
      clearTimeout(this.revealTimeout);
      this.revealTimeout = undefined;
    }
    this.isRevealing.set(false);
  }

  protected shareResult(): void {
    const win = this.showWinModal();
    const mode = this.mode();
    const attempts = this.attemptsPerMode()[mode];
    const url = 'https://poke-guess-it.vercel.app/';

    const message = this.locale() === 'fr'
      ? `PokéGuess ⚡\n${win ? '✅ Trouvé !' : '❌ Échec'} en ${attempts} essais\nMode: ${this.modeLabel(mode)}\n${url}`
      : `PokéGuess ⚡\n${win ? '✅ Found it!' : '❌ Failed'} in ${attempts} tries\nMode: ${this.modeLabel(mode)}\n${url}`;

    if (typeof navigator === 'undefined') {
      return;
    }

    if (navigator.share) {
      navigator.share({ title: 'PokéGuess', text: message }).catch(() => undefined);
      return;
    }

    navigator.clipboard?.writeText(message).then(() => this.notice.set(this.text('copied')));
  }

  protected imageFor(pokemon: Pokemon): string {
    return (
      pokemon.artwork ??
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemon.id}.png`
    );
  }

  protected reset(): void {
    this.cancelReveal();
    this.showWinModal.set(false);
    this.guessesPerMode.set({
      classic: [],
      shadow: [],
      evolution: [],
      zoom: [],
    });
    this.attemptsPerMode.set({
      classic: 0,
      shadow: 0,
      evolution: 0,
      zoom: 0,
    });
    this.shadowReveal.set(0);
    this.zoomLevel.set(34);
    this.heatLevel.set('froid');
    this.notice.set('');
  }

  protected closeWinModal(): void {
    this.showWinModal.set(false);
  }

  private getDailyKey(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private getPreviousDailyKey(): string {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const year = yesterday.getFullYear();
    const month = String(yesterday.getMonth() + 1).padStart(2, '0');
    const day = String(yesterday.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private seed(value: string): number {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash);
  }

  private scheduleMidnightRefresh(): void {
    const now = new Date();
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 0, 0);
    this.midnightTimeout = setTimeout(() => {
      this.dailyKey.set(this.getDailyKey());
      this.reset();
      this.scheduleMidnightRefresh();
    }, nextMidnight.getTime() - now.getTime() + 50);
  }
}

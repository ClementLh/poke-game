import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { inject as vercelInject } from '@vercel/analytics';
import { FormsModule } from '@angular/forms';
import { PokemonService } from './services/pokemon.service';
import { LocaleService } from './services/locale.service';
import { GameService } from './services/game.service';
import {
  GameMode,
  GuessResult,
  Pokemon,
} from './models/pokemon.model';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit, OnDestroy {
  private readonly pokemonService = inject(PokemonService);
  protected readonly localeService = inject(LocaleService);
  protected readonly gameService = inject(GameService);

  protected readonly modes: { id: GameMode; label: string; icon: string }[] = [
    { id: 'classic', label: 'Classic', icon: '▦' },
    { id: 'shadow', label: 'Mystère', icon: '◒' },
    { id: 'evolution', label: 'Proximité', icon: '◉' },
    { id: 'zoom', label: 'Zoom', icon: '⌕' },
  ];

  protected readonly mode = computed(() => this.gameService.currentMode());
  protected readonly query = signal('');

  get queryValue(): string {
    return this.query();
  }

  set queryValue(value: string) {
    this.query.set(value);
  }

  protected readonly allPokemon = computed(() => this.pokemonService.allPokemon());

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

  protected readonly guessesPerMode = computed(() => this.gameService.guessesPerMode());
  protected readonly attemptsPerMode = computed(() => this.gameService.attemptsPerMode());
  protected readonly shadowReveal = computed(() => this.gameService.shadowReveal());
  protected readonly zoomLevel = computed(() => this.gameService.zoomLevel());
  protected readonly heatLevel = computed(() => this.gameService.heatLevel());

  protected readonly notice = signal('');
  protected readonly loading = signal(true);
  protected readonly isRevealing = signal(false);
  protected readonly showWinModal = signal(false);
  protected readonly latestGuessId = signal<number | null>(null);

  private revealTimeout?: ReturnType<typeof setTimeout>;

  protected readonly target = computed(() => this.gameService.target());
  protected readonly yesterdayTarget = computed(() => this.gameService.yesterdayTarget());

  protected readonly targetImage = computed(() => {
    const target = this.target();
    return target?.artwork ??
      (target
        ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${target.id}.png`
        : '');
  });

  protected readonly currentTitle = computed(() => {
    return this.localeService.getModeTitle(this.mode());
  });

  ngOnInit(): void {
    vercelInject();
    this.gameService.scheduleMidnightRefresh();
    this.pokemonService.getAll();

    const checkLoading = setInterval(() => {
      if (this.allPokemon().length > 0) {
        this.loading.set(false);
        clearInterval(checkLoading);
      }
    }, 100);
  }

  ngOnDestroy(): void {
    this.cancelReveal();
    this.gameService.stopMidnightRefresh();
  }

  protected text(key: string): string {
    return this.localeService.text(key);
  }

  protected nameOf(pokemon: Pokemon): string {
    return this.localeService.getPokemonName(pokemon);
  }

  protected typesOf(pokemon: Pokemon): string[] {
    return this.localeService.getPokemonTypes(pokemon);
  }

  protected talentOf(pokemon: Pokemon): string {
    return this.localeService.getPokemonTalent(pokemon);
  }

  protected modeLabel(mode: GameMode): string {
    return this.localeService.getModeLabel(mode);
  }

  protected selectMode(mode: GameMode): void {
    this.cancelReveal();
    this.showWinModal.set(false);
    this.gameService.setMode(mode);
    this.notice.set('');
  }

  protected toggleLocale(): void {
    this.localeService.toggleLocale();
    this.notice.set('');
  }

  protected submitGuess(): void {
    if (this.isRevealing()) {
      return;
    }

    const value = this.query().trim().toLocaleLowerCase(this.localeService.locale());
    const pokemon = this.allPokemon().find(
      (candidate) =>
        candidate.nom[this.localeService.locale()].toLocaleLowerCase(this.localeService.locale()) === value,
    );

    if (!pokemon) {
      this.query.set('');
      this.notice.set(this.text('unknown'));
      return;
    }

    const { result, isCorrect, error } = this.gameService.submitGuess(pokemon);

    if (error === 'duplicate') {
      this.notice.set(this.text('duplicate'));
    } else if (error) {
      this.notice.set(this.text('loadError'));
    } else {
      if (result) {
        this.latestGuessId.set(result.pokemon.id);
      }
      this.finishAttempt(isCorrect);
    }

    this.query.set('');
  }

  protected selectSuggestion(pokemon: Pokemon): void {
    this.query.set(this.nameOf(pokemon));
    this.notice.set('');
  }

  private normalizeSearch(value: string): string {
    return this.localeService.normalizeSearch(value);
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

    const message = this.localeService.locale() === 'fr'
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
    this.gameService.reset();
    this.notice.set('');
  }

  protected closeWinModal(): void {
    this.showWinModal.set(false);
  }
}

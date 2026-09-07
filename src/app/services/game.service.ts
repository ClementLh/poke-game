import { Injectable, computed, signal, inject } from '@angular/core';
import { PokemonService } from './pokemon.service';
import { GameMode, Pokemon, GuessResult, WeightDirection } from '../models/pokemon.model';

@Injectable({
  providedIn: 'root',
})
export class GameService {
  private readonly pokemonService = inject(PokemonService);

  readonly allPokemon = computed(() => this.pokemonService.allPokemon());
  readonly dailyKey = signal(this.getDailyKey());

  readonly dailyTargets = computed<Record<GameMode, number>>(() =>
    this.targetsFor(this.dailyKey()),
  );

  readonly target = computed(() => {
    const mode = this.currentMode();
    return this.allPokemon().find((p) => p.id === this.dailyTargets()[mode]);
  });

  readonly yesterdayTarget = computed(() => {
    const mode = this.currentMode();
    const targetId = this.targetsFor(this.getPreviousDailyKey())[mode];
    return this.allPokemon().find((p) => p.id === targetId);
  });

  readonly currentMode = signal<GameMode>('classic');

  readonly guessesPerMode = signal<Record<GameMode, GuessResult[]>>({
    classic: [],
    shadow: [],
    evolution: [],
    zoom: [],
  });

  readonly attemptsPerMode = signal<Record<GameMode, number>>({
    classic: 0,
    shadow: 0,
    evolution: 0,
    zoom: 0,
  });

  readonly shadowReveal = signal(0);
  readonly zoomLevel = signal(2);
  readonly heatLevel = signal<string>('froid');

  readonly closeness = computed(() => {
    const target = this.target();
    const lastGuess = this.guessesPerMode()[this.currentMode()][0]?.pokemon;
    if (!target || !lastGuess) return 0;
    const dist = Math.abs(target.id - lastGuess.id);
    return Math.max(0, Math.round((1 - dist / 1025) * 100));
  });

  private midnightTimeout?: ReturnType<typeof setTimeout>;

  submitGuess(pokemon: Pokemon): { result: GuessResult | null; isCorrect: boolean; error?: string } {
    const mode = this.currentMode();
    const target = this.target();
    if (!target) return { result: null, isCorrect: false, error: 'No target' };

    if (mode === 'classic') {
      const result = this.submitClassicGuess(pokemon, target);
      if (!result) return { result: null, isCorrect: false, error: 'duplicate' };

      this.updateState(mode, result);
      return { result, isCorrect: result.nameMatch };
    } else {
      const result = this.submitOtherGuess(pokemon, target, mode);
      this.updateState(mode, result);
      return { result, isCorrect: result.nameMatch };
    }
  }

  private submitClassicGuess(pokemon: Pokemon, target: Pokemon): GuessResult | null {
    if (this.guessesPerMode()[this.currentMode()].some((g) => g.pokemon.id === pokemon.id)) {
      return null;
    }

    const weightDirection: WeightDirection =
      pokemon.poids === target.poids
        ? 'equal'
        : pokemon.poids < target.poids
          ? 'up'
          : 'down';

    return {
      pokemon,
      nameMatch: pokemon.id === target.id,
      type1Match: pokemon.types.en[0] === target.types.en[0],
      type2Match: (pokemon.types.en[1] ?? null) === (target.types.en[1] ?? null),
      generationMatch: pokemon.generation === target.generation,
      habitatMatch: pokemon.habitat === target.habitat,
      talentMatch: pokemon.talent.en.some((t) => target.talent.en.includes(t)),
      weightMatch: pokemon.poids === target.poids,
      weightDirection,
    };
  }

  private submitOtherGuess(pokemon: Pokemon, target: Pokemon, mode: GameMode): GuessResult {
    const dist = mode === 'evolution' ? Math.abs(pokemon.id - target.id) : 0;
    const closeness = mode === 'evolution' ? Math.max(0, Math.round((1 - dist / 1025) * 100)) : undefined;

    if (mode === 'shadow') {
      this.shadowReveal.update((r) => Math.min(75, r + 18));
    } else if (mode === 'zoom') {
      this.zoomLevel.update((z) => Math.min(100, z + 13));
    } else if (mode === 'evolution') {
      if (dist === 0) this.heatLevel.set('brûlant');
      else if (dist < 20) this.heatLevel.set('très chaud');
      else if (dist < 100) this.heatLevel.set('chaud');
      else if (dist < 300) this.heatLevel.set('tiède');
      else this.heatLevel.set('froid');
    }

    return {
      pokemon,
      nameMatch: pokemon.id === target.id,
      type1Match: false,
      type2Match: false,
      generationMatch: false,
      habitatMatch: false,
      talentMatch: false,
      weightMatch: false,
      weightDirection: 'equal',
      closeness: closeness,
    };
  }

  private updateState(mode: GameMode, result: GuessResult): void {
    this.guessesPerMode.update((all) => ({
      ...all,
      [mode]: [result, ...all[mode]],
    }));
    this.attemptsPerMode.update((all) => ({
      ...all,
      [mode]: all[mode] + 1,
    }));
  }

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

  private seed(value: string): number {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash);
  }

  private getDailyKey(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  private getPreviousDailyKey(): string {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  }

  setMode(mode: GameMode): void {
    this.currentMode.set(mode);
  }

  reset(): void {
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
  }

  scheduleMidnightRefresh(): void {
    const now = new Date();
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 0, 0);
    this.midnightTimeout = setTimeout(() => {
      this.dailyKey.set(this.getDailyKey());
      this.reset();
      this.scheduleMidnightRefresh();
    }, nextMidnight.getTime() - now.getTime() + 50);
  }

  stopMidnightRefresh(): void {
    if (this.midnightTimeout) {
      clearTimeout(this.midnightTimeout);
    }
  }
}

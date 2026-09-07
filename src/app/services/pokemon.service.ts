import { inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Pokemon } from '../models/pokemon.model';

@Injectable({ providedIn: 'root' })
export class PokemonService {
  private readonly http = inject(HttpClient);
  readonly allPokemon = signal<Pokemon[]>([]);

  loadAll(): void {
    this.http.get<Pokemon[]>('/data/pokemon.json').subscribe((data) => {
      this.allPokemon.set(data);
    });
  }

  getAll(): void {
    this.loadAll();
  }
}

import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';
import { Pokemon } from '../models/pokemon.model';

@Injectable({ providedIn: 'root' })
export class PokemonService {
  private readonly http = inject(HttpClient);
  private readonly allPokemon$ = this.http
    .get<Pokemon[]>('/data/pokemon.json')
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getAll(): Observable<Pokemon[]> {
    return this.allPokemon$;
  }
}

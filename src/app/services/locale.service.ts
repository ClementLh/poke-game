import { Injectable, signal } from '@angular/core';
import { Locale, Pokemon, GameMode } from '../models/pokemon.model';

@Injectable({
  providedIn: 'root',
})
export class LocaleService {
  readonly locale = signal<Locale>('fr');

  private readonly labels: Record<string, Record<Locale, string>> = {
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

  private readonly modeTitles: Record<GameMode, Record<Locale, string>> = {
    classic: { fr: 'Le Pokémon du jour', en: 'Today’s Pokémon' },
    shadow: { fr: 'Qui se cache dans l’ombre ?', en: 'Who is hiding in the shadow?' },
    evolution: { fr: 'À quel point es-tu proche ?', en: 'How close are you?' },
    zoom: { fr: 'Un détail peut tout révéler', en: 'One detail can reveal it all' },
  };

  text(key: string): string {
    return this.labels[key]?.[this.locale()] ?? key;
  }

  getModeTitle(mode: GameMode): string {
    return this.modeTitles[mode][this.locale()];
  }

  toggleLocale(): void {
    this.locale.update((l) => (l === 'fr' ? 'en' : 'fr'));
  }

  normalizeSearch(value: string): string {
    return value
      .trim()
      .toLocaleLowerCase(this.locale())
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
  }

  getPokemonName(pokemon: Pokemon): string {
    return pokemon.nom[this.locale()] ?? '';
  }

  getPokemonTypes(pokemon: Pokemon): string[] {
    return pokemon.types[this.locale()];
  }

  getPokemonTalent(pokemon: Pokemon): string {
    return pokemon.talent[this.locale()].join(' · ');
  }

  getModeLabel(mode: GameMode): string {
    const labels = {
      classic: { fr: 'Classique', en: 'Classic' },
      shadow: { fr: 'Ombre', en: 'Shadow' },
      evolution: { fr: 'Évolution', en: 'Evolution' },
      zoom: { fr: 'Zoom', en: 'Zoom' },
    };
    return labels[mode][this.locale()];
  }
}

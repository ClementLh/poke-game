export interface Pokemon {
  id: number;
  nom: { fr: string; en: string };
  types: { fr: string[]; en: string[] };
  generation: number;
  habitat: string | null;
  taille: number;
  poids: number;
  talent: { fr: string[]; en: string[] };
  statistiquesBase: Record<string, number>;
  artwork: string | null;
}

export type Locale = 'fr' | 'en';
export type GameMode = 'classic' | 'shadow' | 'evolution' | 'zoom';
export type WeightDirection = 'up' | 'down' | 'equal';

export interface GuessResult {
  pokemon: Pokemon;
  nameMatch: boolean;
  type1Match: boolean;
  type2Match: boolean;
  generationMatch: boolean;
  habitatMatch: boolean;
  talentMatch: boolean;
  weightMatch: boolean;
  weightDirection: WeightDirection;
  closeness?: number;
}

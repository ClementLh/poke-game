import { mkdir, writeFile } from 'node:fs/promises';

const TOTAL = 1025;
const API = 'https://pokeapi.co/api/v2';
const cache = new Map();

async function get(url) {
  if (cache.has(url)) return cache.get(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const value = await response.json();
  cache.set(url, value);
  return value;
}

async function pool(items, worker, size = 30) {
  const result = [];
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor++;
      result[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: size }, run));
  return result;
}

const index = await get(`${API}/pokemon?limit=${TOTAL}`);
const raw = await pool(index.results, async (_, index) => {
  const id = index + 1;
  const [pokemon, species] = await Promise.all([
    get(`${API}/pokemon/${id}`),
    get(`${API}/pokemon-species/${id}`),
  ]);
  return { pokemon, species };
});

const abilityUrls = [...new Set(raw.flatMap(({ pokemon }) => pokemon.abilities.map(({ ability }) => ability.url)))];
const abilities = new Map();
await pool(abilityUrls, async (url) => {
  const ability = await get(url);
  abilities.set(url, {
    fr: ability.names.find(({ language }) => language.name === 'fr')?.name ?? ability.name,
    en: ability.names.find(({ language }) => language.name === 'en')?.name ?? ability.name,
  });
});

const typeUrls = [...new Set(raw.flatMap(({ pokemon }) => pokemon.types.map(({ type }) => type.url)))];
const types = new Map();
await pool(typeUrls, async (url) => {
  const type = await get(url);
  types.set(url, {
    fr: type.names.find(({ language }) => language.name === 'fr')?.name ?? type.name,
    en: type.names.find(({ language }) => language.name === 'en')?.name ?? type.name,
  });
});

const generations = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9 };

const data = raw.map(({ pokemon, species }) => ({
  id: pokemon.id,
  nom: {
    fr: species.names.find(({ language }) => language.name === 'fr')?.name ?? pokemon.name,
    en: species.names.find(({ language }) => language.name === 'en')?.name ?? pokemon.name,
  },
  types: {
    fr: pokemon.types.sort((a, b) => a.slot - b.slot).map(({ type }) => types.get(type.url).fr),
    en: pokemon.types.sort((a, b) => a.slot - b.slot).map(({ type }) => types.get(type.url).en),
  },
  generation: generations[species.generation.name.replace('generation-', '')],
  habitat: species.habitat?.name ?? null,
  taille: pokemon.height / 10,
  poids: pokemon.weight / 10,
  talent: {
    fr: pokemon.abilities.map(({ ability }) => abilities.get(ability.url).fr),
    en: pokemon.abilities.map(({ ability }) => abilities.get(ability.url).en),
  },
  statistiquesBase: Object.fromEntries(pokemon.stats.map(({ stat, base_stat }) => [stat.name, base_stat])),
  artwork: pokemon.sprites.other['official-artwork'].front_default,
}));

await mkdir('public/data', { recursive: true });
await writeFile('public/data/pokemon.json', JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`Generated ${data.length} Pokémon in public/data/pokemon.json`);

import type { Episode, World } from './world'

// English Deluxe episode names from Texts/eng/str_eng.txt. Newer asset packs
// also carry the title in world/episode JSON; this fallback supports pack v1.
const titles: Record<string, string> = {
  Forest2: 'Moon walk',
  Forest: 'Magic forest',
  Mines2: 'Diamonds cavern',
  Mines: 'Old mine',
  Castle2: 'Stone knights tower',
  Castle: 'Evil castle',
  Dark1: 'Dark ruins',
  Dark2: 'Silver path',
  Last1: 'Forest Lakes',
  Last2: 'Ice rivers',
  Winter2: 'Hills of snow',
  Winter: 'Winter',
  Bonus1: 'Undeground path',
  Bonus2: 'Souls lair',
  New3: 'Thicket',
  New4: 'Rock maze',
  New5_Winter: 'Winter quest',
  New6_Winter: 'Snowstorm hills',
  Mountain0: 'Mystery tombs',
  Mountain1: 'Castle on the Hill',
  '22-01-2004New1': "Orc's valley",
  '03-03-2004New2': 'Mountain gorge',
  '13-04-2004New3': 'Hive Siege',
  '06-05-2004New4': 'Ancestors Bridges',
  '24-05-2004New5': 'Stone Tableland',
  '29-05-2004New6': 'Two Trees',
}

const enemyTitles: Record<string, string> = {
  WoodArcher: 'Wood archer',
  Lepr: 'Leprechaun',
  '-bb-_Bee': 'Giant bee',
  '-bb-_Golem': 'Golem',
  '-bb-_Golem2': 'Elder golem',
  '-bb-_Gribarus': 'Gribarus',
  '-bb-_Knight': 'Black knight',
  '-bb-_Triton': 'Triton',
  Hazards: 'Hazards',
  Unknown: 'Unknown',
}

const episodeNames = Object.keys(titles)

export function episodeTitle(episode: Pick<Episode, 'name' | 'title'> | World['episodes'][number]) {
  return episode.title || titles[episode.name] || episode.name
}

export function episodeTitleAt(index: number) {
  const name = episodeNames[index]
  return name ? titles[name] : `Episode ${index + 1}`
}

export function enemyTitle(name: string) {
  return enemyTitles[name] ?? name
}

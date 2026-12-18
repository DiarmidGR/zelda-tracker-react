/* The live header counters are one contract split across two bundles: the
 * header's band renders one box per entry in the BotW game's `mapCounters`
 * (data/games.ts), while the map engine counts markers and publishes each
 * counter's collected/total under the matching id (map/botw-counters.ts,
 * wired in map/botw.ts). If the two sides name a counter differently, a box
 * would sit on an em dash forever (the header asks for an id the engine never
 * publishes) or the engine would count a marker no box shows. This test pins
 * the id lists together — same ids, same order — and pins the
 * marker-category -> counter mapping the engine uses to decide what feeds
 * each counter. It also pins the hover preview's tally (trackedMarkerIds):
 * the same mapping applied to parsed marker JSONs, so the preview's counts
 * agree with what the engine publishes. */
import { describe, expect, it } from 'vitest';
import {
  BOTW_COUNTER_IDS,
  counterIdFor,
  trackedMarkerIds,
} from './botw-counters';
import type { Category } from './common/JSONSchema';
import { BOTW_GAME_ID, MAP_GAMES } from '../data/games';

/* A minimal parsed-category shape — enough for the tally: a category name
 * and the marker ids its layers carry. */
function category(name: string, markerIds: string[]): Category {
  return {
    name,
    source: 'test',
    layers: [
      {
        markers: markerIds.map((id) => ({
          id,
          coords: [0, 0] as [number, number],
          name,
          link: '',
        })),
      },
    ],
  };
}

describe('BotW live counter contract', () => {
  it('the header shows exactly the counters the engine publishes, in order', () => {
    const botw = MAP_GAMES.find((g) => g.id === BOTW_GAME_ID);
    expect(botw, 'the BotW map game exists in MAP_GAMES').toBeDefined();
    expect(botw?.mapCounters?.map((c) => c.id)).toEqual([...BOTW_COUNTER_IDS]);
  });

  it('maps each tracked marker category to its counter', () => {
    /* every category in seeds.json is a Korok-seed region (16 of them) */
    expect(counterIdFor('seeds.json', 'Akkala')).toBe('korok');
    expect(counterIdFor('seeds.json', 'Woodland')).toBe('korok');
    /* of pins.json, the tracked categories feed their counters and the rest
     * (towers, labs, stables, guardians, …) carry none */
    expect(counterIdFor('pins.json', 'Shrine')).toBe('shrine');
    expect(counterIdFor('pins.json', 'Memory')).toBe('memory');
    expect(counterIdFor('pins.json', 'Stone Talus')).toBe('stone-talus');
    expect(counterIdFor('pins.json', 'Hinox')).toBe('hinox');
    expect(counterIdFor('pins.json', 'Lynel')).toBe('lynel');
    expect(counterIdFor('pins.json', 'Molduga')).toBe('molduga');
    expect(counterIdFor('pins.json', 'Sheikah Tower')).toBeNull();
    expect(counterIdFor('pins.json', 'Guardian')).toBeNull();
    /* the two quest categories in wiki.json */
    expect(counterIdFor('wiki.json', 'Side Quest')).toBe('sidequest');
    expect(counterIdFor('wiki.json', 'Shrine Quest')).toBe('shrinequest');
    expect(counterIdFor('wiki.json', 'Main Quest')).toBeNull();
    /* files the counters do not read carry nothing */
    expect(counterIdFor('locations.json', 'Spot')).toBeNull();
    expect(counterIdFor('treasures.json', 'Big rupees')).toBeNull();
  });

  it('tallies a file\'s tracked categories into their counters, by marker id', () => {
    /* of pins.json, the tracked categories feed their counters and the rest
     * (guardians, towers, …) carry none */
    const pins = [
      category('Shrine', ['Dila Maag Shrine', 'Keh Namut Shrine']),
      category('Guardian', ['Guardian001']),
    ];
    expect([...trackedMarkerIds('pins.json', pins)]).toEqual([
      ['shrine', ['Dila Maag Shrine', 'Keh Namut Shrine']],
    ]);
    /* every category in seeds.json is a Korok-seed region, merged into one */
    const seeds = [category('Akkala', ['Seed640']), category('Hebra', ['Seed053'])];
    expect([...trackedMarkerIds('seeds.json', seeds)]).toEqual([
      ['korok', ['Seed640', 'Seed053']],
    ]);
    /* the two quest categories in wiki.json stay apart */
    const wiki = [category('Side Quest', ['SQ01']), category('Shrine Quest', ['SHRQ01'])];
    expect([...trackedMarkerIds('wiki.json', wiki)]).toEqual([
      ['sidequest', ['SQ01']],
      ['shrinequest', ['SHRQ01']],
    ]);
    /* a file whose categories feed no counter yields nothing */
    expect(trackedMarkerIds('locations.json', [category('Spot', ['x'])]).size).toBe(0);
  });
});
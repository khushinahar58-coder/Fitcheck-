// Held-out hostile closets for the outfit engine. These closets were written AFTER the scoring
// rules were tuned and were never used to tune them (the rules were tuned on the two starter
// closets in src/data.ts). Do not adjust engine weights to make this file pass: a failure here
// is a real gap, fixed minimally in the engine and pinned here.
//
// What "degrades gracefully" means, checked for every closet, occasion and kind of weather:
//   - no crash, and either some looks or an empty list with a plain explanation (closetGap)
//   - never invents a piece: every slot is a piece in the closet, used once
//   - never adds a category the closet does not have (no shoes conjured out of nothing)
//   - the reasons stay truthful: every piece a reason names is in the look, "last worn N days
//     ago" matches the piece, rain gear named is rain-proof, and it never calls colors it does
//     not recognise "neutrals"
import { describe, it, expect } from 'vitest';
import { OCCASIONS } from '../src/data';
import { attrsOf } from '../src/lib/attributes';
import { closetGap, generateOutfits } from '../src/lib/engine';
import type { Category, ClothingItem, DayWeather, Outfit } from '../src/types';

const TODAY = '2026-12-13';
const day = (highC: number, lowC: number, rainChance = 0, code = 1): DayWeather => ({
  date: TODAY, code, condition: code >= 51 ? 'Rain' : 'Clear', icon: 'sun', highC, lowC, rainChance, windKph: 8,
});
const WEATHERS: Array<[string, DayWeather | null]> = [
  ['no forecast', null], ['mild', day(21, 14)], ['cold rain', day(9, 3, 85, 63)], ['hot', day(32, 23)], ['freezing', day(-1, -8)],
];

let n = 0;
const piece = (name: string, category: Category, color: string, lastWornDaysAgo: number): ClothingItem => ({
  id: `h-${++n}`, name, category, color, image: '', brand: 'Held-out', lastWornDaysAgo, tags: [],
});

// 1. Six tops and nothing else: no bottoms, no shoes.
const SIX_TOPS = [
  piece('White Oxford Shirt', 'Tops', 'White', 3),
  piece('Grey Tee', 'Tops', 'Grey', 10),
  piece('Navy Sweater', 'Tops', 'Navy', 45),
  piece('Striped Breton', 'Tops', 'Navy stripe', 60),
  piece('Black Turtleneck', 'Tops', 'Black', 1),
  piece('Silk Camisole', 'Tops', 'Champagne', 90),
];

// 2. Six tops and two pairs of trousers, still no shoes.
const TOPS_AND_TROUSERS_NO_SHOES = [
  ...SIX_TOPS,
  piece('Charcoal Trousers', 'Bottoms', 'Charcoal', 5),
  piece('Dark Jeans', 'Bottoms', 'Indigo', 40),
];

// 3. All black, plus colours FitCheck has no word for (it reads them as 'unknown').
const ALL_BLACK_AND_UNKNOWN = [
  piece('Black Tee', 'Tops', 'Black', 2),
  piece('Mystery Blouse', 'Tops', 'Onyx', 35),
  piece('Plain Top', 'Tops', 'Not specified', -1),
  piece('Black Trousers', 'Bottoms', 'Black', 4),
  piece('Midnight Skirt', 'Bottoms', 'Midnight', 50),
  piece('Black Dress', 'Dresses', 'Jet', 70),
  piece('Black Boots', 'Shoes', 'Black', 6),
  piece('Smoke Sneakers', 'Shoes', 'Smoke', 33),
  piece('Black Coat', 'Outerwear', 'Black', 80),
];

// 4. A closet that is only accessories and outerwear: nothing can be a look.
const NO_BASE = [
  piece('Wool Coat', 'Outerwear', 'Camel', 20),
  piece('Leather Bag', 'Accessories', 'Tan', 2),
  piece('Silk Scarf', 'Accessories', 'Ivory', 50),
];

const CLOSETS: Array<[string, ClothingItem[]]> = [
  ['six tops, no bottoms or shoes', SIX_TOPS],
  ['tops and trousers, no shoes', TOPS_AND_TROUSERS_NO_SHOES],
  ['all black and unrecognised colours', ALL_BLACK_AND_UNKNOWN],
  ['coats and accessories only', NO_BASE],
];

const NAMED = /(?:Brings back your|Gives your) (.+?)(?:, last worn (\d+) days ago| its first wear)/;

function checkTruthful(look: Outfit, closet: ClothingItem[]) {
  const pieces = look.slots.map((s) => closet.find((i) => i.id === s.itemId));
  // Never invents a piece, and uses each one once.
  expect(pieces.every(Boolean), 'every slot is an owned piece').toBe(true);
  expect(new Set(look.slots.map((s) => s.itemId)).size).toBe(look.slots.length);
  const owned = pieces as ClothingItem[];
  // Never adds a category the closet lacks.
  const closetCats = new Set(closet.map((i) => i.category));
  for (const p of owned) expect(closetCats.has(p.category)).toBe(true);

  const reasons = look.reasons ?? [];
  expect(reasons.length).toBeGreaterThan(0);
  for (const reason of reasons) {
    expect(reason).not.toMatch(/\b(buy|shop|purchase|order)\b/i);
    const named = reason.match(NAMED);
    if (named) {
      const p = owned.find((i) => i.name === named[1]);
      expect(p, `"${reason}" names a piece in the look`).toBeTruthy();
      if (named[2]) expect(Number(named[2])).toBe(p!.lastWornDaysAgo);
    }
    const rain = reason.match(/^(.+) for the rain$/);
    if (rain) {
      for (const name of rain[1].split(' and ')) {
        const p = owned.find((i) => i.name === name);
        expect(p, `rain gear "${name}" is in the look`).toBeTruthy();
        expect(attrsOf(p!).rainOk).toBe(true);
      }
    }
    if (/All neutrals/.test(reason)) {
      for (const p of owned) expect(attrsOf(p).color.known, `${p.name} (${p.color}) is a known colour`).toBe(true);
    }
    const pop = reason.match(/^One pop of (.+)$/);
    if (pop) expect(owned.some((p) => p.color.toLowerCase() === pop[1])).toBe(true);
  }
}

describe('held-out hostile closets degrade gracefully', () => {
  for (const [label, closet] of CLOSETS) {
    for (const occasion of OCCASIONS) {
      for (const [weatherLabel, weather] of WEATHERS) {
        it(`${label} · ${occasion.id} · ${weatherLabel}`, () => {
          const looks = generateOutfits({ items: closet, occasionId: occasion.id, weather, today: TODAY, count: 8 });
          if (looks.length === 0) {
            // A clear empty result: the closet really cannot make a look, and the app can say why.
            expect(closetGap(closet)).toMatch(/\w/);
            expect(closetGap(closet)).not.toMatch(/\b(buy|shop|purchase)\b/i);
          } else {
            expect(closetGap(closet)).toBeNull();
          }
          for (const look of looks) checkTruthful(look, closet);
        });
      }
    }
  }
});

describe('what each hostile closet should give', () => {
  it('six tops alone: no looks, and the gap names the missing bottoms', () => {
    expect(generateOutfits({ items: SIX_TOPS, occasionId: 'work', weather: day(9, 3, 85, 63) })).toEqual([]);
    expect(closetGap(SIX_TOPS)).toMatch(/no bottoms/);
  });

  it('tops and trousers but no shoes: looks without shoes, never a borrowed pair', () => {
    const looks = generateOutfits({ items: TOPS_AND_TROUSERS_NO_SHOES, occasionId: 'work', weather: day(9, 3, 85, 63), today: TODAY });
    expect(looks.length).toBeGreaterThan(0);
    for (const look of looks) expect(look.slots.some((s) => s.role === 'Shoes')).toBe(false);
  });

  it('coats and accessories only: no looks, and a plain explanation', () => {
    expect(generateOutfits({ items: NO_BASE, occasionId: 'casual' })).toEqual([]);
    expect(closetGap(NO_BASE)).toMatch(/top and a bottom, or a dress/);
  });

  it('all black and unknown colours: still gives several different looks', () => {
    const looks = generateOutfits({ items: ALL_BLACK_AND_UNKNOWN, occasionId: 'dinner', weather: day(21, 14), today: TODAY, count: 4 });
    expect(looks.length).toBeGreaterThanOrEqual(3);
    expect(new Set(looks.map((l) => l.id)).size).toBe(looks.length);
  });

  it('a look with a colour FitCheck cannot read does not claim it is "all neutrals"', () => {
    const closet = [piece('Plain Top', 'Tops', 'Not specified', 3), piece('Black Trousers', 'Bottoms', 'Black', 3)];
    const [look] = generateOutfits({ items: closet, occasionId: 'work', today: TODAY });
    expect(look.reasons!.join(' ')).not.toMatch(/All neutrals/);
    expect(look.reasons!.join(' ')).toMatch(/Plain Top/);
  });
});

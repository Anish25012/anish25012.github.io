/**
 * The name brushed on the hero, and its katakana.
 *
 * アニーシュ・ジョーシー follows the Hindi pronunciation (anīsh joshī), long vowels marked
 * with ー. Each sound lists the letters of NAME it spells (start, end exclusive), so
 * hovering it can light them up. scripts/subset-fonts.mjs cuts the brush font down to
 * the characters in this file.
 */
export const NAME = 'Anish Joshi';

export interface KanaSound {
  /** The katakana for this sound. */
  kana: string;
  /** How it reads, in small letters (empty for the dot between the names). */
  sound: string;
  /** The letters of NAME it spells: [start, end). */
  letters: readonly [number, number];
}

export const KANA: readonly KanaSound[] = [
  { kana: 'ア', sound: 'a', letters: [0, 1] },
  { kana: 'ニー', sound: 'nī', letters: [1, 3] },
  { kana: 'シュ', sound: 'shu', letters: [3, 5] },
  { kana: '・', sound: '', letters: [5, 6] },
  { kana: 'ジョー', sound: 'jō', letters: [6, 8] },
  { kana: 'シー', sound: 'shī', letters: [8, 11] },
];

/** The whole katakana, one string. */
export const KANA_TEXT = KANA.map((k) => k.kana).join('');

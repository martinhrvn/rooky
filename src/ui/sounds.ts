import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';

import { useProgress } from '../progress/store';
import type { SoundName } from './soundCues';

/**
 * The app's voice: short sounds, fired and forgotten.
 *
 * Sound sits beside the haptics and follows the same rule — it means "that
 * happened", never "that was wrong". There is no sound for a mistake.
 *
 * Uncompressed WAVs on purpose. A compressed file takes a hardware decoder for
 * as long as its player lives, a cheap Android phone has only a handful, and
 * every one of these stays loaded. They are 336 kB between them.
 */
const SOURCES: Record<SoundName, number> = {
  move: require('../../assets/sounds/move.wav'),
  take: require('../../assets/sounds/take.wav'),
  star1: require('../../assets/sounds/star1.wav'),
  star2: require('../../assets/sounds/star2.wav'),
  star3: require('../../assets/sounds/star3.wav'),
  star4: require('../../assets/sounds/star4.wav'),
  star5: require('../../assets/sounds/star5.wav'),
  wave: require('../../assets/sounds/wave.wav'),
  award: require('../../assets/sounds/award.wav'),
  sticker: require('../../assets/sounds/sticker.wav'),
  stick: require('../../assets/sounds/stick.wav'),
  peel: require('../../assets/sounds/peel.wav'),
};

/** One player per sound, kept for the life of the app. Null until `loadSounds`. */
let players: Record<SoundName, AudioPlayer> | null = null;

/** Sounds that have been played, and so have to be wound back before the next time. */
const played = new Set<SoundName>();

/**
 * Gets every sound ready, so the first move of the day is not the one that
 * arrives late. Called once, from the root layout.
 */
export function loadSounds(): void {
  if (players) return;
  try {
    setAudioModeAsync({
      // The phone's own silent switch wins, always.
      playsInSilentMode: false,
      // Whatever the house is listening to keeps playing underneath.
      interruptionMode: 'mixWithOthers',
    }).catch(() => {});
    players = Object.fromEntries(
      Object.entries(SOURCES).map(([name, source]) => [name, createAudioPlayer(source)]),
    ) as Record<SoundName, AudioPlayer>;
  } catch {
    // No audio on this device. The app is complete without it.
  }
}

/** Fire and forget — a missing speaker must never break a move. */
export function playSound(name: SoundName): void {
  if (!players || !useProgress.getState().soundOn) return;
  const player = players[name];
  try {
    if (!played.has(name)) {
      played.add(name);
      player.play();
      return;
    }
    // `play` only after the rewind has finished. The seek is asynchronous and
    // `play` is not, so side by side iOS starts the sound from its own end.
    player
      .seekTo(0)
      .then(() => player.play())
      .catch(() => {});
  } catch {
    // As above.
  }
}

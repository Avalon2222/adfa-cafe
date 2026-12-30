"use client";

import { useSyncExternalStore } from "react";
import type { Lang } from "./i18n";

/**
 * Bunyi, suara, dan getar. Nadanya dibuat langsung dengan Web Audio, jadi tidak ada berkas suara
 * yang perlu dimuat. Suara pengumuman memakai pembaca teks bawaan peramban, seperti kotak suara
 * di meja kasir. Halaman yang tampil di dalam bingkai (HP di panggung demo) selalu diam.
 */
export type Tune = "order" | "paid" | "ready" | "call" | "tap";
export type Sound = { on: boolean; voice: boolean; /** Peramban sudah mengizinkan bunyi, biasanya setelah ketukan pertama. */ awake: boolean };

const KEY = "adfa-cafe:bunyi";
const SERVER: Sound = { on: true, voice: true, awake: false };

let sound: Sound = SERVER;
let loaded = false;
let context: AudioContext | null = null;
const listeners = new Set<() => void>();

const framed = () => typeof window !== "undefined" && window.self !== window.top;

function set(patch: Partial<Sound>) {
  sound = { ...sound, ...patch };
  for (const listener of listeners) listener();
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as Partial<Sound> | null;
    if (saved) sound = { ...sound, on: saved.on !== false, voice: saved.voice !== false };
  } catch {
    // Pengaturan rusak: pakai bawaan.
  }
  if (framed()) return;
  const wake = () => {
    if (sound.on) void wakeUp();
  };
  for (const type of ["pointerdown", "keydown", "touchend"] as const) window.addEventListener(type, wake, { passive: true, capture: true });
}

/** Peramban baru mengizinkan bunyi setelah pengguna menyentuh halaman, jadi dipanggil dari ketukan. */
async function wakeUp(): Promise<boolean> {
  if (framed()) return false;
  const Audio = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) return false;
  context ??= new Audio();
  if (context.state !== "running") await context.resume().catch(() => {});
  const awake = context.state === "running";
  if (awake !== sound.awake) set({ awake });
  return awake;
}

export function useSound(): Sound {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      load();
      return () => listeners.delete(listener);
    },
    () => sound,
    () => SERVER,
  );
}

export function setSound(patch: Partial<Pick<Sound, "on" | "voice">>) {
  load();
  set(patch);
  try {
    localStorage.setItem(KEY, JSON.stringify({ on: sound.on, voice: sound.voice }));
  } catch {
    // Tidak tersimpan, tetap berlaku selama halaman terbuka.
  }
  if (!sound.on || !sound.voice) window.speechSynthesis?.cancel();
  if (sound.on) void wakeUp().then((awake) => awake && patch.on && play("tap"));
}

/** Tiap nada: [frekuensi, mulai pada detik, lama detik, keras]. */
const TUNES: Record<Tune, [number, number, number, number][]> = {
  order: [
    [783.99, 0, 0.5, 0.5],
    [1046.5, 0.14, 0.75, 0.5],
  ],
  paid: [
    [1046.5, 0, 0.22, 0.42],
    [1318.51, 0.08, 0.26, 0.42],
    [1567.98, 0.16, 0.8, 0.46],
  ],
  ready: [
    [659.25, 0, 0.4, 0.5],
    [880, 0.18, 0.4, 0.5],
    [1108.73, 0.36, 0.9, 0.5],
  ],
  call: [
    [880, 0, 0.7, 0.55],
    [698.46, 0.32, 1, 0.55],
  ],
  tap: [[1174.66, 0, 0.16, 0.25]],
};

/** Nada lonceng pendek: satu gelombang utama ditambah satu harmoni yang lebih cepat hilang. */
export function play(tune: Tune) {
  load();
  if (!sound.on || framed() || !context || context.state !== "running") return;
  const start = context.currentTime + 0.02;
  for (const [pitch, at, length, loud] of TUNES[tune]) {
    for (const [ratio, share, fade] of [
      [1, 1, 1],
      [2.76, 0.16, 0.35],
    ] as const) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = "sine";
      tone.frequency.value = pitch * ratio;
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(loud * share * 0.5, start + at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + length * fade);
      tone.connect(gain).connect(context.destination);
      tone.start(start + at);
      tone.stop(start + at + length * fade + 0.05);
    }
  }
}

function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  const wanted = lang === "en" ? /^en/i : /^(id|in)([-_]|$)/i;
  const fit = voices.filter((voice) => wanted.test(voice.lang));
  return fit.find((voice) => /google|natural|damayanti|samantha/i.test(voice.name)) || fit[0] || null;
}

/** Membacakan satu kalimat. Tanpa suara berbahasa itu, diam saja daripada terdengar salah logat. */
export function speak(text: string, lang: Lang, after = 700) {
  load();
  if (!sound.on || !sound.voice || !sound.awake || framed() || !window.speechSynthesis) return;
  window.setTimeout(() => {
    const voice = voiceFor(lang);
    if (!voice || !sound.on || !sound.voice) return;
    // Pengumuman yang menumpuk lebih baik dilewati daripada terdengar terlambat.
    if (window.speechSynthesis.pending) return;
    const words = new SpeechSynthesisUtterance(text);
    words.voice = voice;
    words.lang = voice.lang;
    words.rate = 1.02;
    window.speechSynthesis.speak(words);
  }, after);
}

export function buzz(pattern: number | number[] = [90, 60, 90]) {
  if (framed()) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // iPhone tidak mendukung getar dari halaman web.
  }
}

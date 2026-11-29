// Short notification tones synthesized with the browser's built-in Web Audio
// API: no audio files, no dependencies, nothing leaves the device.

type Note = { frequency: number; start: number; duration: number };

// Rising pair = someone arrived; falling pair = someone left.
const JOIN_NOTES: Note[] = [
  { frequency: 523.25, start: 0, duration: 0.12 }, // C5
  { frequency: 783.99, start: 0.1, duration: 0.18 }, // G5
];
const LEAVE_NOTES: Note[] = [
  { frequency: 659.25, start: 0, duration: 0.12 }, // E5
  { frequency: 392.0, start: 0.1, duration: 0.2 }, // G4
];

const VOLUME = 0.12;

let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined" || typeof window.AudioContext !== "function") {
    return null;
  }
  context ??= new window.AudioContext();
  return context;
}

function play(notes: Note[]) {
  try {
    const audio = getContext();
    if (!audio) {
      return;
    }
    // Contexts start suspended until a user gesture; joining the room is one.
    void audio.resume();
    const base = audio.currentTime;
    for (const note of notes) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const start = base + note.start;
      const end = start + note.duration;
      oscillator.type = "sine";
      oscillator.frequency.value = note.frequency;
      // Quick attack and decay so the tone doesn't click.
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(VOLUME, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    }
  } catch {
    // A tone is a nicety: never let it break the call.
  }
}

export function playJoinTone() {
  play(JOIN_NOTES);
}

export function playLeaveTone() {
  play(LEAVE_NOTES);
}

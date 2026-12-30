import { useCallback, useEffect, useRef, useState } from "react";

export function useMailSound() {
  const audio = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(true);
  const unlock = useCallback(() => {
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume().catch(() => {});
    } catch {
      /* Audio unavailable: inbox continues normally. */
    }
  }, []);
  useEffect(() => {
    document.addEventListener("pointerdown", unlock, { once: true });
    document.addEventListener("keydown", unlock, { once: true });
    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      void audio.current?.close().catch(() => {});
    };
  }, [unlock]);
  const play = useCallback(() => {
    const ctx = audio.current;
    if (!enabled || !ctx || ctx.state !== "running") return;
    [880, 1174.66].forEach((frequency, index) => {
      const tone = ctx.createOscillator();
      const volume = ctx.createGain();
      const start = ctx.currentTime + index * 0.14;
      tone.type = "sine";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(0.09, start + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      tone.connect(volume);
      volume.connect(ctx.destination);
      tone.start(start);
      tone.stop(start + 0.3);
    });
  }, [enabled]);
  return {
    enabled,
    play,
    toggle: () => {
      unlock();
      setEnabled((value) => !value);
    },
  };
}

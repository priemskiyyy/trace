import { ReactiveEffect } from "vue";

/** Runs a callback in an effect of its own, so what it reads never becomes a dependency of the effect that caused it. */
export const runUntracked = <TAnswer>(callback: () => TAnswer) => {
  const effect = new ReactiveEffect(callback);

  try {
    return effect.run();
  } finally {
    effect.stop();
  }
};

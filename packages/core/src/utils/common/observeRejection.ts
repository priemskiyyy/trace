/** A callback that has to answer at once may still be async. Its rejection must not reach the host as an unhandled one. */
export const observeRejection = (answer: unknown) => {
  if (typeof answer !== "object" || answer === null) {
    return;
  }

  new Promise((resolve) => {
    resolve(answer);
  }).catch(() => {
    // Whoever asked has gone on without the answer already.
  });
};

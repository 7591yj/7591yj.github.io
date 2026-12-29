declare global {
  interface Window {
    pageReveal?: Promise<ViewTransition | null>;
    whenActive: (run: () => void) => void;
  }
}

export async function onScreen() {
  const transition = await window.pageReveal;
  if (!transition) return false;
  try {
    await transition.ready;
    return true;
  } catch {
    return false;
  }
}

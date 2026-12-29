export function previewPosition(
  preview: HTMLElement,
  gap: number,
  offsetY: number,
) {
  return (x: number, y: number) => {
    const width = preview.offsetWidth;
    const height = preview.offsetHeight;
    const right = window.innerWidth - width - 16;
    const bottom = window.innerHeight - height - 16;
    const left = x + gap <= right ? x + gap : x - width - gap;
    return {
      x: Math.max(16, Math.min(left, right)),
      y: Math.max(16, Math.min(y - offsetY, bottom)),
    };
  };
}

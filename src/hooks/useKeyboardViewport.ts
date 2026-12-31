import { useEffect } from 'react';

/**
 * Mobile browsers can resize just the visual viewport for the keyboard.
 * Keep fixed sheets inside it while leaving pinch zoom and desktop layout alone.
 */
export function useKeyboardViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let pending = 0;
    const reset = () => {
      delete root.dataset.keyboard;
      root.style.removeProperty('--tt-visible-height');
      root.style.removeProperty('--tt-visible-top');
    };
    const update = () => {
      pending = 0;
      const occluded = window.innerHeight - viewport.height;
      // Browser controls alone can account for a small change in height.
      if (Math.abs(viewport.scale - 1) > 0.01 || occluded < 110) {
        if (root.dataset.keyboard) reset();
        return;
      }
      root.dataset.keyboard = 'open';
      root.style.setProperty('--tt-visible-height', viewport.height + 'px');
      root.style.setProperty('--tt-visible-top', Math.max(0, viewport.offsetTop) + 'px');

      // The keyboard can appear after the browser's initial focus scroll.
      const field = document.activeElement;
      const scroller = field?.closest('.tt-scroll, .settings-dialog-content, .setup-content');
      if (!field || !scroller || !field.matches('input, textarea, select')) return;
      const frame = scroller.getBoundingClientRect();
      const item = field.getBoundingClientRect();
      if (item.height > frame.height - 12) return;
      if (item.top < frame.top + 6) scroller.scrollTop += item.top - frame.top - 6;
      else if (item.bottom > frame.bottom - 6) scroller.scrollTop += item.bottom - frame.bottom + 6;
    };
    const schedule = () => {
      if (!pending) pending = requestAnimationFrame(update);
    };
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(pending);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      reset();
    };
  }, []);
}

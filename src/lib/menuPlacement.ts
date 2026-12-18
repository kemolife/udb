/**
 * Whether a menu opened below its button runs past the bottom of the area it scrolls in (the start screen's
 * list ends above the footer) and fits above the button instead. Call it while the menu is still below;
 * the button is the menu's parent.
 */
export function opensUp(menu: HTMLElement): boolean {
  let box: Element | null = menu.parentElement;
  while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  const area = box ? box.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const m = menu.getBoundingClientRect();
  const button = menu.parentElement!.getBoundingClientRect();
  const fitsBelow = m.bottom <= area.bottom - 8;
  const fitsAbove = button.top - 4 - m.height >= area.top + 8;
  return !fitsBelow && fitsAbove;
}

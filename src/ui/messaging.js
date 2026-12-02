/**
 * Landing-page wayfinding that depends on the file's state:
 *   - the top bar hides "one in N" until the verdict has played (no spoilers)
 *   - a "Skip to the verdict" link appears once the file has closed
 *   - the hero's primary button changes from "Open the file" to
 *     "See what gave you away" once there is something to see
 */
export function initMessaging() {
  const $ = (id) => document.getElementById(id);
  const cta = $('hero-cta');
  return {
    fileClosed() {
      $('verdict-link').hidden = false;
      cta.setAttribute('href', '#gave-away');
      cta.querySelector('span').textContent = 'See what gave you away';
    },
    // On the narrowest top bars the crowd takes the verdict link's slot: you're at the verdict by now.
    revealCrowd() { $('m-crowd-wrap').hidden = false; document.documentElement.dataset.crowd = '1'; },
  };
}

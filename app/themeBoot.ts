// Kept apart from theme.ts (which uses hooks) so the server layout can
// import it.

export const THEME_STORAGE_KEY = "crochet-sandbox-theme"

// Runs in <head> before first paint so the room never flashes the wrong
// colors. A saved choice wins; a first visit picks night in the evening.
export const THEME_BOOT_SCRIPT = `(function(){var t="day";try{t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t!=="day"&&t!=="night"){var h=new Date().getHours();t=h>=20||h<6?"night":"day"}}catch(e){}document.documentElement.dataset.theme=t})()`

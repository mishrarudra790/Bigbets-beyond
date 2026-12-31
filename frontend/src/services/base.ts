// The site runs at the root of its own address, and also under /event on abtalks.in, which passes those requests here.
export const BASE = /^\/event(\/|$)/.test(window.location.pathname) ? '/event' : '';

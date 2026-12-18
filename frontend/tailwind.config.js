// Every brand colour reads a CSS variable defined in src/index.css (:root), so the whole
// theme can be changed in one place. Values are "R G B" triplets so opacity modifiers work.
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // BEYOND brand palette — Warm Champagne Ivory & Royal Blue.
      // The legacy token names are kept so existing markup picks up the new theme.
      colors: {
        navy: v('bg'), //          page background   #F2E8DD
        slate2: v('card'), //      card background   #FAF7F2
        ice: v('ink'), //          primary headings / body text  #16325C
        soft: v('muted'), //       secondary text    #536581
        neon: v('accent'), //      highlighted headings, links, accents  #215AC5
        electric: v('primary'), // primary buttons   #2057A6
        purple2: v('primary-hover'), // button hover #163F80
        line: v('line'), //        borders and dividers  #D8BDA5
      },
      fontFamily: { sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'], display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'] },
      backgroundImage: {
        brand: 'linear-gradient(0deg, rgb(var(--c-primary)), rgb(var(--c-primary)))',
        spectrum: 'linear-gradient(90deg, rgb(var(--c-accent)), rgb(var(--c-primary)))',
      },
    },
  },
  plugins: [],
};

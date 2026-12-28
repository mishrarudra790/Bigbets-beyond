// Every brand colour reads a CSS variable defined in src/index.css (:root), so the whole
// theme can be changed in one place. Values are "R G B" triplets so opacity modifiers work.
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // The names are from the first design; the values live in src/index.css.
      colors: {
        navy: v('bg'), //          page background
        slate2: v('card'), //      card background
        ice: v('ink'), //          primary headings / body text
        soft: v('muted'), //       secondary text
        neon: v('accent'), //      highlighted headings, links, accents
        electric: v('primary'), // primary buttons
        purple2: v('primary-hover'), // button hover
        line: v('line'), //        borders and dividers
      },
      fontFamily: { sans: ['var(--font)'], display: ['var(--font-display)'] },
      backgroundImage: {
        brand: 'linear-gradient(0deg, rgb(var(--c-primary)), rgb(var(--c-primary)))',
        spectrum: 'linear-gradient(90deg, rgb(var(--c-accent)), rgb(var(--c-primary)))',
      },
    },
  },
  plugins: [],
};

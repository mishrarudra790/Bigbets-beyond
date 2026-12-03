export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // BEYOND brand palette
      colors: { navy: '#080D1C', slate2: '#111A2E', purple2: '#7B2CFF', electric: '#087BFF', neon: '#00D9FF', ice: '#F4F6FF', soft: '#AAB6CC' },
      fontFamily: { sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'], display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'] },
      // The blue stop is slightly deeper than Electric Blue so white button text stays readable.
      backgroundImage: { brand: 'linear-gradient(100deg,#7B2CFF,#0668D9)', spectrum: 'linear-gradient(90deg,#7B2CFF,#087BFF,#00D9FF)' },
    },
  },
  plugins: [],
};

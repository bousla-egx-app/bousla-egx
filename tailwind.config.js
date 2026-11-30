/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Cairo', 'Tajawal', 'system-ui', 'sans-serif'] },
      colors: { ink: { 950: '#070b14', 900: '#0b1220', 800: '#111a2e', 700: '#1a2540', 600: '#26345a' } },
    },
  },
  plugins: [],
};

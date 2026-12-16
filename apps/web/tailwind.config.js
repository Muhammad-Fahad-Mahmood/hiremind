/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  // Company logo tiles (CompanyLogo in components/ui): built at runtime from the company's stored colour.
  safelist: ['amber', 'emerald', 'orange', 'sky', 'rose', 'teal', 'lime', 'yellow', 'cyan'].map((c) => `bg-${c}-700`),
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'] },
      colors: {
        // Brand: deep teal. Used for navigation, primary actions, selection.
        brand: { 50: '#effaf8', 100: '#d7f2ee', 200: '#b0e4dc', 300: '#7ccfc4', 400: '#47b2a6', 500: '#2a968b', 600: '#1f7a72', 700: '#1c625c', 800: '#1a4f4b', 900: '#17413f' },
        // AI: violet. Reserved for anything the AI produced, so users can always tell AI output apart.
        ai: { 50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95' },
        ink: { 50: '#f7f7f8', 100: '#eeeef1', 200: '#dddde3', 300: '#c2c2cc', 400: '#6b6b79', 500: '#5e5e6b', 600: '#565664', 700: '#3f3f4b', 800: '#272731', 900: '#17171e' },
      },
      boxShadow: { card: '0 1px 2px rgba(23,23,30,0.04), 0 1px 3px rgba(23,23,30,0.04)', pop: '0 8px 30px rgba(23,23,30,0.12)' },
    },
  },
  plugins: [],
};

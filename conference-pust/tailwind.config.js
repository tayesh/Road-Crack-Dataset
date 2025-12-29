/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      keyframes: {
        shimmer: {
          '0%': { 'background-position': '-100% 0' },
          '100%': { 'background-position': '100% 0' },
        },
        borderShine: {
          '0%': { 'background-position': '0% 0' },
          '100%': { 'background-position': '200% 0' },
        },
        pulseBorder: {
          '0%': { 'background-position': '100% 0' },
          '100%': { 'background-position': '-100% 0' },
        },
      },
      animation: {
        shimmer: 'shimmer 10s linear infinite',
        borderShine: 'borderShine 3s linear infinite',
        pulseBorder: 'pulseBorder 3s linear infinite',
      },
    },
  },
  plugins: [
    require('daisyui'),
    
  ],
}
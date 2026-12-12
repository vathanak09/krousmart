/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Kantumruy Pro"', '"Khmer OS Siemreap"', '"Battambang"', 'system-ui', 'sans-serif'],
        moul: ['"Moul"', '"Khmer OS Muol Light"', 'serif'],
        battambang: ['"Battambang"', '"Khmer OS Battambang"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

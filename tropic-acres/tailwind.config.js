/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#FFF8E7',
        creamdeep: '#F6E7C4',
        wood: '#7C4A21',
        woodmid: '#A66A38',
        grass: '#6CC551',
        leaf: '#5BB847',
        soil: '#B98352',
        soilwet: '#6B4423',
        lagoon: '#3EC5E8',
        sand: '#D9B382',
        sunny: '#FFC83D',
        hibiscus: '#E63946',
      },
      fontFamily: {
        display: ['"Lilita One"', '"Baloo 2"', 'ui-rounded', 'system-ui', 'sans-serif'],
        body: ['Nunito', 'ui-rounded', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        wood: '0 4px 0 #7C4A21',
        woodsm: '0 3px 0 #7C4A21',
        pressed: '0 1px 0 #7C4A21',
      },
    },
  },
  plugins: [],
};

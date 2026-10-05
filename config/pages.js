// Strony objęte testami: reprezentatywne szablony WordPressa.
export const BASE_URL = 'https://absolwent.wsiz.edu.pl';

export const pages = [
  { id: 'home', path: '/', type: 'strona główna' },
  { id: 'news-list', path: '/aktualnosci/', type: 'archiwum wpisów' },
  {
    id: 'news-post',
    path: '/aktualnosci/absolwenci-ucza-absolwentow-wsiiz-rusza-z-programem-mentoringowym/',
    type: 'pojedynczy wpis',
  },
  { id: 'success-list', path: '/sukcesy-absolwentow/', type: 'archiwum CPT' },
  { id: 'success-item', path: '/sukcesy-absolwentow/aleksander-sliwka/', type: 'wpis CPT' },
  { id: 'discounts', path: '/programy-rabatowe/', type: 'Toolset View z filtrami' },
  { id: 'gallery', path: '/galeria-zdjec/', type: 'galeria (dużo obrazów)' },
];

// Tryb --quick: 4 strony, 1 przebieg.
export const quickPageIds = ['home', 'news-list', 'gallery', 'discounts'];

export const url = (p) => BASE_URL + p.path;

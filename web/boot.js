// Chargé avant l'affichage pour éviter un éclair de thème sombre.
try {
  if (localStorage.getItem('barthelemy.theme') === 'light') document.documentElement.dataset.theme = 'light';
} catch { /* stockage refusé : thème sombre */ }

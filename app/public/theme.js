// Runs before the page is drawn, so a light office does not flash dark first.
document.documentElement.dataset.theme =
  localStorage.getItem('agent-office-theme') ?? 'dark';

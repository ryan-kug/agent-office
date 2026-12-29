// Runs before the page is drawn, so a light office does not flash dark first,
// and the simple view does not flash the room.
document.documentElement.dataset.theme =
  localStorage.getItem('agent-office-theme') ?? 'dark';
document.documentElement.dataset.view =
  localStorage.getItem('agent-office:view') ?? 'office';

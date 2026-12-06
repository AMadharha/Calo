(() => {
  const button = document.getElementById('export-nutrition');
  const status = document.getElementById('export-status');
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    const date = getSelectedDate();
    button.disabled = true;
    status.textContent = `Preparing the report for ${date}…`;
    try {
      const result = await window.calo.exportNutrition(date);
      status.textContent = result.status === 'saved' ? `PDF saved for ${result.date}.${result.empty ? ' No food logged on this date.' : ''}`
        : result.status === 'cancelled' ? 'Export cancelled.' : result.status === 'busy' ? 'An export is already in progress.'
          : 'Could not export the PDF. Try again or choose another save location.';
    } catch { status.textContent = 'Could not export the PDF. Please try again.'; }
    finally { button.disabled = false; }
  });
})();

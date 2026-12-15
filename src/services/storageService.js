const STORAGE_KEY = 'travelpro_erp_state_v1';

export function loadERPState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to read TravelPro ERP state from LocalStorage:', err);
    return null;
  }
}

export function saveERPState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.error('Failed to persist TravelPro ERP state:', err);
    return false;
  }
}

export function clearERPState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch (err) {
    console.error('Failed to clear TravelPro ERP state:', err);
    return false;
  }
}

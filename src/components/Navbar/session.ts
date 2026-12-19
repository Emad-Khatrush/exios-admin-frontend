// Signs the staff member out of this browser and returns to the login page
export const logout = () => {
  // HR login log (owner 2026-12-19): record the sign out. keepalive lets the request finish while the
  // page goes to /login; a failure never blocks signing out.
  const token = localStorage.getItem('authToken');
  if (token && typeof fetch === 'function') {
    const endpoint = process.env.REACT_APP_API_URL || 'http://localhost:8000/api/';
    fetch(`${endpoint}hr/logout`, { method: 'POST', keepalive: true, headers: { authorization: `Bearer ${token}` } }).catch(() => {});
  }
  localStorage.removeItem('user');
  localStorage.removeItem('authToken');
  window.location.replace('/login');
};

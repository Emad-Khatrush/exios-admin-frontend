// Signs the staff member out of this browser and returns to the login page
export const logout = () => {
  localStorage.removeItem('user');
  localStorage.removeItem('authToken');
  window.location.replace('/login');
};

const form = document.getElementById('register-form');
const errorEl = document.getElementById('error');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorEl.textContent = '';

  const data = {
    username: document.getElementById('username').value.trim(),
    email: document.getElementById('email').value.trim(),
    password: document.getElementById('password').value,
    passwordConfirm: document.getElementById('passwordConfirm').value
  };

  const result = await window.api.registerUser(data);
  if (!result.ok) {
    errorEl.textContent = result.error;
  }
});
const messages = {
  'auth/invalid-email':'Проверьте адрес электронной почты.',
  'auth/email-already-in-use':'Этот адрес уже зарегистрирован. Войдите или восстановите пароль.',
  'auth/weak-password':'Выберите более длинный пароль.',
  'auth/invalid-credential':'Проверьте почту и пароль.',
  'auth/wrong-password':'Проверьте почту и пароль.',
  'auth/user-not-found':'Проверьте почту и пароль.',
  'auth/too-many-requests':'Слишком много попыток. Повторите позже.',
  'auth/popup-closed-by-user':'Окно входа закрыто.',
  'auth/network-request-failed':'Ошибка сети. Проверьте подключение.',
  'auth/operation-not-allowed':'Этот способ входа отключён в Firebase.'
};
export function authScreen(register, firebase, submit) {
  const panel=document.querySelector('#auth-page');
  const title=register?'Создание аккаунта':'Вход в PrideGPT';
  const password=(name,label,complete)=>`<label>${label}<input required name="${name}" type="password" autocomplete="${complete}"></label>`;
  panel.innerHTML=`<div class="auth-card panel stack"><a class="auth-brand" href="/"><img src="/lion.svg" alt=""> PrideGPT</a>
    <h1>${title}</h1><form class="stack" novalidate>
    <label>Электронная почта<input required name="email" type="email" autocomplete="email" inputmode="email"></label>
    ${password('password','Пароль',register?'new-password':'current-password')}
    ${register?password('confirm','Повторите пароль','new-password'):''}
    <button class="primary" type="submit">${register?'Создать аккаунт':'Войти'}</button></form>
    ${!register&&firebase?'<button class="auth-link" data-method="reset">Забыли пароль?</button><button class="pill" data-method="google">Войти через Google</button>':''}
    <a href="/${register?'login':'register'}">${register?'Уже есть аккаунт? Войти':'Нет аккаунта? Зарегистрироваться'}</a>
    <p role="status" class="feedback"></p></div>`;
  const form=panel.querySelector('form'), feedback=panel.querySelector('.feedback');
  async function perform(method) {
    if (form.dataset.busy) return;
    const email=form.elements.email, pass=form.elements.password;
    email.value=email.value.trim();
    let issue, field;
    if(method!=='google' && (!email.validity.valid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value))) [field,issue]=[email,'Введите корректный адрес электронной почты.'];
    else if(['login','register'].includes(method)&&!pass.value) [field,issue]=[pass,'Введите пароль.'];
    else if(method==='register'&&pass.value.length<8) [field,issue]=[pass,'Используйте минимум 8 символов.'];
    else if(method==='register'&&pass.value!==form.elements.confirm.value) [field,issue]=[form.elements.confirm,'Пароли не совпадают.'];
    if(issue){feedback.textContent=issue;field.focus();return;}
    form.dataset.busy='true';
    const buttons=panel.querySelectorAll('button');
    buttons.forEach(b=>b.disabled=true);
    feedback.textContent='Подождите…';
    try { feedback.textContent=await submit(method,email.value,pass.value)||''; }
    catch(e){feedback.textContent=messages[e.code]||e.message;}
    finally {delete form.dataset.busy;buttons.forEach(b=>b.disabled=false);}
  }
  form.onsubmit=e=>{e.preventDefault();perform(register?'register':'login');};
  for(const b of panel.querySelectorAll('[data-method]')) b.onclick=()=>perform(b.dataset.method);
}

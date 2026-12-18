// 換頁：用網址的 # 部分當路由。stack 記住走過的頁面，「返回」才知道能不能往回。
const stack = [];

export function track(path) {
  if (stack.length > 1 && stack[stack.length - 2] === path) stack.pop();
  else if (stack[stack.length - 1] !== path) stack.push(path);
}

export function go(path, { replace = false } = {}) {
  const hash = '#' + path;
  if (replace) {
    stack.pop();
    history.replaceState(null, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = hash;
  }
}

export function back(fallback = '/') {
  if (stack.length > 1) history.back();
  else go(fallback, { replace: true });
}

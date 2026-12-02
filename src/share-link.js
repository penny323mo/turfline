export async function copyGameLink(url, input, message, success) {
  try {
    await navigator.clipboard.writeText(url);
    input.hidden = true;
    message.textContent = success;
  } catch {
    input.hidden = false;
    input.value = url;
    input.select();
    message.textContent = "可選取並複製上面嘅連結。";
  }
}

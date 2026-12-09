export function normalizeTelegramPhone(value) {
  const phone = String(value ?? '').trim().replace(/[\s().-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new Error('Enter your phone number in international format, including the + and country code.');
  }
  return phone;
}

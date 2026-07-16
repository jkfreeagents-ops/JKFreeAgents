// Shared PIN format rule — numeric, at least 4 digits. Used anywhere a PIN
// is set or changed (scripts/seed-managers.js, scripts/set-commissioner-pin.js,
// api/auth/change-pin.js) so the rule can't drift between them.
export const PIN_PATTERN = /^\d{4,}$/

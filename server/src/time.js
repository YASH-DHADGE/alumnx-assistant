// Days follow Indian time, wherever the server runs.
export const DAY = 24 * 60 * 60 * 1000;
const IST = 5.5 * 60 * 60 * 1000;

export const startOfToday = () => new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST);
export const dayOf = (date) => new Date(new Date(date).getTime() + IST).toISOString().slice(0, 10);

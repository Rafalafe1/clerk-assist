// Vercel function for the hosted test site. Every /api/* request is rewritten here (vercel.json).
// It loads the backend compiled to plain JavaScript by `npm run build:hosted -w backend`.
// Express sees the original path, so routes keep their /api prefix. Synthetic data only.
export { default } from "../backend/dist/index.js";

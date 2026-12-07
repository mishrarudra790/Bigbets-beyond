// Vercel function. Every /api/* request is rewritten here (see vercel.json).
module.exports = require('../backend/dist/src/serverless').default;

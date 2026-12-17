// Environment for every test run, set by both Vitest configs.
// Values already in process.env win over .env, so tests never read the real
// Stripe keys and pass on a machine that has no .env file.
export const testEnv = {
  APP_PORT: '3000',
  DATABASE_URL: 'postgres://wallet:wallet@localhost:5434/wallet_test',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_dummy',
  STRIPE_SECRET_KEY: 'sk_test_dummy',
};

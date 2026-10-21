const secretKeys = [
  'TURSO_CONNECTION_URL',
  'TURSO_AUTH_TOKEN',
  'tursodburl',
  'turso_key',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_ACCOUNT_ID',
  'R2_BUCKET_NAME',
  'R2_PUBLIC_URL',
  'ADMIN_USERNAME',
  'ADMIN_PASSWORD',
  'JWT_SECRET',
] as const;

for (const key of secretKeys) {
  delete process.env[key];
}

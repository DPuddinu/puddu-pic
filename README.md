# PudduPic

Photo gallery for sharing albums. Upload and manage photos in an admin panel, and browse public galleries.

## Setup

Copy the example below into `.env.local` and fill in your values:

```env
# Admin Credentials
ADMIN_USERNAME=admin
ADMIN_PASSWORD=your-password
JWT_SECRET=generate-at-least-32-random-characters

TURSO_CONNECTION_URL=libsql://your-db.turso.io
TURSO_AUTH_TOKEN=your-turso-auth-token

R2_ACCESS_KEY_ID=your-r2-access-key-id
R2_ACCOUNT_ID=your-r2-account-id
R2_BUCKET_NAME=photos
R2_PUBLIC_URL=https://your-bucket.r2.dev
R2_SECRET_ACCESS_KEY=your-r2-secret-access-key

The first R2 bucket is registered from these values. Additional buckets can be added from the admin page.
```

Install dependencies and start the app:

```bash
bun install
bun run db:push
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

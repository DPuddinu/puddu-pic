# R2 CORS for gallery client ZIP downloads

Client-side ZIP downloads fetch photo bytes directly from R2 using signed URLs.
Configure this CORS policy on the photo bucket (Cloudflare dashboard → R2 → bucket → Settings → CORS Policy):

```json
[
  {
    "AllowedOrigins": [
      "https://puddu-pic.vercel.app",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["Content-Length", "Content-Type", "Content-Disposition"],
    "MaxAgeSeconds": 3600
  }
]
```

Without this, browser requests to `*.r2.cloudflarestorage.com` fail and medium galleries cannot use the client ZIP path.

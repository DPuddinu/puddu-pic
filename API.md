# PudduPic HTTP API v1

Desk and other non-browser clients use these routes. The web UI still uses server actions.

## Auth

Admin login:

`POST /api/v1/auth/login`

```json
{ "username": "admin", "password": "..." }
```

Response includes `{ success, token, expiresAt }` and also sets the `admin_token` cookie.

Send the token on later requests:

```
Authorization: Bearer <token>
Content-Type: application/json
```

Cookie sessions still work for the browser. Cookie-authenticated mutations must send a matching `Origin`.

- `GET /api/v1/auth/session` → `{ isAdmin }`
- `POST /api/v1/auth/logout`

`POST /api/admin/login` remains for the web form and does not return the token.

`JWT_SECRET` must be set to at least 32 random characters.

## Public

| Method   | Path                                            | Notes                                                                          |
| -------- | ----------------------------------------------- | ------------------------------------------------------------------------------ |
| GET      | `/api/v1/galleries/by-slug/:slug`               | Gallery summary                                                                |
| POST     | `/api/v1/fingerprint`                           | Issues a signed visitor fingerprint                                            |
| GET      | `/api/v1/galleries/:galleryId/photos`           | Query: `limit`, `offset`, `sort`, `rating`, `color`, `fileName`, `fingerprint` |
| GET      | `/api/v1/photos/:photoId`                       | Query: `fingerprint`                                                           |
| PUT      | `/api/v1/photos/:photoId/rating`                | `{ rating, clientFingerprint }` signed fingerprint; same value clears          |
| PUT      | `/api/v1/photos/:photoId/color`                 | `{ color }` or `{ color: null }`                                               |
| GET      | `/api/v1/galleries/:galleryId/photos/filenames` | Query: `rating`, `color`, `fileName`                                           |
| GET      | `/api/v1/photos/:photoId/download`              | Presigned URL                                                                  |
| GET/POST | `/api/gallery/download`                         | ZIP stream                                                                     |
| POST     | `/api/gallery/download-manifest`                | Client ZIP URLs                                                                |
| POST     | `/api/gallery/download-jobs`                    | Background ZIP job                                                             |
| GET      | `/api/gallery/download-jobs/:jobId`             | Job status                                                                     |

Sort values: `newest`, `rating-high`, `rating-low`.
Rating filter: `1`–`5`.
Color: `red`, `orange`, `yellow`, `green`, `blue`.
Photo list `limit` max is 100.

## Admin

| Method | Path                                        | Notes                                                                                    |
| ------ | ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| GET    | `/api/v1/galleries`                         | List with previews                                                                       |
| POST   | `/api/v1/galleries`                         | `{ name }`                                                                               |
| PATCH  | `/api/v1/galleries/:id`                     | `{ name }`                                                                               |
| DELETE | `/api/v1/galleries/:id`                     | Deletes photos and objects                                                               |
| POST   | `/api/v1/uploads`                           | `{ filename, contentType, contentLength }` → `{ uploadUrl, key, contentType, bucketId }` |
| POST   | `/api/v1/galleries/:galleryId/photos`       | Register after PUT to `uploadUrl`                                                        |
| DELETE | `/api/v1/photos/:photoId`                   |                                                                                          |
| POST   | `/api/v1/photos/delete`                     | `{ photoIds }` max 100                                                                   |
| GET    | `/api/v1/admin/storage`                     | `{ usage: { count, usedBytes, limit } }`                                                 |
| POST   | `/api/gallery/download-jobs/:jobId/process` | Manual job retry                                                                         |

Upload flow:

1. `POST /api/v1/uploads`
2. `PUT` the file bytes to `uploadUrl` with the returned `contentType`
3. `POST /api/v1/galleries/:galleryId/photos` with `{ r2Key, bucketId, filename, caption?, sourceKind?, previewR2Key?, blurDataUrl?, rating? }`

`rating` is `1`–`5`. When present, the uploaded photo keeps that vote and PudduPic shows it.

Register returns `{ photo: { id, galleryId, gallerySlug } }`.

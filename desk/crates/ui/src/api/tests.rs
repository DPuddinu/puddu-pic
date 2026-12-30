use std::fs;

use super::test_server::MockServer;
use super::*;

#[test]
fn login_success_and_failure() {
    let server = MockServer::start(|req| {
        assert_eq!(req.method, "POST");
        assert_eq!(req.path, "/api/v1/auth/login");
        let body = String::from_utf8_lossy(&req.body);
        if body.contains("\"password\":\"ok\"") {
            (
                200,
                r#"{"success":true,"token":"tok-1","expiresAt":"soon"}"#.into(),
                "application/json",
            )
        } else {
            (
                401,
                r#"{"success":false,"error":"Invalid credentials"}"#.into(),
                "application/json",
            )
        }
    });
    let mut client = ApiClient::new(&server.url);
    client.login("admin", "ok").unwrap();
    assert_eq!(client.token(), Some("tok-1"));
    let err = client.login("admin", "bad").unwrap_err();
    assert_eq!(err.status, Some(401));
}

#[test]
fn lists_creates_presigns_puts_and_registers() {
    let server = MockServer::start(|req| match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/api/v1/galleries") => {
            assert_eq!(req.authorization.as_deref(), Some("Bearer tok-1"));
            (
                200,
                r#"{"galleries":[{"id":"g1","name":"Wedding","slug":"wedding"}]}"#.into(),
                "application/json",
            )
        }
        ("POST", "/api/v1/galleries") => {
            let body = String::from_utf8_lossy(&req.body);
            if !body.contains("\"mode\":\"easy\"") && !body.contains("\"mode\":\"pro\"") {
                (
                    400,
                    r#"{"error":"Invalid gallery mode"}"#.into(),
                    "application/json",
                )
            } else if body.contains("Taken") {
                (
                    409,
                    r#"{"error":"A gallery with this name already exists"}"#.into(),
                    "application/json",
                )
            } else if body.contains("\"mode\":\"pro\"") {
                (
                    201,
                    r#"{"gallery":{"id":"g3","name":"Studio","slug":"studio"}}"#.into(),
                    "application/json",
                )
            } else {
                (
                    201,
                    r#"{"gallery":{"id":"g2","name":"Fresh","slug":"fresh"}}"#.into(),
                    "application/json",
                )
            }
        }
        ("POST", "/api/v1/uploads") => (
            200,
            r#"{"uploadUrl":"PLACEHOLDER","key":"1-shot.jpg","contentType":"image/jpeg"}"#.into(),
            "application/json",
        ),
        ("PUT", path) if path.starts_with("/put/") => {
            assert_eq!(req.content_type.as_deref(), Some("image/jpeg"));
            assert_eq!(req.body, b"jpeg-bytes");
            (200, String::new(), "text/plain")
        }
        ("POST", "/api/v1/galleries/g2/photos") => (
            201,
            r#"{"photo":{"id":"p1","galleryId":"g2","gallerySlug":"fresh"}}"#.into(),
            "application/json",
        ),
        _ => (404, r#"{"error":"missing"}"#.into(), "application/json"),
    });

    let put_url = format!("{}/put/object", server.url);
    let server_for_presign = MockServer::start({
        let put_url = put_url.clone();
        move |req| match (req.method.as_str(), req.path.as_str()) {
            ("POST", "/api/v1/uploads") => (
                200,
                format!(
                    r#"{{"uploadUrl":"{put_url}","key":"1-shot.jpg","contentType":"image/jpeg"}}"#
                ),
                "application/json",
            ),
            _ => (404, r#"{"error":"missing"}"#.into(), "application/json"),
        }
    });

    let mut client = ApiClient::new(&server.url);
    client.set_token(Some("tok-1".into()));
    let galleries = client.list_galleries().unwrap();
    assert_eq!(galleries[0].name, "Wedding");
    let created = client.create_gallery("Fresh", GalleryMode::Easy).unwrap();
    assert_eq!(created.id, "g2");
    let created_pro = client.create_gallery("Studio", GalleryMode::Pro).unwrap();
    assert_eq!(created_pro.id, "g3");
    let conflict = client
        .create_gallery("Taken", GalleryMode::Easy)
        .unwrap_err();
    assert!(conflict.is_conflict());
    let captured = server.captured.lock().unwrap();
    let create_bodies: Vec<String> = captured
        .iter()
        .filter(|req| req.method == "POST" && req.path == "/api/v1/galleries")
        .map(|req| String::from_utf8_lossy(&req.body).into_owned())
        .collect();
    assert!(create_bodies.iter().any(|body| {
        body.contains("\"name\":\"Fresh\"") && body.contains("\"mode\":\"easy\"")
    }));
    assert!(create_bodies.iter().any(|body| {
        body.contains("\"name\":\"Studio\"") && body.contains("\"mode\":\"pro\"")
    }));
    drop(captured);

    let mut upload_client = ApiClient::new(&server_for_presign.url);
    upload_client.set_token(Some("tok-1".into()));
    let presign = upload_client.presign("shot.jpg", "image/jpeg", 10).unwrap();
    assert_eq!(presign.key, "1-shot.jpg");
    client
        .put_bytes(&presign.upload_url, &presign.content_type, b"jpeg-bytes")
        .unwrap();
    client
        .put_reader(
            &presign.upload_url,
            &presign.content_type,
            10,
            &b"jpeg-bytes"[..],
        )
        .unwrap();
    let streamed = std::env::temp_dir().join(format!(
        "puddupic-put-file-{}-{}.jpg",
        std::process::id(),
        server.url.replace([':', '/', '.'], "-")
    ));
    fs::write(&streamed, b"jpeg-bytes").unwrap();
    client
        .put_file(&presign.upload_url, &presign.content_type, &streamed, 10)
        .unwrap();
    let _ = fs::remove_file(&streamed);
    let photo = client
        .register_photo("g2", "1-shot.jpg", "shot.jpg", "raster", None, Some(5))
        .unwrap();
    assert_eq!(photo.id, "p1");
    assert!(!server.captured.lock().unwrap().is_empty());
}

#[test]
fn lists_photos_renames_and_deletes() {
    let server = MockServer::start(|req| match (req.method.as_str(), req.path.as_str()) {
        ("GET", path) if path.starts_with("/api/v1/galleries/g1/photos") => {
            assert_eq!(req.authorization.as_deref(), Some("Bearer tok-1"));
            assert!(path.contains("sort=rating-high"));
            assert!(path.contains("rating=4"));
            assert!(path.contains("color=green"));
            assert!(path.contains("fileName=keep"));
            (
                200,
                r#"{"page":[{"id":"p1","url":"/api/gallery/image/p1?size=display","thumbUrl":"/api/gallery/image/p1?size=thumb","avgRating":4.0,"totalRatings":1,"filename":"keep.jpg"}],"hasMore":true,"totalCount":13}"#
                    .into(),
                "application/json",
            )
        }
        ("PATCH", "/api/v1/galleries/g1") => (
            200,
            r#"{"gallery":{"id":"g1","name":"Renamed","slug":"wedding"}}"#.into(),
            "application/json",
        ),
        ("DELETE", "/api/v1/galleries/g1") => {
            (200, r#"{"success":true}"#.into(), "application/json")
        }
        ("DELETE", "/api/v1/photos/p1") => {
            (200, r#"{"success":true}"#.into(), "application/json")
        }
        _ => (404, r#"{"error":"missing"}"#.into(), "application/json"),
    });
    let mut client = ApiClient::new(&server.url);
    client.set_token(Some("tok-1".into()));
    let page = client
        .list_photos(
            "g1",
            &PhotoListQuery {
                offset: 0,
                limit: 12,
                sort: "rating-high".into(),
                rating: Some(4),
                color: Some("green".into()),
                file_name: Some("keep".into()),
            },
        )
        .unwrap();
    assert_eq!(page.page[0].id, "p1");
    assert_eq!(
        page.page[0].url.as_deref(),
        Some("/api/gallery/image/p1?size=display")
    );
    assert_eq!(
        page.page[0].thumb_url.as_deref(),
        Some("/api/gallery/image/p1?size=thumb")
    );
    assert!(page.has_more);
    assert_eq!(page.total_count, 13);
    let renamed = client.rename_gallery("g1", "Renamed").unwrap();
    assert_eq!(renamed.name, "Renamed");
    client.delete_photo("p1").unwrap();
    client.delete_gallery("g1").unwrap();
}

#[test]
fn authorized_list_and_image_headers() {
    let server = MockServer::start(|req| match (req.method.as_str(), req.path.as_str()) {
        ("GET", path) if path.starts_with("/api/v1/galleries/g1/photos") => {
            if req.authorization.as_deref() != Some("Bearer tok-1") {
                return (
                    401,
                    r#"{"error":"Unauthorized"}"#.into(),
                    "application/json",
                );
            }
            (
                200,
                r#"{"page":[{"id":"p1","url":"/api/gallery/image/p1?size=display","thumbUrl":"/api/gallery/image/p1?size=thumb","avgRating":0.0,"totalRatings":0,"filename":"keep.jpg"}],"hasMore":false,"totalCount":1}"#
                    .into(),
                "application/json",
            )
        }
        ("GET", path) if path.starts_with("/api/gallery/image/p1") => {
            if req.authorization.as_deref() != Some("Bearer tok-1") {
                return (
                    401,
                    r#"{"error":"Unauthorized"}"#.into(),
                    "application/json",
                );
            }
            (200, "jpeg-bytes".into(), "image/jpeg")
        }
        _ => (404, r#"{"error":"missing"}"#.into(), "application/json"),
    });

    let unsigned = ApiClient::new(&server.url);
    let unsigned_err = unsigned
        .list_photos(
            "g1",
            &PhotoListQuery {
                offset: 0,
                limit: 12,
                sort: "newest".into(),
                rating: None,
                color: None,
                file_name: None,
            },
        )
        .unwrap_err();
    assert_eq!(unsigned_err.message, "Not signed in");

    let mut client = ApiClient::new(&server.url);
    client.set_token(Some("tok-1".into()));
    let page = client
        .list_photos(
            "g1",
            &PhotoListQuery {
                offset: 0,
                limit: 12,
                sort: "newest".into(),
                rating: None,
                color: None,
                file_name: None,
            },
        )
        .unwrap();
    let thumb = page.page[0].thumb_url.as_deref().unwrap();
    assert_eq!(thumb, "/api/gallery/image/p1?size=thumb");
    let bytes = client.fetch_bytes(thumb).unwrap();
    assert_eq!(bytes, b"jpeg-bytes");
    let display = format!("{}/api/gallery/image/p1?size=display", server.url);
    let display_bytes = client.fetch_bytes(&display).unwrap();
    assert_eq!(display_bytes, b"jpeg-bytes");

    let captured = server.captured.lock().unwrap();
    let list_req = captured
        .iter()
        .find(|req| req.path.starts_with("/api/v1/galleries/g1/photos"))
        .unwrap();
    assert_eq!(list_req.authorization.as_deref(), Some("Bearer tok-1"));
    let image_reqs: Vec<_> = captured
        .iter()
        .filter(|req| req.path.starts_with("/api/gallery/image/p1"))
        .collect();
    assert_eq!(image_reqs.len(), 2);
    for req in image_reqs {
        assert_eq!(req.authorization.as_deref(), Some("Bearer tok-1"));
    }
}
